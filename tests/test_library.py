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
                    54 * 5 // 6, 56 * 3 // 8, 63 * 4 // 7, 84 * 5 // 7, 80 - 80 * 3 // 8]
        self.assertEqual([int(q["options"][q["answer"]].split()[0]) for q in questions], expected)

    def test_prerequisites_must_work_in_each_course(self):
        data = check.load()
        data["courses"]["linear-regression"]["units"].reverse()
        lessons = data["lessons"]
        check.validate_library(data)
        for refs in ([], None, "projection", [None], ["Bad ID"], ["projection"] * 2,
                     ["missing"], ["fractions"], ["least-squares"]):
            with self.subTest(refs=refs), self.assertRaises(ValueError):
                lessons["least-squares"]["requires"] = refs
                check.validate_library(data)
        lessons["least-squares"]["requires"] = ["projection"]
        lessons["projection"]["requires"] = ["least-squares"]
        with self.assertRaisesRegex(ValueError, "loop"):
            check.validate_library(data)
        del lessons["least-squares"]["requires"]
        with self.assertRaisesRegex(ValueError, "dimensionality-reduction"):
            check.validate_library(data)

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

        # Fresh data make a fresh review, whatever the order of its keys.
        verify(reviews=[dict(step, data=dict(target=0.6, parts=5))])
        for bad in ([held], [reordered], [dict(step, type="question")]):
            with self.subTest(reviews=bad), self.assertRaises(ValueError):
                verify(reviews=bad)
        # The same activity as one block of a mixed lesson needs the same pin.
        block = dict(step, experience="ada/number-line")
        question = dict(experience="standard", type="question", body=["Half of 8?"], options=["2", "3", "4", "5"],
                        answer=2, solution=["Count."])
        verify(experience="mixed", steps=[question, block], held=dict(held, experience="ada/number-line", body=["Now alone."]))
        verify(experience="mixed", steps=[question, block], held=dict(question, body=["Half of 6?"]))
        for pins, change in ((None, {}), (pin, dict(steps=[question, dict(block, id="place")])), (pin, dict(steps=[question, dict(block, data=[])])),
                             (pin, dict(steps=[question, dict(block, experience="ada")]))):
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify(pins, **{"experience": "mixed", "steps": [question, block], "held": dict(question, body=["Half of 6?"]), **change})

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

    def test_mixed_blocks_links_and_assessments(self):
        data = check.load()
        note = dict(experience="standard", type="text", title="Angles", body=["Find a pair."])
        example = dict(note, type="example", body=["Take 20°."], solution=["The other angle is 70°."])
        question = dict(experience="standard", type="question", body=["Which angle pairs with 60°?"],
                        options=["10°", "20°", "30°", "40°"], answer=2, solution=["90° − 60° = 30°."])
        code = dict(experience="code", type="code", title="Partner", body=["Return the other angle."],
                    cases=[dict(input=30, expected=60)], solution=["Return 90 minus the input."])
        flight = dict(experience="trajectory", type="trajectory", title="Launch", body=["Reach 35 m."],
                      speed=20, angle=5, target=35, tolerance=1, solution=["Try 30° at 20 m/s."])
        producer = dict(code, id="partner")
        linked = dict(flight, id="trial", **{"from": "partner"})
        held = dict(question, body=["Find the angle paired with 50°."], answer=3, solution=["90° − 50° = 40°."])
        review = dict(flight, body=["Aim for 1 m."], speed=5, angle=85, target=1, solution=["Try 12°."])
        lesson = dict(experience="mixed", title="Launch angles", steps=[question], held=flight)

        def verify(**changes):
            data["lessons"]["projection"] = {**lesson, **changes}
            check.validate_library(data)

        verify()
        verify(steps=[note] * 23 + [question], reviews=[dict(review, body=[str(i)]) for i in range(8)])
        verify(held=held, reviews=[code], languages=["javascript"])
        verify(held=code, languages=["python"])
        verify(steps=[note, example, producer, linked, {**question, "from": "trial"}],
               held=held, reviews=[review], languages=["python", "javascript"])
        verify(steps=[dict(flight, speed=40, target=160, angle=85, tolerance=10)], held=held)
        for change in (dict(steps=[]), dict(steps=[question] * 25), dict(steps=[note]), dict(held=held),
                       dict(held=note), dict(held=example), dict(held=linked), dict(held=dict(flight, id="held")),
                       dict(steps=[dict(question, id="wrong")]), dict(steps=[dict(question, type="trajectory")]),
                       dict(steps=[{**question, "from": "missing"}]), dict(steps=[dict(question, experience="other")]),
                       dict(steps=[{k: v for k, v in question.items() if k != "experience"}]),
                       dict(held=dict(flight, body=question["body"])), dict(held=dict(flight, experience=None)),
                       dict(reviews=[]), dict(reviews=None), dict(reviews=[dict(review, body=[str(i)]) for i in range(9)]),
                       dict(reviews=[note]), dict(steps=[note, question], reviews=[dict(review, body=note["body"])]),
                       dict(reviews=[flight]), dict(reviews=[review] * 2), dict(reviews=[question]),
                       dict(reviews=[dict(review, id="future")]), dict(reviews=[{**review, "from": "trial"}]),
                       dict(reviews=[code]), dict(held=code), dict(steps=[code]), dict(languages=["python"])):
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify(**change)
        for steps in ([producer, linked, linked], [linked, producer], [dict(producer, id="Not a slug")],
                      [{**producer, "from": "partner"}], [dict(producer, id=None)], [producer, dict(linked, id="partner")]):
            with self.subTest(steps=steps), self.assertRaises(ValueError):
                verify(steps=steps, held=held, languages=["python"])
        for expected in (True, "60", [60], 4, 86):
            invalid = dict(producer, cases=[dict(input=30, expected=expected), dict(input=30, expected=60)])
            with self.subTest(expected=expected), self.assertRaises(ValueError):
                verify(steps=[invalid, linked], held=held, languages=["python"])
        for change in (dict(speed=4), dict(speed=41), dict(speed=20.5), dict(angle=4), dict(angle=86),
                       dict(target=0), dict(target=161), dict(target=160), dict(tolerance=True),
                       dict(tolerance=0), dict(tolerance=11), dict(speed=40, target=31), dict(solution=[]),
                       dict(title=""), dict(hint="extra"), dict(source="private")):
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify(held=dict(flight, **change))

    def test_video_blocks(self):
        data = check.load()
        question = dict(data["lessons"]["fractions"]["steps"][2], experience="standard")
        held = dict(data["lessons"]["fractions"]["held"], experience="standard")
        clip = dict(type="video", src="https://example.org/stamps.mp4", transcript="Six stamps remain.")
        video = dict(experience="video", type="video", title="Split the stamps", body=["Watch."], media=[clip])
        lesson = dict(title="Stamps", experience="mixed", steps=[video, question], held=held)
        data["lessons"]["projection"] = lesson
        check.validate_library(data)
        first = dict(data["lessons"]["slice-lab"]["steps"][0], experience="code", id="tray")
        data["lessons"]["projection"] = dict(lesson, steps=[first, {**video, "from": "tray"}], languages=["python"])
        check.validate_library(data)
        for change in (dict(media=[]), dict(media=[clip, clip]), dict(media=[dict(clip, transcript=" ")]),
                       dict(media=[dict(type="image", src=clip["src"], alt="Stamps")]), dict(title=None),
                       dict(id="clip"), dict(solution=["extra"]), dict(type="text"), dict(experience="standard")):
            with self.subTest(change=change), self.assertRaises(ValueError):
                data["lessons"]["projection"] = dict(lesson, steps=[dict(video, **change), question])
                check.validate_library(data)
        check_video = dict(video, body=["Watch a second flight."])
        for change in (dict(steps=[video]), dict(held=check_video), dict(reviews=[check_video]), dict(experience="video")):
            with self.subTest(change=change), self.assertRaises(ValueError):
                data["lessons"]["projection"] = dict(lesson, **change)
                check.validate_library(data)

    def test_standard_and_code_reviews(self):
        for key in ("fractions", "slice-lab"):
            data = check.load()
            original = data["lessons"][key]
            practice = next(step for step in original["steps"] if step["type"] in check.EXERCISES)
            reviews = [dict(original["held"], body=[str(i)]) for i in range(8)]
            original["reviews"] = reviews
            check.validate_library(data)
            other = data["lessons"]["slice-lab" if key == "fractions" else "fractions"]["held"]
            for bad in ([], None, reviews + [dict(reviews[0], body=["9"])], [original["held"]], [practice],
                        [reviews[0]] * 2, [dict(reviews[0], body=[" "])], [dict(reviews[0], media=[])],
                        [other], [data["lessons"]["fractions"]["steps"][0]], [dict(reviews[0], history="private")],
                        [dict(reviews[0], id="result")], [{**reviews[0], "from": "other"}],
                        [dict(reviews[0], experience=original.get("experience", "standard"))]):
                with self.subTest(key=key, bad=bad), self.assertRaises(ValueError):
                    data["lessons"][key] = dict(original, reviews=bad)
                    check.validate_library(data)
            for name in ("id", "from", "experience"):
                altered = deepcopy(original)
                altered["steps"][0][name] = "code"
                with self.subTest(key=key, field=name), self.assertRaises(ValueError):
                    data["lessons"][key] = altered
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
