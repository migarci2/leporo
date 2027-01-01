"""Exercise the local reader with only a temporary agy on PATH."""

from concurrent.futures import ThreadPoolExecutor
from io import StringIO
import json
import os
from pathlib import Path
import sys
import tempfile
import time
from unittest.mock import patch

from cli import main, server
from tests.test_gemini import ARTICLE, NODE, ReaderTest


ROOT = Path(__file__).resolve().parents[1]
ID = "9aa76df4-eec2-4a2d-b7a5-718285bbfbce"
TASK = {"task": "Explain thirds", "points": ["equal parts"], "answer": "Three equal pieces"}
FAKE = r'''
import json, os, sys, time
from pathlib import Path

root = Path(__file__).parent
args = sys.argv[1:]
mode = os.environ.get("MODE")
assert "GEMINI_API_KEY" not in os.environ
if args[0] == "conversations":
    with (root / "clean").open("a") as log:
        print(json.dumps(args), file=log)
    if mode == "busy":
        while not (root / "release").exists():
            time.sleep(.01)
    sys.exit(mode == "kept")

event, = sys.stdin
agent = Path(".agents/agents/leporo.md")
assert set(Path(".").rglob("*")) == {agent, agent.parent, agent.parent.parent}
assert os.getsid(0) == os.getpid()
(root / "run").write_text(json.dumps([args, json.loads(event), str(Path.cwd()), agent.read_text()]))
brain = Path.home() / ".gemini/antigravity-cli/brain"
(brain / os.environ["ID"] / "logs").mkdir(parents=True)
print(json.dumps({"event": "init", "conversation_id": os.environ["ID"]}))
tool = "read_file" if mode == "forbidden" else "finish"
print(json.dumps({"event": "step_update", "step_update": {"step_type": "tool", "tool_name": tool}}), flush=True)
if mode == "broken":
    print("private output test-key")
    sys.exit()
if mode == "overflow":
    print(json.dumps({"event": "progress", "text": "x" * 1000000}), flush=True)
if mode in ("timeout", "forbidden", "overflow"):
    if mode == "timeout" and not os.fork():
        (root / "child").touch()
    time.sleep(1)
    (root / "late").touch()

result = {"status": "SUCCESS", "conversation_id": "325cbd67-7a8a-46f8-bb14-4133ad77dec6",
          "structured_output": json.loads(os.environ["OUTPUT"])}
print(json.dumps({"event": "result", **result} if mode == "flat" else {"event": "result", "result": result}))
'''


class Antigravity(ReaderTest):
    def setUp(self):
        super().setUp()
        area = tempfile.TemporaryDirectory()
        self.addCleanup(area.cleanup)
        self.root = Path(area.name)
        self.clean = self.root / "clean"
        agy = self.root / "agy"
        agy.write_text(f"#!{sys.executable}\n" + FAKE)
        agy.chmod(0o700)
        self.brain = self.root / ".gemini/antigravity-cli/brain"
        (self.brain / "someone-else").mkdir(parents=True)
        os.environ.update(PATH=area.name, HOME=area.name, ID=ID, OUTPUT=json.dumps({"concepts": [NODE]}))
        self.server.antigravity = True
        self.server.gemini = False

    def check_run(self, data, spec, model):
        args, event, directory, agent = json.loads((self.root / "run").read_text())
        self.assertFalse(Path(directory).exists())
        self.assertEqual(agent.splitlines(), [
            "---", "name: leporo", "description: Reads a text and answers with JSON.", "tools:",
            "  - finish", "excludeDefaultComponents: true", "mainAgent: true", "subagent: false",
            "---", *spec["instructions"]])
        schema = args[args.index("--json-schema") + 1]
        settings = args[args.index("--settings") + 1]
        self.assertEqual(json.loads(schema), spec["schema"])
        self.assertEqual(json.loads(settings), {"permissions": {
            "allow": [], "ask": [], "deny": ["command(*)", "read_file(*)", "write_file(*)",
                                             "read_url(*)", "execute_url(*)", "mcp(*)"]}})
        self.assertEqual(args, [
            "--no-server", "--agent", "leporo", "--model", model, "--sandbox", "--disable-slash-commands",
            "--print-timeout", "60s", "--input-format", "stream-json", "--output-format", "stream-json",
            "--json-schema", schema, "--settings", settings, "-p", ""])
        self.assertNotIn(data.get("text") or data["answer"], " ".join(args))
        self.assertEqual(json.loads(event["message"]["content"]), data)
        self.assertEqual(event["event"], "user")
        self.check_forgotten()
        self.https.assert_not_called()

    def check_forgotten(self):
        self.assertEqual(json.loads(self.clean.read_text()), ["conversations", "clean", "--yes", ID])
        self.assertEqual([item.name for item in self.brain.iterdir()], ["someone-else"])
        self.clean.unlink()

    def test_extract(self):
        self.assertEqual(self.tutor(), {"source": "Antigravity", "can": ["extract", "judge"]})
        self.assertFalse((self.root / "run").exists())
        article = dict(ARTICLE, text="界" * 12000)
        self.assertEqual(self.post(200, article), {"format": "leporo-page/1", "title": article["title"], "concepts": [NODE]})
        self.check_run(article, json.loads((ROOT / "extension/extraction.json").read_text()), "gemini-helium-low")

    def test_judge_with_both_sources(self):
        self.server.gemini = True
        result = {"points": [{"met": True, "quote": "equal pieces"}], "question": ""}
        os.environ.update(MODE="flat", ANTIGRAVITY_MODEL="gemini-alt", OUTPUT=json.dumps(result))
        self.assertEqual(self.post(200, TASK, "/api/judge"), result)
        self.check_run(TASK, json.loads((ROOT / "src/experiences/tutor.json").read_text())["judge"], "gemini-alt")

    def test_missing_executable_and_invalid_model(self):
        os.environ["ANTIGRAVITY_MODEL"] = "../invalid"
        self.post(503)
        self.assertFalse((self.root / "run").exists())
        (self.root / "agy").unlink()
        args = main.parse(["serve", "--antigravity"])
        with self.assertRaisesRegex(ValueError, "agy"):
            server.run(args, self.root, {})

    def test_invalid_result_and_cleanup(self):
        os.environ["MODE"] = "broken"
        self.assertIn("Antigravity", self.post(502)["error"])
        self.check_forgotten()
        os.environ.update(MODE="flat", ID=ID + " --all", OUTPUT=json.dumps({"concepts": [NODE, NODE]}))
        self.post(502)
        self.assertFalse(self.clean.exists())
        os.environ.update(ID=ID, OUTPUT=json.dumps({"points": [], "question": ""}))
        self.post(502, TASK, "/api/judge")
        self.assertIn(ID, self.clean.read_text())

    def test_kept_conversation_is_reported(self):
        os.environ["MODE"] = "kept"
        with patch("sys.stderr", StringIO()) as log:
            self.post(200)
            self.assertEqual(log.getvalue(), f"Antigravity kept a conversation. Delete it with: agy conversations clean {ID}\n")
            os.environ["MODE"] = ""
            self.post(200)
            self.assertEqual(log.getvalue().count("\n"), 1)

    def test_kill_before_side_effect(self):
        for mode, status in (("forbidden", 502), ("overflow", 502), ("timeout", 504)):
            with self.subTest(mode=mode), patch("cli.antigravity.TIMEOUT", .4):
                os.environ["MODE"] = mode
                self.assertIn("Antigravity", self.post(status)["error"])
                self.assertFalse(Path(json.loads((self.root / "run").read_text())[2]).exists())
                self.check_forgotten()
        self.assertTrue((self.root / "child").exists())
        time.sleep(1.1)
        self.assertFalse((self.root / "late").exists())

    def test_busy_until_cleanup_finishes(self):
        os.environ["MODE"] = "busy"
        with ThreadPoolExecutor(1) as pool:
            first = pool.submit(self.post, 200)
            try:
                deadline = time.monotonic() + 2
                while not self.clean.exists() and time.monotonic() < deadline:
                    time.sleep(.01)
                self.assertTrue(self.clean.exists())
                self.assertEqual(self.post(429, TASK, "/api/judge"),
                                 {"error": "Antigravity is busy. Try again in a moment."})
            finally:
                (self.root / "release").touch()
            first.result()
        self.post(200)
