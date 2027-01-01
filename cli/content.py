"""Use the same catalog, practice questions and data-only packs as Community."""

from itertools import zip_longest
import json
import os
from pathlib import Path
import re
import shutil
import sys
from tempfile import TemporaryDirectory

from examples import check
from .repository import _call

FORMAT = "leporo-course/1"
META = ("title", "stamp", "summary", "requires", "experience", "languages")


def local(path):
    path = path.absolute()
    if any(part.is_symlink() for part in (*reversed(path.parents), path)):
        raise ValueError("Choose a path without symbolic links.")
    return path


def validate(root, write=False):
    library = check.load(root)
    reader = local(root / "lesson.html")
    bundle = local(root / "site/library.js")
    if reader.exists() or bundle.exists():
        if not reader.is_file() or not bundle.parent.is_dir() or (bundle.exists() and not bundle.is_file()):
            raise ValueError("The offline reader needs lesson.html and a site directory.")
        try:
            check.sync(library, root, write)
        except ValueError as exc:
            raise ValueError(str(exc).replace("python3 examples/check.py --write", "leporo check --write")) from exc
    return library


def pick(item, fields):
    return {k: item[k] for k in fields if k in item}


def changed_fields(left, right):
    # In Python 1 == True, but changing a test case's result type matters.
    changed = left.keys() ^ right.keys()
    for key in left.keys() & right.keys():
        a, b = left[key], right[key]
        if a != b or (key == "cases" and json.dumps(a, sort_keys=True) != json.dumps(b, sort_keys=True)):
            changed.add(key)
    return sorted(changed)


def pack(library, key):
    if not check.slug(key) or key not in library["courses"]:
        raise ValueError("Choose an existing course ID.")
    course = library["courses"][key]
    units = {unit: library["units"][unit] for unit in course["units"]}
    lessons = {name: library["lessons"][name] for unit in units.values() for name in unit["lessons"]}
    return dict(format=FORMAT, course=key, courses={key: course}, units=units, lessons=lessons)


def pretty(value):
    text = json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    if len(text.encode("utf-8")) > 2_000_000:
        text = check.encode(value) + "\n"
        if len(text.encode("utf-8")) > 2_000_000:
            raise ValueError("Course file exceeds 2 MB.")
    return text


def export_directory(data, dest):
    with TemporaryDirectory(dir=dest.parent, prefix=".leporo-") as stage:
        root = Path(stage) / "course"
        folder = root / "examples"
        folder.mkdir(parents=True)
        index = {"courses": data["courses"], "units": data["units"], "lessons": {}}
        for key, lesson in data["lessons"].items():
            index["lessons"][key] = pick(lesson, ("summary", "stamp"))
            (folder / f"{key}.json").write_text(pretty(check.lesson_data(lesson)), encoding="utf-8")
        (folder / "catalog.json").write_text(pretty(index), encoding="utf-8")
        shutil.copyfile(local(check.ROOT / "examples/LICENSE.md"), folder / "LICENSE.md")
        check.load(root)
        if os.path.lexists(dest):
            raise ValueError("The destination already exists.")
        root.rename(dest)


def transfer(args, root):
    if args.action == "import":
        data = check.read(local(args.source))
        if not isinstance(data, dict) or data.pop("format", None) != FORMAT:
            raise ValueError("Expected a leporo-course/1 file.")
        key = data.pop("course", None)
        data = pack(check.validate_library(data), key)
    else:
        data = pack(check.load(root), args.id)
    dest = local(args.output)
    if os.path.lexists(dest):
        raise ValueError("The destination already exists. Choose a new path.")
    dest.parent.mkdir(parents=True, exist_ok=True)
    if args.action == "pack":
        text = pretty(data)
        with dest.open("x", encoding="utf-8") as out:
            out.write(text)
    else:
        export_directory(data, dest)
    if args.json:
        return {"course": data["course"], "path": str(dest), "lessons": list(data["lessons"])}
    return f"Saved {data['course']} to {dest}"


def edited_text(raw, slot, old, draft):
    # Find this one step with the JSON decoder to preserve the rest of the file byte for byte.
    source = check.parse(raw)
    steps = source.get("steps") if isinstance(source, dict) else None
    if (not isinstance(steps, list) or slot >= len(steps) or
            not isinstance(steps[slot], dict) or changed_fields(steps[slot], old)):
        raise ValueError("Check the lesson file and retry with the current exercise.")
    decoder = json.JSONDecoder()
    cursor = 0
    for key in source:
        _, cursor = decoder.raw_decode(raw, raw.index('"', cursor))
        cursor = raw.index(":", cursor) + 1
        if key == "steps":
            break
        _, cursor = decoder.raw_decode(raw, re.compile(r"\S").search(raw, cursor).start())
    for _ in range(slot + 1):
        start = raw.index("{", cursor)
        _, cursor = decoder.raw_decode(raw, start)
    margin = raw[raw.rfind("\n", 0, start) + 1:start]
    if margin.strip():
        replacement = check.encode(draft)
    else:
        end = "\r\n" if "\r\n" in raw else "\n"
        replacement = pretty(draft).rstrip().replace("\n", end + margin)
    text = raw[:start] + replacement + raw[cursor:]
    source["steps"][slot] = draft
    if check.parse(text) != source:
        raise ValueError("Could not isolate the selected exercise.")
    return text


def apply_exercise(args, root):
    library = validate(root)
    lesson = library["lessons"].get(args.id)
    if lesson is None:
        raise ValueError("Unknown lesson ID.")
    positions = [i for i, step in enumerate(lesson["steps"]) if step["type"] in check.EXERCISES]
    if not 1 <= args.number <= len(positions):
        raise ValueError(f"Choose a practice exercise from 1 to {len(positions)}.")
    slot = positions[args.number - 1]
    old = lesson["steps"][slot]
    if args.source == Path("-"):
        draft = check.parse(sys.stdin.buffer.read(2_000_001).decode("utf-8"))
    else:
        draft = check.read(local(args.source))
    if not isinstance(draft, dict) or draft.get("type") != old["type"]:
        raise ValueError(f"Provide one exercise of type {old['type']}.")
    for field in ("experience", "id", "from"):
        if field in old:
            draft.setdefault(field, old[field])
        if field in draft and (field not in old or draft[field] != old[field]):
            raise ValueError(f"Edit the lesson to change the block's {field}.")
    lesson["steps"][slot] = draft
    check.validate_library(library)
    fields = changed_fields(old, draft)
    path = local(root / "examples" / f"{args.id}.json")
    raw = path.read_bytes().decode("utf-8")
    text = edited_text(raw, slot, old, draft)
    if fields and not args.dry_run:
        originals = {path: raw}
        if (root / "lesson.html").is_file():
            for page in (root / "lesson.html", root / "site/library.js"):
                originals[page] = local(page).read_bytes().decode("utf-8")
        try:
            check.replace(path, text)
            if len(originals) > 1:
                check.sync(library, root, write=True)
        except (ValueError, OSError):
            for target, original in originals.items():
                if target.read_bytes() != original.encode("utf-8"):
                    check.replace(target, original)
            raise
    if args.json:
        return dict(lesson=args.id, exercise=args.number, dryRun=args.dry_run, fields=fields)
    action = "No changes" if not fields else ("Preview" if args.dry_run else "Updated")
    return f"{action} · {args.id} exercise {args.number}" + (" · " + ", ".join(fields) if fields else "")


def revision(root, base):
    sha = _call(root, "git", "rev-parse", "--verify", "--quiet", "--end-of-options", base + "^{commit}", allow=(1,))
    if not sha:
        raise ValueError("Choose a local Git revision with --base.")
    # Reuse the installed loader. Only extract known JSON paths from the commit.
    with TemporaryDirectory() as temp:
        folder = Path(temp) / "examples"
        folder.mkdir()

        def extract(name):
            raw = _call(root, "git", "show", "--no-ext-diff", "--no-textconv", f"{sha}:examples/{name}.json")
            (folder / f"{name}.json").write_text(raw, encoding="utf-8")

        extract("catalog")
        index = check.read(folder / "catalog.json")
        if not isinstance(index, dict) or not isinstance(index.get("lessons"), dict):
            raise ValueError("Missing lesson index in the base revision.")
        for name in index["lessons"]:
            if not check.slug(name) or name == "catalog":
                raise ValueError("Invalid lesson ID in the base revision.")
            extract(name)
        return check.load(Path(temp))


def diff(args, root, after):
    before = revision(root, args.base)
    changes = []
    for group in check.GROUPS:
        for key in sorted(before[group].keys() | after[group].keys()):
            old, new = before[group].get(key), after[group].get(key)
            item = {"kind": group[:-1], "id": key}
            if not old or not new:
                changes.append(dict(item, change="added" if new else "removed", title=(new or old)["title"]))
                continue

            def compare(left, right, **location):
                fields = changed_fields(left, right)
                if fields:
                    changes.append(dict(item, change="modified", fields=fields, before=pick(left, fields),
                                        after=pick(right, fields), **location))

            if group != "lessons":
                compare(old, new)
                continue
            compare(pick(old, META), pick(new, META))
            practice = 0
            for i, (a, b) in enumerate(zip_longest(old["steps"], new["steps"], fillvalue={}), 1):
                if (b or a)["type"] in check.EXERCISES:
                    practice += 1
                    compare(a, b, exercise=practice)
                else:
                    compare(a, b, step=i)
            compare(old["held"], new["held"], independent=True)
            reviews = zip_longest(old.get("reviews", []), new.get("reviews", []), fillvalue={})
            for i, (a, b) in enumerate(reviews, 1):
                compare(a, b, review=i)
    if args.json:
        return {"base": args.base, "changes": changes}
    lines = []
    for change in changes:
        label = f"{change['change']} {change['kind']} {change['id']}"
        for part in ("exercise", "step", "review"):
            if part in change:
                label += f" · {part} {change[part]}"
        if change.get("independent"):
            label += " · independent check"
        lines.append(label)
        for field in change.get("fields", []):
            for mark, side in (("-", "before"), ("+", "after")):
                if field in change[side]:
                    lines.append(f"  {mark} {field}  {json.dumps(change[side][field], ensure_ascii=False)}")
    return "\n".join(lines) or f"No course changes since {args.base}."
