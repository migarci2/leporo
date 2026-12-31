"""Check the local library. Pass --write to refresh the two offline pages."""

import argparse
import json
from pathlib import Path
import re

base = Path(__file__).resolve().parent


def read(name):
    return json.loads((base / f"{name}.json").read_text(encoding="utf-8"))


def strings(items):
    return isinstance(items, list) and bool(items) and all(
        isinstance(value, str) and value.strip() for value in items
    )


def validate(lesson):
    steps = lesson["steps"]
    assert strings([lesson["title"]]) and strings(steps[0]["method"])
    assert [s["type"] for s in steps] == ["text", "example", "question", "question"] * 3
    assert lesson["held"]["type"] == "question"
    questions = []
    for step in [*steps, lesson["held"]]:
        assert strings(step["body"])
        if "table" in step:
            table = step["table"]
            assert table and all(strings(row) and len(row) == len(table[0]) for row in table)
        if "method" in step:
            assert strings(step["method"])
        if step["type"] != "question":
            assert strings([step["title"]])
        if step["type"] != "text":
            assert strings(step["solution"])
        if step["type"] == "question":
            choices = step["options"]
            assert strings(choices) and len(choices) == len({x.strip() for x in choices}) == 4
            assert type(step["answer"]) is int and 0 <= step["answer"] < 4
            questions.append(step)
    assert all(q["body"] != lesson["held"]["body"] or q.get("table") != lesson["held"].get("table")
               for q in questions[:-1]), "The independent question must be new"
    return questions


def embedded(path, element_id, data, write):
    page = path.read_text(encoding="utf-8")
    start = f'<script type="application/json" id="{element_id}">'
    assert page.count(start) == 1, path
    before, payload = page.split(start)
    current, after = payload.split("</script>", 1)
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    if current != encoded:
        if not write:
            raise ValueError(f"Run python3 examples/check.py --write to refresh {path.name}")
        path.write_text(before + start + encoded + "</script>" + after, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    if not __debug__:
        parser.error("Run without -O so the content checks are enabled.")
    parser.add_argument("--write", action="store_true", help="refresh both embedded JSON blocks")
    write = parser.parse_args().write
    catalog = read("catalog")
    for group in ("courses", "units", "lessons"):
        for slug, entry in catalog[group].items():
            assert re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug), slug
            assert isinstance(entry, dict), slug
            if "stamp" in entry:
                stamp = entry["stamp"]
                assert re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", stamp), slug
                assert (base.parent / "brand" / "art" / f"{stamp}.svg").is_file(), stamp
            if group != "lessons":
                assert strings([entry["title"]]), slug
    for group, children in (("courses", "units"), ("units", "lessons")):
        for slug, entry in catalog[group].items():
            refs = entry[children]
            assert strings(refs) and len(refs) == len(set(refs)), slug
            assert set(refs) <= catalog[children].keys(), f"Broken {children} link in {slug}"

    lessons = {}
    for slug, info in catalog["lessons"].items():
        lesson = lessons[slug] = read(slug)
        try:
            questions = validate(lesson)
        except (KeyError, TypeError, IndexError, AssertionError) as error:
            raise ValueError(f"Check {slug}.json: {error}") from error
        info.update(title=lesson["title"], practice=questions[:-1])

    # The original stamp sheet and its seven numeric answers have known values.
    reader = base.parent / "lesson.html"
    page = reader.read_text(encoding="utf-8")
    assert page.count('class="taken"') == 18 and page.count('class="left"') == 6
    expected = [45 * 2 // 5, 56 * 3 // 7, 64 * 5 // 8, 72 * 7 // 9, 54 * 5 // 6, 56 * 3 // 8, 63 * 4 // 7]
    fractions = lessons["fractions"]
    for question, value in zip([*catalog["lessons"]["fractions"]["practice"], fractions["held"]], expected):
        assert int(question["options"][question["answer"]].split()[0]) == value, question["body"]
    embedded(reader, "content", lessons, write)
    embedded(base.parent / "community.html", "library", catalog, write)
    print(f"Verified {len(lessons)} lessons, {len(lessons) * 7} questions, 24 stamps and both offline pages.")


if __name__ == "__main__":
    main()
