"""Use local Git histories and intercept every gh invocation before it can connect."""

import argparse
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

from cli import pulls


class PullRequests(unittest.TestCase):
    create = ["create", "--title", "Fractions", "--body", "Checked all four choices."]

    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        environment = patch.dict(os.environ, GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull,
                                 GIT_AUTHOR_NAME="Test", GIT_AUTHOR_EMAIL="test@example.org",
                                 GIT_COMMITTER_NAME="Test", GIT_COMMITTER_EMAIL="test@example.org")
        environment.start()
        self.addCleanup(environment.stop)
        self.parser = argparse.ArgumentParser()
        pulls.add_parser(self.parser.add_subparsers(dest="command"))
        self.validate = Mock()
        self.calls = []
        self.replies = []
        real = subprocess.run

        def dispatch(args, **kw):
            if args[0] == "git":
                self.assertNotIn(args[1], ("fetch", "push", "pull", "ls-remote"))
                return real(args, **kw)
            self.assertEqual(args[0], "gh")
            self.assertEqual(kw["env"]["GH_PROMPT_DISABLED"], "1")
            self.assertEqual(kw["cwd"], self.root)
            self.calls.append((args, kw["input"]))
            status, stdout = self.replies.pop(0)
            return subprocess.CompletedProcess(args, status, stdout, "sensitive diagnostics")

        intercept = patch("subprocess.run", side_effect=dispatch)
        intercept.start()
        self.addCleanup(intercept.stop)
        self.git("init", "--initial-branch=main")
        self.git("commit", "--allow-empty", "-m", "Base")
        self.git("remote", "add", "origin", "git@github.com:migarci2/leporo.git")
        self.git("switch", "-c", "improve/fractions")
        (self.root / "lesson.json").write_text("{}")
        self.git("add", "lesson.json")
        self.git("commit", "-m", "Add exercise")
        self.sha = self.git("rev-parse", "HEAD")

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.root, text=True, capture_output=True,
                              check=True).stdout.strip()

    def invoke(self, *parts, machine=True):
        args = self.parser.parse_args(["pr", *parts])
        args.json = machine
        return pulls.run(args, self.root, self.validate)

    def test_preview_ssh_https_and_unpublished_head(self):
        for url in ("git@github.com:migarci2/leporo.git", "ssh://git@github.com/migarci2/leporo.git",
                    "https://github.com/migarci2/leporo"):
            self.git("remote", "set-url", "origin", url)
            result = self.invoke(*self.create, "--draft", "--dry-run")
            self.assertTrue(result["dryRun"] and result["draft"])
            self.assertEqual(result["repository"], "migarci2/leporo")
            self.assertEqual(result["files"], ["lesson.json"])
            self.assertEqual(result["headRefOid"], self.sha)
            self.assertIn("origin", result["blockers"][0])
        self.git("update-ref", "refs/remotes/origin/improve/fractions", self.sha)
        self.assertEqual(self.invoke(*self.create, "--dry-run")["blockers"], [])
        self.assertIn("Nothing sent", self.invoke(*self.create, "--dry-run", machine=False))
        self.assertEqual(self.git("status", "--porcelain"), "")
        self.assertFalse(self.calls)

    def test_dirty_wrong_branch_and_validation_stop_before_gh(self):
        self.git("switch", "main")
        (self.root / "draft").write_text("private notes")
        blocked = self.invoke(*self.create, "--dry-run")["blockers"]
        self.assertIn("contribution branch", " ".join(blocked))
        self.assertIn("outstanding changes", " ".join(blocked))
        for op in [self.create, ["checkout", "12"]]:
            with self.assertRaisesRegex(ValueError, "changes"):
                self.invoke(*op, "--confirm")
        self.assertEqual((self.root / "draft").read_text(), "private notes")
        self.validate.side_effect = ValueError("Invalid exercise")
        with self.assertRaisesRegex(ValueError, "Invalid exercise"):
            self.invoke(*self.create, "--confirm")
        self.assertFalse(self.calls)

    def test_detached_head_and_missing_base_have_actionable_previews(self):
        self.git("switch", "--detach")
        preview = self.invoke(*self.create, "--dry-run", "--base", "unavailable")
        self.assertIn("contribution branch", " ".join(preview["blockers"]))
        self.assertIn("Fetch the base branch", " ".join(preview["blockers"]))
        self.assertFalse(self.calls)

    def test_confirmation_checks_published_commit_and_supports_forks(self):
        self.replies = [(0, "0" * 40)]
        with self.assertRaisesRegex(ValueError, "differs from HEAD"):
            self.invoke(*self.create, "--confirm")
        self.assertEqual(self.calls[0][0][1:3], ("api", "repos/migarci2/leporo/git/ref/heads/improve/fractions"))
        url = "https://github.com/course-team/leporo/pull/42"
        self.replies = [(0, self.sha + "\n"), (0, url + "\n")]
        created = self.invoke(*self.create, "--repo", "course-team/leporo", "--draft", "--confirm")
        self.assertEqual(created["url"], url)
        command, body = self.calls[-1]
        self.assertIn("course-team/leporo", command)
        self.assertIn("--draft", command)
        self.assertEqual(command[command.index("--head") + 1], "migarci2:improve/fractions")
        self.assertEqual(body, self.create[-1])

    def test_read_only_and_nonpassing_checks(self):
        self.replies = [(0, '[{"number":12}]'), (0, '{"title":"New lesson"}'), (0, "patch \n"),
                        (8, '[{"bucket":"pending"}]'), (1, '[{"bucket":"fail","name":"content","link":""}]')]
        self.assertEqual(self.invoke("list", "--state", "merged"), [{"number": 12}])
        self.assertIn("merged", self.calls[-1][0])
        self.assertEqual(self.invoke("view", "12")["title"], "New lesson")
        self.assertIn("headRefOid", self.calls[-1][0][-1])
        self.assertEqual(self.invoke("diff", "12"), {"diff": "patch \n"})
        self.assertEqual(self.invoke("checks", "12")[0]["bucket"], "pending")
        self.assertIn("fail", self.invoke("checks", "12", machine=False))

    def test_explicit_checkout_review_and_commit_pinned_merge(self):
        for args in (["checkout", "12"], ["review", "12", "--approve"], ["merge", "12", "--head", self.sha]):
            with self.assertRaisesRegex(ValueError, "--confirm"):
                self.invoke(*args)
        with self.assertRaisesRegex(ValueError, "--body"):
            self.invoke("review", "12", "--comment", "--confirm")
        with self.assertRaisesRegex(ValueError, "headRefOid"):
            self.invoke("merge", "12", "--head", "abc", "--confirm")
        self.replies = [(0, "")] * 3
        self.invoke("checkout", "12", "--confirm")
        self.assertIn("--detach", self.calls[-1][0])
        self.invoke("review", "12", "--request-changes", "--body", "Fix the worked example.", "--confirm")
        self.assertIn("--request-changes", self.calls[-1][0])
        self.assertEqual(self.calls[-1][1], "Fix the worked example.")
        self.invoke("merge", "12", "--head", self.sha, "--confirm")
        self.assertEqual(self.calls[-1][0][-3:], ("--squash", "--match-head-commit", self.sha))

    def test_bad_targets_and_private_diagnostics(self):
        for args in (["view", "-1"], ["list", "--repo", "github.com/user/name"],
                     ["list", "--repo", "owner/.."], [*self.create, "--base=-other", "--dry-run"]):
            with self.assertRaises(ValueError):
                self.invoke(*args)
        self.git("remote", "set-url", "origin", "https://user:private@github.com/org/leporo.git")
        report = self.invoke(*self.create, "--dry-run")
        self.assertIsNone(report["repository"])
        self.assertNotIn("private", str(report))
        self.assertFalse(self.calls)
        self.replies = [(1, "")]
        with self.assertRaisesRegex(ValueError, "GitHub request failed") as caught:
            self.invoke("view", "12", "--repo", "org/leporo")
        self.assertNotIn("sensitive", str(caught.exception))
