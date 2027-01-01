"""Clone and publish against throwaway Git repositories with network protocols disabled."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from cli import repository
from examples.check import load


class CourseCheckouts(unittest.TestCase):
    def setUp(self):
        area = tempfile.TemporaryDirectory()
        self.addCleanup(area.cleanup)
        self.work = Path(area.name)
        self.remote = self.work / "origin.git"
        self.copy = self.work / "local copy"
        environment = patch.dict(os.environ, GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull,
                                 GIT_ALLOW_PROTOCOL="file", GIT_AUTHOR_NAME="Test",
                                 GIT_COMMITTER_NAME="Test", GIT_AUTHOR_EMAIL="test@example.org",
                                 GIT_COMMITTER_EMAIL="test@example.org")
        environment.start()
        self.addCleanup(environment.stop)
        self.parser = argparse.ArgumentParser()
        repository.add_parser(self.parser.add_subparsers(dest="command"))
        seed = self.work / "source"
        examples = seed / "examples"
        examples.mkdir(parents=True)
        self.git("init", "--initial-branch=main", root=seed)
        self.git("commit", "--allow-empty", "-m", "First revision", root=seed)
        shutil.copyfile(Path(__file__).resolve().parents[1] / "examples/fractions.json", examples / "fractions.json")
        (examples / "check.py").write_text("raise RuntimeError('Never execute code from a clone')")
        catalog = {"courses": {"course-1": {"title": "Fractions", "units": ["food"]}},
                   "units": {"food": {"title": "Sharing", "lessons": ["fractions"]}},
                   "lessons": {"fractions": {}}}
        (examples / "catalog.json").write_text(json.dumps(catalog))
        self.git("add", "examples", root=seed)
        self.git("commit", "-m", "Add course", root=seed)
        self.git("clone", "--bare", "--no-hardlinks", str(seed), str(self.remote), root=self.work)

    def git(self, *args, root=None):
        return subprocess.run(["git", *args], cwd=root or self.copy, text=True,
                              capture_output=True, check=True).stdout.strip()

    def invoke(self, *args, machine=True):
        parsed = self.parser.parse_args(args)
        parsed.json = machine
        return repository.run(parsed, self.copy, load)

    def clone(self):
        return self.invoke("clone", "course-1", str(self.copy), "--source", str(self.remote))

    def test_history_active_course_and_explicit_nonforced_push(self):
        result = self.clone()
        self.assertEqual(result["course"], "course-1")
        self.assertEqual(self.git("config", "--local", "leporo.course"), "course-1")
        self.assertEqual(self.git("rev-list", "--count", "HEAD"), "2")
        old = result["headRefOid"]
        (self.copy / "edit").write_text("Improvement")
        self.assertTrue(self.invoke("publish", "--dry-run")["blockers"])
        with self.assertRaisesRegex(ValueError, "outstanding changes"):
            self.invoke("publish", "--confirm")
        self.git("add", "edit")
        self.git("commit", "-m", "My revision")
        preview = self.invoke("publish", "--dry-run")
        self.assertEqual(preview["blockers"], [])
        self.assertNotEqual(preview["headRefOid"], old)
        self.assertEqual(self.git("rev-parse", "HEAD", root=self.remote), old)
        result = self.invoke("publish", "--confirm")
        self.assertFalse(result["dryRun"])
        self.assertIsNone(result["readerUrl"])
        self.assertEqual(self.git("rev-parse", "HEAD", root=self.remote), result["headRefOid"])
        self.git("switch", "-c", "diverged", old)
        self.git("commit", "--allow-empty", "-m", "Conflicting history")
        self.git("branch", "-M", "main")
        with self.assertRaisesRegex(ValueError, "Git push failed"):
            self.invoke("publish", "--confirm")
        self.assertEqual(self.git("rev-parse", "HEAD", root=self.remote), result["headRefOid"])

    def test_ssh_https_repo_shorthand_and_single_course_reader_link(self):
        # Git rewrites each test URL to the bare repository. Only the file transport is allowed.
        for i, (args, url) in enumerate((
            (["course-1"], "git@github.com:migarci2/leporo.git"),
            (["course-1", "--https"], "https://github.com/migarci2/leporo.git"),
            (["teacher/course"], "git@github.com:teacher/course.git"),
            (["course-1", "--source", "teacher/course"], "git@github.com:teacher/course.git"),
            (["course-1", "--source", "ssh://git@github.com/teacher/course.git"], "ssh://git@github.com/teacher/course.git"),
            (["course-1", "--source", "https://github.com/teacher/course"], "https://github.com/teacher/course.git"),
        )):
            self.copy = self.work / f"copy-{i}"
            with patch.dict(os.environ, GIT_CONFIG_COUNT="1", GIT_CONFIG_VALUE_0=url,
                            GIT_CONFIG_KEY_0=f"url.{self.remote.as_uri()}.insteadOf"):
                result = self.invoke("clone", args[0], str(self.copy), *args[1:])
            self.assertEqual(result["origin"], url)
            self.assertEqual(self.git("config", "--local", "leporo.course"), "course-1")
            self.git("config", "--unset", "leporo.course")
            preview = self.invoke("publish", "--dry-run")
            owner = "migarci2/leporo" if i < 2 else "teacher/course"
            self.assertEqual(preview["readerUrl"], "https://migarci2.github.io/leporo/app.html?"
                             f"repo={owner}&course=course-1&ref={result['headRefOid']}")

    def test_publishing_a_new_branch_updates_its_tracking_ref_only(self):
        main = self.clone()["headRefOid"]
        branch = "lesson/fractions"
        self.git("switch", "-c", branch)
        (self.copy / "edit").write_text("Another example")
        self.git("add", "edit")
        self.git("commit", "-m", "Extend the lesson")
        self.git("tag", "-a", "private-tag", "-m", "Local annotation")
        self.git("config", "push.followTags", "true")
        result = self.invoke("publish", "--confirm")
        self.assertEqual(result["branch"], branch)
        self.assertEqual(self.git("rev-parse", f"origin/{branch}"), result["headRefOid"])
        self.assertEqual(self.git("rev-parse", branch, root=self.remote), result["headRefOid"])
        self.assertEqual(self.git("rev-parse", "main", root=self.remote), main)
        self.assertEqual(self.git("tag", root=self.remote), "")

    def test_no_overwrites_or_abandoned_invalid_course(self):
        with self.assertRaisesRegex(ValueError, "Course not found"):
            self.invoke("clone", "missing", str(self.copy), "--source", str(self.remote))
        self.assertFalse(self.copy.exists())
        self.assertFalse(list(self.work.glob(".leporo-*")))
        self.copy.mkdir()
        sentinel = self.copy / "notes"
        sentinel.write_text("untouched")
        with self.assertRaisesRegex(ValueError, "already exists"):
            self.clone()
        self.assertEqual(sentinel.read_text(), "untouched")

    def test_multi_course_checkout_keeps_selection_optional(self):
        seed = self.work / "source"
        path = seed / "examples/catalog.json"
        catalog = json.loads(path.read_text())
        catalog["courses"]["course-2"] = catalog["courses"]["course-1"]
        path.write_text(json.dumps(catalog))
        self.git("commit", "-am", "Share a unit between courses", root=seed)
        with patch.dict(os.environ, GIT_CONFIG_COUNT="1", GIT_CONFIG_VALUE_0="git@github.com:teacher/course.git",
                        GIT_CONFIG_KEY_0=f"url.{seed.as_uri()}.insteadOf"):
            result = self.invoke("clone", "teacher/course", str(self.copy))
        self.assertIsNone(result["course"])
        self.assertEqual(result["courses"], ["course-1", "course-2"])
        self.assertIsNone(self.invoke("publish", "--dry-run")["readerUrl"])
        self.git("config", "--local", "leporo.course", "course-2")
        self.assertIn("course=course-2", self.invoke("publish", "--dry-run", machine=False))

    def test_detached_head_and_invalid_data_cannot_publish(self):
        self.clone()
        self.git("switch", "--detach")
        with self.assertRaisesRegex(ValueError, "Check out a branch"):
            self.invoke("publish", "--confirm")
        self.git("switch", "main")
        (self.copy / "examples/catalog.json").write_text("{}")
        self.git("commit", "-am", "Remove catalog")
        with self.assertRaisesRegex(ValueError, "Missing lesson index"):
            self.invoke("publish", "--confirm")
        self.assertNotEqual(self.git("rev-parse", "HEAD"), self.git("rev-parse", "HEAD", root=self.remote))

    def test_malformed_sources_and_multiple_push_destinations(self):
        for source in ("https://u:private@github.com/org/repo.git", "ext::false", "https://other.invalid/x"):
            with self.assertRaises(ValueError) as caught:
                self.invoke("clone", "course-1", str(self.copy), "--source", source)
            self.assertNotIn("private", str(caught.exception))
        with self.assertRaisesRegex(ValueError, "lowercase"):
            self.invoke("clone", "Bad_Course", str(self.copy))
        self.clone()
        self.git("remote", "set-url", "origin", "https://u:private@github.com/org/repo.git")
        with self.assertRaises(ValueError) as caught:
            self.invoke("publish", "--dry-run")
        self.assertNotIn("private", str(caught.exception))
        self.git("remote", "set-url", "--add", "--push", "origin", "git@github.com:teacher/course.git")
        self.git("remote", "set-url", "--add", "--push", "origin", str(self.remote))
        with self.assertRaisesRegex(ValueError, "exactly one"):
            self.invoke("publish", "--confirm")
