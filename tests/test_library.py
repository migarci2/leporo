"""Protect the example answers without tying the general course format to a particular exercise."""

from copy import deepcopy
import json
from pathlib import Path
import tempfile
import unittest

from examples import check


class Library(unittest.TestCase):
    def test_fraction_answers(self):
        questions = check.validate(check.load()["lessons"]["fractions"])
        expected = [45 * 2 // 5, 56 * 3 // 7, 64 * 5 // 8, 72 * 7 // 9,
                    54 * 5 // 6, 56 * 3 // 8, 63 * 4 // 7]
        self.assertEqual([int(q["options"][q["answer"]].split()[0]) for q in questions], expected)

    def test_invalid_inputs(self):
        for text in ['{"x":0,"x":1}', '{"__proto__":1}', '[NaN]', '["' + 'é' * 1_000_000 + '"]']:
            with self.assertRaises(ValueError):
                check.parse(text)
        for value in ["bad\0title", "\ud800", "", 4]:
            self.assertFalse(check.strings([value]))
        data = check.load()
        for change in ({"answer": True}, {"answer": 4}, {"options": ["a", "b", "c", "a "]},
                       {"table": [["one", "two"], ["one"]]}, {"notes": "private"}):
            library = deepcopy(data)
            library["lessons"]["fractions"]["steps"][2].update(change)
            with self.assertRaises(ValueError):
                check.validate_library(library)

    def test_offline_script_payload_contains_data_only(self):
        library = check.load()
        lesson = library["lessons"]["projection"]
        lesson["title"] = '</script><img src="bad"> • 中文'
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            (path / "site").mkdir()
            (path / "lesson.html").write_bytes((check.ROOT / "lesson.html").read_bytes())
            check.sync(library, path, True)
            check.sync(library, path)
            html = (path / "lesson.html").read_text()
            value = html.split('<script type="application/json" id="content">', 1)[1].split("</script>", 1)[0]
            self.assertNotIn("<", value)
            self.assertEqual(json.loads(value)["projection"]["title"], lesson["title"])
