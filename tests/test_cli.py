"""Exercise the actual executable against isolated checkouts and data-only courses."""

import copy
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from examples import check

ROOT = Path(__file__).resolve().parents[1]


class LeporoCLI(unittest.TestCase):
    def setUp(self):
        area = tempfile.TemporaryDirectory()
        self.addCleanup(area.cleanup)
        self.work = Path(area.name)
        self.cli = self.work / "leporo"
        self.cli.symlink_to(ROOT / "leporo")
        self.root = self.work / "working copy"
        self.examples = self.root / "examples"
        shutil.copytree(ROOT / "examples", self.examples, ignore=shutil.ignore_patterns("*.py", "__pycache__"))
        (self.examples / "__init__.py").write_text("raise RuntimeError('Untrusted checkout')")
        self.env = dict(os.environ, PYTHONPATH=str(self.root), GIT_CONFIG_GLOBAL=os.devnull,
                        GIT_CONFIG_NOSYSTEM="1", GIT_ALLOW_PROTOCOL="file", GIT_AUTHOR_NAME="Test",
                        GIT_COMMITTER_NAME="Test", GIT_AUTHOR_EMAIL="test@example.org",
                        GIT_COMMITTER_EMAIL="test@example.org")
        self.source = self.examples / "projection.json"
        self.lesson = check.read(self.source)
        self.draft = copy.deepcopy(self.lesson["steps"][3])
        self.draft["body"][0] += " Check the direction."

    def invoke(self, *args, cwd=None, stdin="", error=False):
        result = subprocess.run([self.cli, *args], cwd=cwd or self.root, env=self.env, input=stdin,
                                text=True, capture_output=True, timeout=15)
        self.assertEqual(result.returncode, int(error), result.stdout + result.stderr)
        if "--json" in args:
            data = json.loads(result.stdout)
            if error:
                self.assertIn("error", data)
            return data
        return result.stderr if error else result.stdout

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.root, env=self.env, check=True, capture_output=True)

    def commit_library(self):
        self.git("init", "--initial-branch=main")
        self.git("add", "examples")
        self.git("commit", "-m", "Original lessons")

    def add_readers(self):
        (self.root / "site").mkdir()
        for name in ("lesson.html", "site/library.js"):
            shutil.copyfile(ROOT / name, self.root / name)

    def test_external_binary_global_options_and_views(self):
        counts = self.invoke("--json", "-C", self.root.name, "check", cwd=self.work)
        self.assertFalse(counts["readers"])
        courses = self.invoke("course", "--json", "list")
        self.assertEqual(counts["courses"], len(courses))
        self.assertIn("linear-regression", [course["id"] for course in courses])
        self.assertEqual(self.invoke("course", "list", "--json", cwd=self.work), courses)
        self.invoke("course", "list", "-C", self.work, "--json", error=True)
        self.invoke("check", "--write", cwd=self.work, error=True)
        self.assertIn("projection", self.invoke("course", "view", "linear-regression"))
        unit = self.invoke("unit", "view", "vector-projection", "--json")
        self.assertEqual(unit["lessons"], ["projection"])
        lesson = self.invoke("lesson", "view", "projection", "--json")
        self.assertEqual(lesson["held"], self.lesson["held"])
        self.assertIn("Independent check", self.invoke("lesson", "view", "projection"))
        self.invoke("lesson", "view", "bad-id", "--json", error=True)
        self.invoke("unknown", "--json", error=True)

    def test_apply_download_then_stdin_and_compare_to_commits(self):
        self.commit_library()
        self.add_readers()
        original = self.source.read_bytes()
        edit = self.work / "projection-exercise-2.json"
        edit.write_text(json.dumps(self.draft))
        command = ("exercise", "apply", "projection", "2")
        preview = self.invoke(*command, "../" + edit.name, "--dry-run", "--json")
        self.assertEqual(preview["fields"], ["body"])
        self.assertEqual(self.source.read_bytes(), original)
        self.invoke(*command, "-", stdin=edit.read_text())
        before = self.lesson["steps"][3]["body"][0].encode("utf-8")
        self.assertEqual(self.source.read_bytes(), original.replace(before, self.draft["body"][0].encode("utf-8")))
        self.lesson["steps"][3] = self.draft
        self.assertEqual(check.read(self.source), self.lesson)
        self.assertTrue(self.invoke("check", "--json")["readers"])
        changes = self.invoke("diff", "--json")["changes"]
        self.assertEqual(len(changes), 1)
        self.assertEqual(changes[0]["exercise"], 2)
        self.assertEqual(changes[0]["after"], {"body": self.draft["body"]})
        self.git("commit", "-am", "Improve the second question")
        self.assertEqual(self.invoke("diff", "--json")["changes"], [])
        self.assertIn("projection · exercise 2", self.invoke("diff", "--base", "HEAD~1"))
        self.invoke("diff", "--base", "no-such-ref", "--json", error=True)

    def test_prerequisite_view_and_diff(self):
        self.commit_library()
        self.assertIn("Requires projection", self.invoke("lesson", "view", "least-squares"))
        path = self.examples / "least-squares.json"
        data = check.read(path)
        del data["requires"]
        path.write_text(json.dumps(data))
        change, = self.invoke("diff", "--json")["changes"]
        self.assertEqual(change["before"], {"requires": ["projection"]})
        self.assertEqual(change["after"], {})

    def test_invalid_edits_and_stale_reader_leave_the_source_alone(self):
        self.add_readers()
        old = self.source.read_bytes()
        for bad in (dict(self.draft, answer=True), dict(self.draft, options=["x"] * 4),
                    dict(self.draft, history="private"), self.lesson["held"], []):
            self.invoke("exercise", "apply", "projection", "1", "-", "--json", error=True, stdin=json.dumps(bad))
        self.invoke("exercise", "apply", "projection", "7", "-", "--json", error=True)
        bundle = self.root / "site/library.js"
        bundle.write_text("stale")
        self.invoke("exercise", "apply", "projection", "1", "-", error=True, stdin=json.dumps(self.draft))
        self.assertEqual(self.source.read_bytes(), old)
        self.assertEqual(bundle.read_text(), "stale")
        self.invoke("check", "--write")
        self.invoke("check")

    def test_symlinks_are_never_read_or_replaced(self):
        self.add_readers()
        edit = self.work / "edit.json"
        edit.write_text(json.dumps(self.draft))
        (self.root / "input").symlink_to(self.work)
        self.invoke("exercise", "apply", "projection", "2", "input/edit.json", error=True)
        self.invoke("course", "export", "linear-regression", "input/output", error=True)
        bundle = self.root / "site/library.js"
        bundle.unlink()
        bundle.symlink_to(edit)
        self.invoke("exercise", "apply", "projection", "2", "../edit.json", error=True)
        self.invoke("check", "--write", error=True)
        self.assertEqual(check.read(self.source), self.lesson)
        self.assertTrue(bundle.is_symlink())
        self.assertEqual(check.read(edit), self.draft)

    def test_public_pack_and_directory_round_trip_exclude_private_data(self):
        (self.examples / "progress.json").write_text('{"history":"private"}')
        (self.root / ".env").write_text("private")
        course = "linear-regression"
        pack = self.work / "model.leporo.json"
        self.invoke("course", "pack", course, pack)
        data = check.read(pack)
        self.assertEqual(data["format"], "leporo-course/1")
        self.assertEqual(data["course"], course)
        self.assertNotIn("private", pack.read_text())
        self.assertEqual(list(data["lessons"]), ["projection", "least-squares", "explain-fit"])
        self.invoke("course", "pack", course, pack, error=True)
        self.invoke("course", "export", course, "../exported")
        self.invoke("course", "import", pack.name, "imported", cwd=self.work)
        for name in ("exported", "imported"):
            folder = self.work / name
            self.assertEqual(check.load(folder), {key: data[key] for key in check.GROUPS})
            self.assertEqual({p.name for p in (folder / "examples").iterdir()},
                             {"catalog.json", "LICENSE.md", "projection.json", "least-squares.json", "explain-fit.json"})
            self.assertFalse(self.invoke("check", "--json", cwd=folder)["readers"])
            self.invoke("course", "import", pack, folder, error=True)
            self.invoke("course", "export", course, folder, error=True)

    def test_bad_packs_cannot_create_files(self):
        pack = self.work / "bad.json"
        self.invoke("course", "pack", "linear-regression", pack)
        data = check.read(pack)
        broken = copy.deepcopy(data)
        broken["units"]["linear-models"]["lessons"] = ["../outside"]
        private = copy.deepcopy(data)
        private["lessons"]["projection"]["steps"][0]["notes"] = "private"
        incomplete = copy.deepcopy(data)
        incomplete["courses"]["linear-regression"]["units"] = ["linear-models"]
        for bad in (broken, private, incomplete, dict(data, secret="private"), dict(data, format="wrong"),
                    dict(data, course="outside"), {"format": data["format"]}):
            pack.write_text(json.dumps(bad))
            self.invoke("course", "import", pack, "../out", "--json", error=True)
            self.assertFalse((self.work / "out").exists())

    def test_code_round_trip_view_edits_and_diff(self):
        image = {"type": "image", "src": "data:image/png;base64,QQ==", "alt": "A square."}
        step = dict(type="code", title="A square", body=["Count the shapes."], media=[image],
                    cases=[dict(input="square", expected=1)], solution=["Return the number."])
        lesson = dict(experience="code", languages=["python"], title="Shapes", steps=[step] * 7,
                      held=dict(step, body=["Try a different shape."]))
        self.source.write_text(json.dumps(lesson))
        self.commit_library()
        self.add_readers()
        self.invoke("check", "--write")
        page = (self.root / "lesson.html").read_text()
        value = page.split('<script type="application/json" id="content">', 1)[1].split("</script>", 1)[0]
        self.assertEqual(json.loads(value)["projection"], lesson)
        view = self.invoke("lesson", "view", "projection")
        for text in ("python", "Exercise 7", "A square.", '"square" → 1', "Independent check"):
            self.assertIn(text, view)
        self.assertNotIn("base64", view)
        pack = self.work / "shapes.leporo.json"
        self.invoke("course", "pack", "linear-regression", pack)
        self.invoke("course", "import", pack, "../shapes")
        self.assertEqual(check.read(self.work / "shapes/examples/projection.json"), lesson)
        self.assertEqual(check.read(self.work / "shapes/examples/catalog.json")["lessons"]["projection"],
                         check.read(self.examples / "catalog.json")["lessons"]["projection"])

        draft = dict(step, cases=[dict(input="square", expected=True)])
        command = ("exercise", "apply", "projection")
        for n in ("0", "-1", "8"):
            self.invoke(*command, n, "-", "--json", stdin=json.dumps(draft), error=True)
        self.invoke(*command, "1", "-", "--json", stdin=json.dumps(self.draft), error=True)
        self.assertEqual(check.read(self.source), lesson)
        self.invoke(*command, "7", "-", "--json", stdin=json.dumps(draft))
        self.assertIs(check.read(self.source)["steps"][6]["cases"][0]["expected"], True)
        self.assertEqual(check.read(self.source)["held"], lesson["held"])
        changes = self.invoke("diff", "--json")["changes"]
        self.assertEqual([(c["exercise"], c["fields"]) for c in changes], [(7, ["cases"])])

        for n in (6, 8):
            lesson.update(languages=["javascript"], steps=[step] * n)
            self.source.write_text(json.dumps(lesson))
            changes = self.invoke("diff", "--json")["changes"]
            self.assertEqual(changes[0]["fields"], ["languages"])
            self.assertEqual(changes[1]["exercise"], max(n, 7))
            self.assertEqual(changes[1]["before" if n == 6 else "after"], step)

    def test_mixed_round_trip_edit_and_reviews(self):
        clip = dict(type="video", src="https://example.org/launch.mp4", transcript="Two angles reach one target.")
        video = dict(experience="video", type="video", title="Watch the flight", body=["Watch."], media=[clip])
        code = dict(experience="code", type="code", id="angle", title="Match", body=["Find a second angle."],
                    cases=[dict(input=60, expected=30)], solution=["Return 90 minus the input."])
        flight = dict(experience="trajectory", type="trajectory", title="Launch", body=["Reach 35 m."],
                      speed=20, angle=45, target=35, tolerance=1, solution=["Try 30°."])
        linked = {**flight, "from": "angle", "id": "trial"}
        note = {"experience": "standard", "type": "text", "from": "trial", "title": "Result", "body": ["Compare."]}
        held = dict(self.lesson["held"], experience="standard")
        review = dict(flight, body=["Reach 34 m."], target=34, solution=["Try 28°."])
        lesson = dict(experience="mixed", languages=["python"], title="Angles", steps=[video, code, linked, note],
                      held=held, reviews=[review])
        self.source.write_text(json.dumps(lesson))
        self.commit_library()
        self.add_readers()
        self.invoke("check", "--write")
        pack = self.work / "angles.leporo.json"
        self.invoke("course", "pack", "linear-regression", pack)
        self.invoke("course", "import", pack, "../angles")
        imported = self.work / "angles"
        self.assertEqual(check.read(imported / "examples/projection.json"), lesson)
        counts = self.invoke("check", "--json", cwd=imported)
        self.assertEqual([counts[k] for k in ("steps", "exercises", "checks", "reviews")], [19, 11, 3, 4])
        self.assertEqual(check.lesson_data(self.invoke("lesson", "view", "projection", "--json", cwd=imported)), lesson)
        view = self.invoke("lesson", "view", "projection", cwd=imported)
        for text in (clip["transcript"], "code · id angle", "Exercise 2", "trajectory · id trial · from angle",
                     "20 m/s", "35 ± 1 m", "standard · from trial", "Independent check", "Review 1", "Reach 34 m."):
            self.assertIn(text, view)
        self.assertNotIn("Exercise 3", view)
        cmd = ("exercise", "apply", "projection", "2", "-", "--json")
        for invalid in (dict(linked, id="other"), dict(linked, experience="standard"),
                        {**linked, "from": "trial"}, dict(linked, target=159), dict(linked, body=review["body"])):
            self.invoke(*cmd, stdin=json.dumps(invalid), error=True)
        self.invoke("exercise", "apply", "projection", "3", "-", stdin=json.dumps(held), error=True)
        self.assertEqual(check.read(self.source), lesson)
        draft = {**flight, "angle": 35}
        del draft["experience"]
        result = self.invoke(*cmd, stdin=json.dumps(draft))
        self.assertEqual(result["fields"], ["angle"])
        linked["angle"] = 35
        self.assertEqual(check.read(self.source), lesson)
        self.invoke("check")
        lesson["reviews"][0]["body"] = ["Try 34 m again."]
        lesson["reviews"].append(dict(held, body=["What changes?"]))
        self.source.write_text(json.dumps(lesson))
        changes = self.invoke("diff", "--json")["changes"]
        self.assertEqual([(c.get("exercise"), c.get("review")) for c in changes], [(2, None), (None, 1), (None, 2)])
        self.assertIn("review 2", self.invoke("diff"))
        del lesson["reviews"]
        self.source.write_text(json.dumps(lesson))
        removed = self.invoke("diff", "--json")["changes"][-1]
        self.assertEqual((removed["review"], removed["after"]), (1, {}))

    def test_repository_and_pr_preview_dispatch(self):
        self.commit_library()
        clone = self.work / "clone"
        self.invoke("clone", "linear-regression", clone.name, "--source", self.root, cwd=self.work)
        self.assertFalse(self.invoke("publish", "--dry-run", "--json", cwd=clone)["blockers"])
        result = self.invoke("pr", "create", "--title", "Improve", "--body", "Checked",
                             "--dry-run", "--json", cwd=clone)
        self.assertTrue(result["dryRun"])
        self.assertTrue(result["blockers"])
