"""Validate the course sources and keep the two offline readers in sync."""

import argparse
import json
from pathlib import Path
import re
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
GROUPS = ("courses", "units", "lessons")


def slug(value):
    return isinstance(value, str) and len(value) <= 120 and bool(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", value))


def parse(text):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result or key == "__proto__":
                raise ValueError("Invalid or duplicate JSON key")
            result[key] = value
        return result

    def nonfinite(_):
        raise ValueError("Non-finite numbers are not allowed in course data")

    if len(text.encode("utf-8")) > 2_000_000:
        raise ValueError("Course file exceeds 2 MB")
    return json.loads(text, object_pairs_hook=unique, parse_constant=nonfinite)


def read(path):
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 2_000_000:
        raise ValueError(f"Expected a local JSON file up to 2 MB at {path.name}")
    try:
        return parse(path.read_text(encoding="utf-8"))
    except (ValueError, RecursionError) as error:
        raise ValueError(f"Invalid JSON in {path.name}") from error


def strings(items):
    return isinstance(items, list) and bool(items) and all(
        isinstance(value, str) and value.strip() and "\0" not in value and not re.search(r"[\ud800-\udfff]", value)
        for value in items
    )


def validate(lesson):
    if not __debug__:
        raise ValueError("Run without -O so the content checks are enabled.")
    steps = lesson["steps"]
    assert strings([lesson["title"]]) and strings(steps[0]["method"])
    assert [s["type"] for s in steps] == ["text", "example", "question", "question"] * 3
    assert lesson["held"]["type"] == "question"
    questions = []
    for step in [*steps, lesson["held"]]:
        common = {"type", "body", "method", "table"}
        if step["type"] == "question":
            allowed = common | {"options", "answer", "solution"}
        else:
            allowed = common | {"title"} | ({"solution"} if step["type"] == "example" else set())
        assert not step.keys() - allowed, "Unexpected step fields"
        assert strings(step["body"])
        if "table" in step:
            table = step["table"]
            assert isinstance(table, list) and table and all(strings(row) and len(row) == len(table[0]) for row in table)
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


def validate_library(library):
    if not __debug__:
        raise ValueError("Run without -O so the content checks are enabled.")
    if not isinstance(library, dict) or library.keys() != set(GROUPS) or not all(
        isinstance(library[k], dict) and library[k] for k in GROUPS
    ):
        raise ValueError("Expected courses, units and lessons in the catalog.")
    fields = {"courses": {"units"}, "units": {"lessons"}, "lessons": {"steps", "held"}}
    for group in GROUPS:
        for name, entry in library[group].items():
            if not slug(name) or not isinstance(entry, dict):
                raise ValueError(f"Invalid ID or entry in {group}")
            if entry.keys() - {"stamp", "title", "summary"} - fields[group]:
                raise ValueError(f"Unexpected fields in {name}")
            if group == "lessons" and name == "catalog":
                raise ValueError("The lesson ID catalog is reserved for the library index.")
            if not strings([entry.get("title")]) or ("summary" in entry and not strings([entry["summary"]])):
                raise ValueError(f"Check the title and summary of {name}")
            if "stamp" in entry:
                stamp = entry["stamp"]
                if stamp not in ("code", "mathematics", "languages", "hares"):
                    raise ValueError(f"Unknown subject stamp for {name}")
    for group, children in (("courses", "units"), ("units", "lessons")):
        for name, entry in library[group].items():
            refs = entry.get(children)
            if not strings(refs) or len(refs) != len(set(refs)) or not set(refs) <= library[children].keys():
                raise ValueError(f"Broken or duplicate {children} link in {name}")
    for name, lesson in library["lessons"].items():
        try:
            validate(lesson)
        except (KeyError, TypeError, IndexError, ValueError, AssertionError) as error:
            raise ValueError(f"Check {name}.json: {error or 'invalid lesson structure'}") from error
    return library


def load(root=ROOT):
    folder = root / "examples"
    if folder.is_symlink():
        raise ValueError("Use a regular examples directory.")
    catalog = read(folder / "catalog.json")
    if not isinstance(catalog, dict) or not isinstance(catalog.get("lessons"), dict):
        raise ValueError("Missing lesson index in catalog.json")
    for name, info in catalog["lessons"].items():
        if not slug(name) or name == "catalog" or not isinstance(info, dict) or info.keys() - {"stamp", "summary"}:
            raise ValueError("Invalid lesson entry in catalog.json")
        lesson = read(folder / f"{name}.json")
        if not isinstance(lesson, dict) or lesson.keys() != {"title", "steps", "held"}:
            raise ValueError(f"Unexpected or duplicate fields in {name}.json")
        info.update(lesson)
    return validate_library(catalog)


def lesson_data(item):
    return {key: item[key] for key in ("title", "steps", "held")}


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False).replace("<", r"\u003c")


def replace(path, text):
    if path.is_symlink() or path.parent.is_symlink():
        raise ValueError(f"Refusing to overwrite a symbolic link at {path.name}")
    with tempfile.NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", delete=False) as out:
        out.write(text)
    temp = Path(out.name)
    try:
        temp.chmod(path.stat().st_mode & 0o777 if path.exists() else 0o644)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def sync(library, output=ROOT, write=False):
    reader = output / "lesson.html"
    page = reader.read_text(encoding="utf-8")
    start = '<script type="application/json" id="content">'
    if page.count(start) != 1 or page.count('class="taken"') != 18 or page.count('class="left"') != 6:
        raise ValueError("Check the content slot and the 24 stamps in lesson.html.")
    before, payload = page.split(start)
    _, after = payload.split("</script>", 1)
    lessons = {name: lesson_data(item) for name, item in library["lessons"].items()}
    targets = {
        reader: before + start + encode(lessons) + "</script>" + after,
        output / "site" / "library.js": "const LEPORO_LIBRARY = " + encode(library) + ";\n",
    }
    for path, content in targets.items():
        if not path.is_file() or path.read_text(encoding="utf-8") != content:
            if not write:
                raise ValueError(f"Run python3 examples/check.py --write to refresh {path.name}")
            replace(path, content)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="refresh lesson.html and site/library.js")
    parser.add_argument("--output", type=Path, default=ROOT, help="directory with the compiled reader")
    args = parser.parse_args()
    library = load()
    sync(library, args.output, args.write)
    count = len(library["lessons"])
    print(f"Verified {count} lessons, {count * 7} questions, 24 stamps and both offline readers.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as exc:
        sys.exit(str(exc))
