"""Clone and publish full course checkouts through Git."""

import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import urlencode

from examples.check import slug as valid_slug

REPO = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}")


def add_parser(subparsers):
    clone = subparsers.add_parser("clone", help="clone a course and its complete Git history", allow_abbrev=False)
    clone.add_argument("course", metavar="SLUG|OWNER/REPO")
    clone.add_argument("directory", nargs="?", type=Path)
    clone.add_argument("--source", help="GitHub OWNER/REPO, SSH or HTTPS URL, or local Git directory")
    clone.add_argument("--https", action="store_true", help="clone from GitHub over HTTPS instead of SSH")
    publish = subparsers.add_parser("publish", help="push the current branch to origin", allow_abbrev=False)
    mode = publish.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true", help="preview locally without contacting the remote")
    mode.add_argument("--confirm", action="store_true", help="push the validated commit")


def _call(root, *argv, allow=(), body=None):
    env = dict(os.environ, GIT_OPTIONAL_LOCKS="0", GIT_NO_LAZY_FETCH="1", GIT_TERMINAL_PROMPT="0",
               GH_PROMPT_DISABLED="1", GH_NO_UPDATE_NOTIFIER="1", GH_HOST="github.com")
    try:
        result = subprocess.run(argv, cwd=root, env=env, input=body or "", text=True,
                                capture_output=True, timeout=60, encoding="utf-8", errors="replace")
    except OSError as exc:
        raise ValueError(f"Cannot run {argv[0]}. Check the installation and checkout path.") from exc
    except subprocess.TimeoutExpired as exc:
        raise ValueError(f"{argv[0]} timed out. Check the current state before retrying.") from exc
    if result.returncode and result.returncode not in allow:
        # Child diagnostics can include credentials from a remote URL.
        if argv[0] == "gh":
            raise ValueError("GitHub request failed. Check gh auth status, repository access and PR state.")
        if "clone" in argv:
            raise ValueError("Git clone failed. Check the source and Git credentials, or try --https.")
        if "push" in argv:
            raise ValueError("Git push failed. Check access and fetch the latest branch before retrying.")
        raise ValueError("Git command failed. Check the checkout and its branch references.")
    return result.stdout if argv[:3] == ("gh", "pr", "diff") else result.stdout.rstrip("\n")


def _dirty(root):
    return bool(_call(root, "git", "-c", "core.fsmonitor=false", "status", "--porcelain", "--untracked-files=normal"))


def _commit(root, ref):
    return _call(root, "git", "rev-parse", "--verify", "--quiet", ref, allow=(1,))


def github_repo(url):
    match = re.fullmatch(r"(?:https://github\.com/|ssh://git@github\.com/|git@github\.com:)([^/]+/[^/]+?)(?:\.git)?/?", url)
    return match[1] if match and REPO.fullmatch(match[1]) else None


def _source(value, https):
    repo = value if REPO.fullmatch(value) else github_repo(value)
    if repo:
        if https or value.startswith("https://"):
            return f"https://github.com/{repo}.git"
        return value if value.startswith("ssh://") else f"git@github.com:{repo}.git"
    if not https and value.startswith(("/", "./", "../")) and Path(value).is_dir():
        return str(Path(value).resolve())
    raise ValueError("Use a GitHub repository, a GitHub SSH or HTTPS URL, or a local directory.")


def _clone(args, validate):
    if REPO.fullmatch(args.course):
        if args.source is not None:
            raise ValueError("Use either OWNER/REPO or a course ID with --source.")
        slug, source = None, args.course
    else:
        if not valid_slug(args.course):
            raise ValueError("Use a course ID made of lowercase letters, digits and hyphens.")
        slug = args.course
        source = "migarci2/leporo" if args.source is None else args.source
    url = _source(source, args.https)
    destination = (args.directory or Path(slug or source.split("/")[1])).absolute()
    if os.path.lexists(destination):
        raise ValueError("Choose a new directory. The destination already exists.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    # Validate in a fresh sibling so a failed import never leaves a half-built course.
    with TemporaryDirectory(dir=destination.parent, prefix=".leporo-") as stage:
        checkout = Path(stage) / "course"
        _call(stage, "git", "-c", "core.hooksPath=" + os.devnull, "clone", "--no-hardlinks",
              "--no-recurse-submodules", "--template=", "--", url, str(checkout))
        courses = list(validate(checkout)["courses"])
        if slug is None and len(courses) == 1:
            slug = courses[0]
        if slug:
            if slug not in courses:
                raise ValueError("Course not found. Available course IDs: " + ", ".join(courses))
            _call(checkout, "git", "config", "--local", "leporo.course", slug)
        sha = _commit(checkout, "HEAD")
        if os.path.lexists(destination):
            raise ValueError("The destination appeared during cloning. Choose a new directory.")
        checkout.rename(destination)
    if args.json:
        return dict(path=str(destination), origin=url, course=slug, courses=courses, headRefOid=sha)
    return f"Cloned into {destination}\n" + (f"Active course: {slug}" if slug else "Courses: " + ", ".join(courses))


def _publish(args, root, validate):
    if not args.confirm and not args.dry_run:
        raise ValueError("Choose --dry-run or --confirm.")
    if Path(_call(root, "git", "rev-parse", "--show-toplevel")).resolve() != root.resolve():
        raise ValueError("Publish from the root of a course checkout.")
    url = _call(root, "git", "remote", "get-url", "--push", "--all", "origin", allow=(2,))
    repo = github_repo(url)
    if not repo and not (url.startswith(("/", "./", "../")) and "\n" not in url and (root / url).is_dir()):
        raise ValueError("Set exactly one GitHub SSH, HTTPS or local directory as the push destination for origin.")
    branch = _call(root, "git", "branch", "--show-current")
    sha = _commit(root, "HEAD")
    slug = _call(root, "git", "config", "--local", "--get", "leporo.course", allow=(1,)) or None
    courses = validate(root)["courses"]
    if not slug and len(courses) == 1:
        slug = next(iter(courses))
    if slug and (not valid_slug(slug) or slug not in courses):
        raise ValueError("The active course is missing from this catalog.")
    blockers = []
    if not branch or not sha:
        blockers.append("Check out a branch with a commit before publishing.")
    if _dirty(root):
        blockers.append("Commit or set aside outstanding changes. Review git status first.")
    if not args.dry_run:
        if blockers:
            raise ValueError(" ".join(blockers))
        _call(root, "git", "-c", "remote.origin.mirror=false", "push", "--no-follow-tags",
              "--recurse-submodules=no", "origin", f"{sha}:refs/heads/{branch}")
    link = None
    if repo and slug and sha:
        query = urlencode({"repo": repo, "course": slug, "ref": sha}, safe="/")
        link = "https://migarci2.github.io/leporo/app.html?" + query
    if args.json:
        return dict(dryRun=args.dry_run, origin=url, branch=branch, headRefOid=sha,
                    course=slug, readerUrl=link, blockers=blockers)
    action = "Local preview" if args.dry_run else "Pushed"
    lines = [f"{action} · {branch or '(detached)'} {sha} → {url}", *blockers]
    if link:
        lines.append("Reader link for public repositories: " + link)
    if args.dry_run:
        lines.append("Nothing sent. Publishing requires --confirm.")
    return "\n".join(lines)


def run(args, root, validate):
    try:
        if args.command == "clone":
            return _clone(args, validate)
        if args.command == "publish":
            return _publish(args, root, validate)
        raise ValueError("Choose clone or publish.")
    except OSError as exc:
        raise ValueError("Cannot access the checkout. Check permissions and the destination path.") from exc
