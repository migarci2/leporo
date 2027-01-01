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
        for value in ["bad\0title", "\ud800", "", "\ufeff \ufeff", 4]:
            self.assertFalse(check.strings([value]))
        data = check.load()
        for change in ({"answer": True}, {"answer": 4}, {"options": ["a", "b", "c", "a "]},
                       {"table": [["one", "two"], ["one"]]}, {"notes": "private"}):
            library = deepcopy(data)
            library["lessons"]["fractions"]["steps"][2].update(change)
            with self.assertRaises(ValueError):
                check.validate_library(library)

    def test_code_exercises_are_data(self):
        lesson = dict(title="Echo", experience="code", languages=["python", "javascript"])
        step = dict(type="code", title="Echo a value", body=["Return the input."], hint="Use return.",
                    cases=[dict(input=[True, "", "🦊" * 256, -1_000_000], expected=[])], solution=["Return value."])
        held = dict(step, body=["Return a new input."])
        data = check.load()

        def verify(**changes):
            data["lessons"]["projection"] = {**lesson, "steps": [step], "held": held, **changes}
            check.validate_library(data)

        verify()
        verify(languages=["python"], steps=[dict(step, cases=step["cases"] * 12)] * 24)
        for change in (dict(experience="custom"), dict(experience="standard"), dict(languages=None),
                       dict(languages=[]), dict(languages=["python", "python"]), dict(languages=["py"]),
                       dict(steps=[]), dict(steps=[step] * 25), dict(held=step), dict(held=dict(held, type="question"))):
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify(**change)
        for change in (dict(starter="run()"), dict(source="private"), dict(cases=[]), dict(cases=[{}]),
                       dict(cases=step["cases"] * 13), dict(cases=[dict(input=0, expected=0, test="code")]),
                       dict(hint=" "), dict(solution=[]), dict(body=[""])):
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify(steps=[dict(step, **change)])
        for bad in (None, {}, [[1]], [1] * 65, "a" * 257, "\0", "\ud800", 1.5, 1_000_001, -1_000_001, float("inf")):
            for key in ("input", "expected"):
                case = {**step["cases"][0], key: bad}
                with self.subTest(key=key, bad=bad), self.assertRaises(ValueError):
                    verify(held=dict(held, cases=[case]))

    def test_shared_experiences_are_pinned(self):
        step = dict(type="activity", title="Three quarters", body=["Move the hare."],
                    data=dict(target=0.75, parts=4), solution=["Count three parts."])
        held = dict(step, data=dict(target=0.4, parts=5))
        pin = {"ada/number-line": "a" * 40}

        def verify(pins=pin, **changes):
            data = check.load()
            data["lessons"]["projection"] = {
                "title": "Line", "experience": "ada/number-line", "steps": [step], "held": held, **changes}
            for name in ("linear-regression", "dimensionality-reduction"):
                if pins is not None:
                    data["courses"][name]["dependencies"] = pins
            check.validate_library(data)

        verify()
        for pins in (None, {}, [], {"ada/number-line": "main"}, {"ada/number-line": "A" * 40},
                     {"ada/orbit": "a" * 40}, {**pin, "ada/orbit": "a" * 40}):
            with self.subTest(pins=pins), self.assertRaises(ValueError):
                verify(pins)
        reordered = dict(step, data=dict(parts=4, target=0.75))
        for change in (dict(experience="ada"), dict(experience="ada/../x"), dict(languages=["python"]), dict(steps=[]),
                       dict(steps=[step] * 25), dict(held=step), dict(held=reordered), dict(held=dict(held, type="question"))):
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify(**change)
        for change in (dict(data=[]), dict(data={"text": "a" * 16384}), dict(data={"text": "\0"}), dict(html="<b>"),
                       dict(title=""), dict(solution=[])):
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify(steps=[dict(step, **change)])

    def test_legacy_and_explicit_standard_media(self):
        data = check.load()
        item = data["lessons"]["fractions"]
        image = dict(type="image", src="data:image/png;base64,QQ==", alt="A stamp.")
        video = dict(type="video", src="https://cdn-2.example.org/clip.mp4?s=12#t=0",
                     transcript="Six stamps remain.", caption="A sheet of stamps.")
        item["steps"][0]["media"] = [image, video]
        item["held"]["media"] = [dict(video, src="data:video/webm;base64,ABCD")]
        check.validate_library(data)
        item["experience"] = "standard"
        check.validate_library(data)
        item["languages"] = ["javascript"]
        with self.assertRaises(ValueError):
            check.validate_library(data)
        del item["languages"]
        for bad in ([], [image] * 9, [dict(image, alt="")], [dict(image, caption=None)],
                    [dict(video, transcript=None)], [dict(video, alt="extra")], [dict(image, type="audio")]):
            item["held"]["media"] = bad
            with self.subTest(media=bad), self.assertRaises(ValueError):
                check.validate_library(data)
        for src in ("javascript:void(0)", "http://example.org/", "https://x@example.org", "https://x:80",
                    "https://foo..bar/x", "https://host/foo bar", "https://host\\bad", "https://host/\n",
                    "data:image/svg+xml;base64,AAAA", "data:video/mp4;base64,AAAA", "data:image/png;base64,",
                    "data:image/jpeg;base64,AAA", "data:image/gif;base64,==AA", "data:image/webp;base64,AA==\n"):
            item["held"]["media"] = [dict(image, src=src)]
            with self.subTest(src=src), self.assertRaises(ValueError):
                check.validate_library(data)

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
