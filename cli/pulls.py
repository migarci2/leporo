"""Local course pull request previews and explicit GitHub operations."""

import json
from pathlib import Path
import re
from urllib.parse import quote

from .repository import REPO, _call, _commit, _dirty, github_repo


def add_parser(subparsers):
    parser = subparsers.add_parser("pr", help="prepare and review course pull requests")
    commands = parser.add_subparsers(dest="pr_action", required=True)
    for action, help_text in (
        ("list", "list GitHub pull requests"),
        ("view", "read a proposal and its review status"),
        ("diff", "show a proposed patch"),
        ("checks", "show CI results, including pending and failed checks"),
        ("create", "preview locally or open a PR from a published branch"),
        ("checkout", "inspect a PR in this checkout with detached HEAD"),
        ("review", "comment, approve or request changes"),
        ("merge", "request a squash merge of the reviewed commit"),
    ):
        cmd = commands.add_parser(action, help=help_text, allow_abbrev=False)
        cmd.add_argument("--repo", metavar="OWNER/REPO", help="GitHub target (default: origin)")
        if action == "list":
            cmd.add_argument("--state", choices=("open", "closed", "merged", "all"), default="open")
        elif action == "create":
            cmd.add_argument("--title", required=True)
            cmd.add_argument("--body", required=True, help="learning goal and verification")
            cmd.add_argument("--base", default="main")
            cmd.add_argument("--draft", action="store_true")
            mode = cmd.add_mutually_exclusive_group(required=True)
            mode.add_argument("--dry-run", action="store_true", help="local preview without gh or network access")
            mode.add_argument("--confirm", action="store_true", help="open this PR on GitHub")
        else:
            cmd.add_argument("number", type=int)
        if action in ("checkout", "review", "merge"):
            cmd.add_argument("--confirm", action="store_true", help="perform this action")
        if action == "review":
            decision = cmd.add_mutually_exclusive_group(required=True)
            for kind in ("approve", "comment", "request-changes"):
                decision.add_argument("--" + kind, dest="decision", action="store_const", const=kind)
            cmd.add_argument("--body", default="")
        if action == "merge":
            cmd.add_argument("--head", required=True, help="full headRefOid from pr view --json")


def _remote(root, name):
    return github_repo(_call(root, "git", "config", "--get", f"remote.{name}.url", allow=(1,)))


def _create(args, root, validate, origin, repo):
    if not args.title.strip() or not args.body.strip():
        raise ValueError("Provide a title and a body describing what changed and how you checked it.")
    if args.base.startswith("-") or not args.base:
        raise ValueError("Invalid base branch.")
    _call(root, "git", "check-ref-format", "refs/heads/" + args.base)
    validate()
    branch = _call(root, "git", "branch", "--show-current")
    sha = _commit(root, "HEAD")
    blockers = []
    if not branch or branch == args.base or branch.startswith("-"):
        blockers.append("Switch to a contribution branch distinct from the base.")
    if _dirty(root):
        blockers.append("Commit or set aside outstanding changes. Review git status first.")
    if not origin:
        blockers.append("Set origin to the HTTPS or SSH URL of your GitHub repository.")

    fork = origin and repo.lower() != origin.lower()
    head = f"{origin.split('/')[0]}:{branch}" if fork else branch
    remote = "upstream" if fork else "origin"
    base = f"refs/remotes/{remote}/{args.base}"
    if (fork and (_remote(root, remote) or "").lower() != repo.lower()) or not _commit(root, base):
        base = f"refs/heads/{args.base}"
    files = []
    if not sha or not _commit(root, base):
        blockers.append("Fetch the base branch and make a local commit.")
    else:
        files = _call(root, "git", "diff", "--no-ext-diff", "--no-textconv", "--name-only",
                      base + "...HEAD", "--").splitlines()
        if not files:
            blockers.append("No committed changes against the base. Commit your course edits first.")

    if args.dry_run:
        if origin and branch and sha and _commit(root, "refs/remotes/origin/" + branch) != sha:
            blockers.append("Check ./leporo publish --dry-run or refresh your local origin tracking reference.")
        if args.json:
            return dict(dryRun=True, repository=repo, base=args.base, head=head, headRefOid=sha,
                        title=args.title, body=args.body, draft=args.draft, files=files, blockers=blockers)
        return "\n".join([
            "Local PR preview" + (" · draft" if args.draft else ""),
            f"{head or '(detached)'} → {repo or '(no remote)'}/{args.base}",
            args.title, args.body, *files,
            *blockers, "Nothing sent. Opening a PR requires --confirm.",
        ])
    if blockers:
        raise ValueError(" ".join(blockers))
    # gh's own --dry-run can push. Always pass the already published head explicitly.
    published = _call(root, "gh", "api", f"repos/{origin}/git/ref/heads/{quote(branch)}", "--jq", ".object.sha")
    if published != sha:
        raise ValueError("The published branch differs from HEAD. Check ./leporo publish --dry-run.")
    flags = ["--draft"] if args.draft else []
    url = _call(root, "gh", "pr", "create", "--repo", repo, "--base", args.base, "--head", head,
                "--title", args.title, "--body-file", "-", *flags, body=args.body)
    return {"url": url, "headRefOid": sha, "draft": args.draft} if args.json else url


def run(args, root, validate):
    """Run a single PR operation. The outer CLI handles formatting and exit codes."""
    action = args.pr_action
    if action in ("checkout", "review", "merge", "create") and not args.confirm and not getattr(args, "dry_run", False):
        raise ValueError(f"pr {action} requires --confirm.")
    if getattr(args, "number", 1) <= 0:
        raise ValueError("Provide a positive PR number.")
    if Path(_call(root, "git", "rev-parse", "--show-toplevel")).resolve() != root.resolve():
        raise ValueError("Run this command in the root of a Leporo Git checkout.")
    origin = _remote(root, "origin")
    repo = args.repo if args.repo is not None else origin
    for name in (repo, origin):
        if name is not None and not REPO.fullmatch(name):
            raise ValueError("Use a GitHub repository in OWNER/REPO format.")
    if action == "create":
        return _create(args, root, validate, origin, repo)
    if not repo:
        raise ValueError("Set a GitHub origin or provide --repo OWNER/REPO.")

    parts = ["gh", "pr", action, "--repo", repo]
    if action == "list":
        parts += ["--state", args.state]
    else:
        parts.append(str(args.number))
    if action in ("list", "view", "checks"):
        fields = "number,title,url,state,isDraft,author,baseRefName,headRefName,headRefOid,reviewDecision"
        if action == "view":
            fields += ",body,files,reviews,mergeable,mergeStateStatus"
        if action == "checks":
            fields = "name,state,bucket,link,workflow"
        if args.json or action == "checks":
            text = _call(root, *parts, "--json", fields, allow=(1, 8) if action == "checks" else ())
            try:
                data = json.loads(text)
            except json.JSONDecodeError as exc:
                raise ValueError("No readable result from GitHub. Check authentication and available checks.") from exc
            if action == "checks" and (not isinstance(data, list) or not all(
                isinstance(row, dict) and "bucket" in row for row in data
            )):
                raise ValueError("Unexpected GitHub check results.")
            if args.json:
                return data
            return "\n".join(f"{row['bucket']}  {row.get('name', '')}  {row.get('link') or ''}" for row in data) or "No checks."
        return _call(root, *parts) or "No matching pull requests."
    if action == "diff":
        patch = _call(root, *parts, "--color", "never")
        return {"diff": patch} if args.json else patch

    body = None
    if action == "checkout":
        if _dirty(root):
            raise ValueError("Set aside local changes before checking out a PR.")
        parts.append("--detach")
        result = "Checked out for inspection with detached HEAD."
    elif action == "review":
        if args.decision != "approve" and not args.body.strip():
            raise ValueError("Provide --body explaining your review.")
        parts.append("--" + args.decision)
        if args.body:
            parts += ["--body-file", "-"]
            body = args.body
        result = "Review submitted."
    elif action == "merge":
        if not re.fullmatch(r"[0-9a-f]{40}", args.head):
            raise ValueError("Use the full headRefOid from pr view --json.")
        parts += ["--squash", "--match-head-commit", args.head]
        result = "Merge requested. Check the PR state for merge queues."
    _call(root, *parts, body=body)
    return {"repository": repo, "number": args.number, "action": action, "result": result} if args.json else result
