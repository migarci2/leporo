"""Validate the course sources and keep the two offline readers in sync."""

import argparse
from graphlib import CycleError, TopologicalSorter
import json
import math
from pathlib import Path
import re
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
GROUPS = ("courses", "units", "lessons")
LESSON_FIELDS = ("title", "requires", "experience", "languages", "steps", "held", "reviews")
EXERCISES = ("question", "code", "trajectory", "activity")
# A shared experience is named by its repository and pinned to a full commit ID.
REPOSITORY = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}")
REVISION = re.compile(r"[a-f0-9]{40}")
# Read installed adapters from the trusted checkout, never the imported course directory.
LANGUAGES = set(json.loads((ROOT / "src/experiences/languages.json").read_text(encoding="utf-8")))
# Use the reader's String.trim whitespace for blank text and distinct choices.
TRIM = ("\t\n\v\f\r \xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
        "\u2028\u2029\u202f\u205f\u3000\ufeff")
LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
HTTPS = re.compile(rf"""https://{LABEL}(?:\.{LABEL})*(?:[/?#][^\s\\\x00-\x1f\x7f-\x9f\ufeff<>"']*)?""")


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
        isinstance(value, str) and value.strip(TRIM) and not re.search(r"[\0\ud800-\udfff]", value)
        for value in items
    )


def _media(items):
    assert isinstance(items, list) and 1 <= len(items) <= 8
    for item in items:
        assert isinstance(item, dict) and item["type"] in ("image", "video")
        image = item["type"] == "image"
        description = "alt" if image else "transcript"
        assert not item.keys() - {"type", "src", description, "caption"}
        src = item["src"]
        assert strings([src, item[description]]) and ("caption" not in item or strings([item["caption"]]))
        if not HTTPS.fullmatch(src):
            formats = r"image/(png|jpeg|webp|gif)" if image else r"video/(mp4|webm)"
            prefix, _, data = src.partition(",")
            assert re.fullmatch(rf"data:{formats};base64", prefix), "Invalid media source"
            assert len(data) % 4 == 0 and re.fullmatch(r"[A-Za-z0-9+/]+={0,2}", data), "Invalid base64"


def _standard(step):
    kind = step["type"]
    assert kind in ("text", "example", "question")
    allowed = {"type", "body", "method", "table", "media"}
    if kind == "question":
        allowed.update(("options", "answer"))
        choices = step["options"]
        assert strings(choices) and len(choices) == len({x.strip(TRIM) for x in choices}) == 4
        assert type(step["answer"]) is int and 0 <= step["answer"] < 4
    else:
        allowed.add("title")
        assert strings([step["title"]])
    if kind != "text":
        allowed.add("solution")
        assert strings(step["solution"])
    assert not step.keys() - allowed, "Unexpected step fields"
    if "table" in step:
        table = step["table"]
        assert isinstance(table, list) and table and all(strings(row) and len(row) == len(table[0]) for row in table)
    if "method" in step:
        assert strings(step["method"])


def _integer(value, low, high):
    return type(value) in (int, float) and low <= value <= high and value == int(value)


def _case_value(value):
    def scalar(x):
        if isinstance(x, str):
            return len(x) <= 256 and not re.search(r"[\0\ud800-\udfff]", x)
        return isinstance(x, bool) or _integer(x, -1_000_000, 1_000_000)

    return len(value) <= 64 and all(map(scalar, value)) if isinstance(value, list) else scalar(value)


def _code(step):
    assert not step.keys() - {"type", "title", "body", "cases", "solution", "hint", "media"}, "Unexpected code fields"
    assert step["type"] == "code" and strings([step["title"]])
    assert strings(step["solution"]) and ("hint" not in step or strings([step["hint"]]))
    assert isinstance(step["cases"], list) and 1 <= len(step["cases"]) <= 12
    for case in step["cases"]:
        assert isinstance(case, dict) and case.keys() == {"input", "expected"}
        assert _case_value(case["input"]) and _case_value(case["expected"]), "Invalid test case"


def _clean(value):
    if isinstance(value, str):
        return not re.search(r"[\0\ud800-\udfff]", value)
    if isinstance(value, dict):
        return all(_clean(key) and _clean(item) for key, item in value.items())
    return not isinstance(value, list) or all(map(_clean, value))


def _same(a, b):
    """Equal as JSON, where 1 and true differ and the order of the keys says nothing."""
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(_same(a[key], b[key]) for key in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(map(_same, a, b))
    return a == b


def _activity(step):
    assert not step.keys() - {"type", "title", "body", "data", "solution", "media"}, "Unexpected activity fields"
    assert step["type"] == "activity" and strings([step["title"]]) and strings(step["solution"])
    assert isinstance(step["data"], dict) and _clean(step["data"]), "Expected a data object"
    data = json.dumps(step["data"], ensure_ascii=False, separators=(",", ":"))
    assert len(data.encode("utf-16-le")) <= 2 * 16384, "Keep the data of an activity under 16 KB"


LIMITS = json.loads((ROOT / "src/experiences/tutor.json").read_text(encoding="utf-8"))["limits"]


def _short(value, limit):
    return strings([value]) and len(value.encode("utf-16-le")) <= 2 * limit


def _language(value):
    return isinstance(value, str) and re.fullmatch(r"[a-z]{2,3}(-[a-zA-Z0-9]{2,8})*", value)


def _teach(step):
    _activity(step)
    data = step["data"]
    assert "points" in data and data.keys() <= {"points", "lang"} and isinstance(data["points"], list), "Expected the points of a full answer"
    assert 1 <= len(data["points"]) <= LIMITS["points"] and all(_short(point, LIMITS["point"]) for point in data["points"]), \
        f"Write 1 to {LIMITS['points']} points of up to {LIMITS['point']} characters"
    assert "lang" not in data or _language(data["lang"]), "Expected a language such as es-ES"


def _dictation(step):
    _activity(step)
    data = step["data"]
    assert data.keys() == {"text", "lang"} and _language(data["lang"]), "Expected a text and a language such as es-ES"
    assert _short(data["text"], LIMITS["speak"]) and not re.search(r"[\x00-\x1f\x7f-\x9f]", data["text"]) \
        and any(map(str.isalnum, data["text"])), f"Dictate one line of up to {LIMITS['speak']} characters"


def _trajectory(step):
    limits = {"speed": (5, 40), "angle": (5, 85), "target": (1, 160), "tolerance": (1, 10)}
    assert step.keys() <= {"type", "title", "body", "solution", "media", *limits}, "Unexpected trajectory fields"
    assert step["type"] == "trajectory" and strings([step["title"]]) and strings(step["solution"])
    for key, bounds in limits.items():
        assert _integer(step[key], *bounds), f"Invalid {key}"
    assert any(abs(step["speed"] ** 2 * math.sin(math.radians(2 * a)) / 9.81 - step["target"]) <= step["tolerance"]
               for a in range(5, 86)), "Unreachable trajectory target"


def _video(step):
    assert step.keys() == {"type", "title", "body", "media"}
    assert step["type"] == "video" and strings([step["title"]])
    assert len(step["media"]) == 1 and step["media"][0]["type"] == "video", "Expected one video"


EXPERIENCES = {"standard": _standard, "code": _code, "trajectory": _trajectory, "video": _video,
               "teach": _teach, "dictation": _dictation}


def _links(step, sources):
    if "from" in step:
        name = step["from"]
        assert slug(name) and name in sources, "Expected a result from an earlier block"
        source = sources[name]
        if step["experience"] == "trajectory" and source["experience"] == "code":
            assert _integer(source["cases"][0]["expected"], 5, 85), "Expected an angle from 5 to 85"
    if "id" in step:
        name = step["id"]
        assert step["experience"] in ("code", "trajectory") and slug(name) and name not in sources, "Invalid result ID"
        sources[name] = step


def validate(lesson):
    if not __debug__:
        raise ValueError("Run without -O so the content checks are enabled.")
    mode = lesson.get("experience", "standard")
    assert isinstance(mode, str), "Unknown lesson experience"
    shared = REPOSITORY.fullmatch(mode)
    assert shared or mode in ("standard", "code", "mixed", "teach", "dictation"), "Unknown lesson experience"
    steps = lesson["steps"]
    assert strings([lesson["title"]]) and isinstance(steps, list) and 1 <= len(steps) <= 24
    if "requires" in lesson:
        refs = lesson["requires"]
        assert isinstance(refs, list) and refs and all(map(slug, refs)) and len(refs) == len(set(refs)), \
            "Expected distinct prerequisite lesson IDs"
    if "reviews" in lesson:
        assert isinstance(lesson["reviews"], list) and 1 <= len(lesson["reviews"]) <= 8
    checks = [lesson["held"], *lesson.get("reviews", [])]
    plugins, sources = set(), {}
    for i, step in enumerate([*steps, *checks]):
        assert isinstance(step, dict) and strings(step["body"])
        if "media" in step:
            _media(step["media"])
        plugin = mode
        if mode == "mixed":
            plugin = step["experience"]
            if i < len(steps):
                _links(step, sources)
            else:
                assert "from" not in step and "id" not in step, "Checks cannot depend on practice results"
            step = {k: v for k, v in step.items() if k not in ("experience", "id", "from")}
        assert isinstance(plugin, str), "Unknown block experience"
        rules = EXPERIENCES.get(plugin) or (REPOSITORY.fullmatch(plugin) and _activity)
        assert rules, "Unknown block experience"
        rules(step)
        plugins.add(plugin)

    if "code" in plugins:
        languages = lesson["languages"]
        assert strings(languages) and set(languages) <= LANGUAGES, "Choose supported languages"
        assert len(languages) == len(set(languages)), "Duplicate language"
    else:
        assert "languages" not in lesson

    practice = [step for step in steps if step["type"] in EXERCISES]
    assert practice and all(step["type"] in EXERCISES for step in checks), "Expected graded practice and checks"
    if mode == "standard":
        assert [s["type"] for s in steps] == ["text", "example", "question", "question"] * 3
        assert strings(steps[0]["method"])
    if mode == "mixed":
        assert len(plugins) >= 2, "A mixed lesson needs two different plugins"

    def prompt(step):
        extra = {"standard": "table"}.get(mode, "data" if shared or mode in ("teach", "dictation") else None)
        return [step["body"], step.get(extra)]

    seen = [prompt(step) for step in steps]
    for step in checks:
        key = prompt(step)
        assert not any(_same(key, other) for other in seen), "Checks and reviews need fresh prompts"
        seen.append(key)
    return [*practice, *checks]


def validate_library(library):
    if not __debug__:
        raise ValueError("Run without -O so the content checks are enabled.")
    if not isinstance(library, dict) or library.keys() != set(GROUPS) or not all(
        isinstance(library[k], dict) and library[k] for k in GROUPS
    ):
        raise ValueError("Expected courses, units and lessons in the catalog.")
    fields = {"courses": {"units", "dependencies"}, "units": {"lessons"}, "lessons": set(LESSON_FIELDS)}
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
    graph = {}
    for name, lesson in library["lessons"].items():
        try:
            validate(lesson)
        except (KeyError, TypeError, IndexError, ValueError, AssertionError) as error:
            raise ValueError(f"Check {name}.json: {str(error) or 'invalid lesson structure'}") from error
        graph[name] = lesson.get("requires", [])
        if not set(graph[name]) <= library["lessons"].keys():
            raise ValueError(f"Unknown prerequisite in {name}.json")
    try:
        TopologicalSorter(graph).prepare()
    except CycleError as error:
        raise ValueError("Prerequisite loop: " + " → ".join(error.args[1])) from error
    for course, item in library["courses"].items():
        ids = {name for unit in item["units"] for name in library["units"][unit]["lessons"]}
        for name in ids:
            for previous in graph[name]:
                if previous not in ids:
                    raise ValueError(f"Include {previous} in {course} as a prerequisite of {name}.")
    for name, course in library["courses"].items():
        lessons = [library["lessons"][key] for unit in course["units"] for key in library["units"][unit]["lessons"]]
        blocks = [item for lesson in lessons for item in (lesson, *lesson["steps"], lesson["held"], *lesson.get("reviews", []))]
        used = {repo for repo in (item.get("experience", "") for item in blocks) if "/" in repo}
        pins = course.get("dependencies", {})
        if (not isinstance(pins, dict) or pins.keys() != used or ("dependencies" in course and not pins)
                or not all(isinstance(sha, str) and REVISION.fullmatch(sha) for sha in pins.values())):
            raise ValueError(f"Pin exactly the shared experiences that {name} uses, each to a full commit ID.")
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
        if not isinstance(lesson, dict) or lesson.keys() - LESSON_FIELDS:
            raise ValueError(f"Unexpected or duplicate fields in {name}.json")
        info.update(lesson)
    return validate_library(catalog)


def lesson_data(item):
    return {key: item[key] for key in LESSON_FIELDS if key in item}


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
    pins = {name: course["dependencies"] for name, course in library["courses"].items() if "dependencies" in course}
    slot = re.compile(r'(<script type="application/json" id="pins">).*?(</script>)')
    if len(slot.findall(before + after)) != 1:
        raise ValueError("Check the pins slot in lesson.html.")
    before, after = (slot.sub(lambda m: m[1] + encode(pins) + m[2], part) for part in (before, after))
    targets = {
        reader: before + start + encode(lessons) + "</script>" + after,
        output / "site" / "library.js": "const LEPORO_LIBRARY = " + encode(library) + ";\n",
    }
    for path, content in targets.items():
        if not path.is_file() or path.read_text(encoding="utf-8") != content:
            if not write:
                raise ValueError(f"Run python3 examples/check.py --write to refresh {path.name}")
            replace(path, content)


def counts(library):
    lessons = library["lessons"].values()
    return {
        **{group: len(library[group]) for group in GROUPS},
        "steps": sum(len(lesson["steps"]) for lesson in lessons),
        "exercises": sum(step["type"] in EXERCISES for lesson in lessons for step in lesson["steps"]),
        "checks": len(lessons),
        "reviews": sum(len(lesson.get("reviews", [])) for lesson in lessons),
    }


def summary(totals, readers):
    numbers = ", ".join(f"{n} {name if n != 1 else name[:-1]}" for name, n in totals.items())
    return "Verified " + numbers + (" and both offline readers." if readers else ".")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="refresh lesson.html and site/library.js")
    parser.add_argument("--output", type=Path, default=ROOT, help="directory with the compiled reader")
    args = parser.parse_args()
    library = load()
    sync(library, args.output, args.write)
    print(summary(counts(library), True))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as exc:
        sys.exit(str(exc))
