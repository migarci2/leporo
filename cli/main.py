"""Study, edit and contribute courses with Leporo."""

import argparse
import json
import os
from pathlib import Path
import sys

from examples import check
from . import content, pulls, repository, server


class Parser(argparse.ArgumentParser):
    def error(self, message):
        raise ValueError(message)


def parse(argv):
    # Agents may put the global options before or after a subcommand.
    common = Parser(add_help=False, allow_abbrev=False)
    common.add_argument("-C", dest="checkout", type=Path, help="work from this directory")
    common.add_argument("--json", action="store_true", help="print machine-readable output")
    flags, rest = common.parse_known_args(argv)
    parser = Parser(prog="leporo", parents=[common], description=__doc__, allow_abbrev=False)
    commands = parser.add_subparsers(dest="command", required=True)
    verify = commands.add_parser("check", help="validate course data and the offline readers")
    verify.add_argument("--write", action="store_true", help="refresh both offline readers")
    for kind in ("course", "unit", "lesson"):
        group = commands.add_parser(kind, help=f"inspect {kind}s")
        actions = group.add_subparsers(dest="action", required=True)
        view = actions.add_parser("view", help=f"read a {kind}")
        view.add_argument("id", metavar="ID")
        if kind == "course":
            actions.add_parser("list", help="list available courses")
            for name, help_text in (("export", "create a course directory"), ("pack", "save a .leporo.json file")):
                save = actions.add_parser(name, help=help_text)
                save.add_argument("id", metavar="ID")
                save.add_argument("output", type=Path, metavar="DIR" if name == "export" else "FILE")
            load = actions.add_parser("import", help="unpack a .leporo.json into a new course directory")
            load.add_argument("source", type=Path, metavar="FILE")
            load.add_argument("output", type=Path, metavar="DIR")
    edit = commands.add_parser("exercise", help="apply an edit downloaded from Community")
    apply = edit.add_subparsers(dest="action", required=True).add_parser("apply", allow_abbrev=False)
    apply.add_argument("id", metavar="LESSON")
    apply.add_argument("number", type=int, help="practice exercise number, starting at 1")
    apply.add_argument("source", type=Path, metavar="FILE", help="exercise JSON, or - for stdin")
    apply.add_argument("--dry-run", action="store_true", help="validate without writing")
    diff = commands.add_parser("diff", help="compare course content with a local Git revision")
    diff.add_argument("--base", default="HEAD", metavar="REV")
    for module in (repository, pulls, server):
        module.add_parser(commands)
    return parser.parse_args(rest, namespace=flags)


def view(args, library):
    kind = args.command
    entries = library[kind + "s"]
    if args.action == "list":
        if args.json:
            return [dict(id=key, **entry) for key, entry in entries.items()]
        return "\n".join(f"{key}  {value['title']}" for key, value in entries.items()) or "No courses."
    if args.id not in entries:
        raise ValueError(f"Unknown {kind} ID. Start with leporo course list.")
    item = entries[args.id]
    if args.json:
        return dict(id=args.id, **item)
    lines = [item["title"] + " · " + args.id]
    if "summary" in item:
        lines.append(item["summary"])
    if kind != "lesson":
        group = "units" if kind == "course" else "lessons"
        for key in item[group]:
            child = library[group][key]
            lines.append(f"{key}  {child['title']}")
            if group == "units":
                lines.extend(f"  {name}  {library['lessons'][name]['title']}" for name in child["lessons"])
    else:
        if "requires" in item:
            lines.append("Requires " + ", ".join(item["requires"]))
        if item.get("experience") == "mixed":
            lines.append("Mixed lesson")
        if "languages" in item:
            lines.append("Code · " + " · ".join(item["languages"]))
        number = 0
        steps = item["steps"]
        for i, step in enumerate([*steps, item["held"], *item.get("reviews", [])]):
            lines.append("")
            if i > len(steps):
                lines.append(f"Review {i - len(steps)}")
            elif i == len(steps):
                lines.append("Independent check")
            elif step["type"] in check.EXERCISES:
                number += 1
                lines.append(f"Exercise {number}")
            if "experience" in step:
                details = [step["experience"], *(f"{k} {step[k]}" for k in ("id", "from") if k in step)]
                lines.append(" · ".join(details))
            if "title" in step:
                lines.append(step["title"])
            lines.extend(step["body"])
            if step["type"] == "trajectory":
                lines.append(f"Speed {step['speed']} m/s · angle {step['angle']}° · "
                             f"target {step['target']} ± {step['tolerance']} m")
            for media in step.get("media", []):
                lines.append("Image · " + media["alt"] if media["type"] == "image" else "Video · " + media["transcript"])
                if "caption" in media:
                    lines.append(media["caption"])
            lines.extend(" | ".join(row) for row in step.get("table", []))
            lines.extend(step.get("method", []))
            if "options" in step:
                lines.extend(f"  {i}. {choice}" for i, choice in enumerate(step["options"], 1))
                lines.append(f"Answer {step['answer'] + 1}")
            for case in step.get("cases", []):
                lines.append("  " + " → ".join(json.dumps(case[k], ensure_ascii=False) for k in ("input", "expected")))
            if "hint" in step:
                lines.append("Hint · " + step["hint"])
            lines.extend(step.get("solution", []))
    return "\n".join(lines)


def run(args, root):
    if args.command in ("clone", "publish"):
        return repository.run(args, root, content.validate)
    if args.command == "pr":
        return pulls.run(args, root, lambda: content.validate(root))
    if args.command in ("serve", "build"):
        return server.run(args, root, check.load(root))
    if args.command == "check":
        library = content.validate(root, args.write)
        counts = check.counts(library)
        readers = (root / "lesson.html").is_file()
        if args.json:
            return dict(ok=True, readers=readers, **counts)
        return check.summary(counts, readers)
    if args.command == "exercise":
        return content.apply_exercise(args, root)
    if args.command == "course" and args.action in ("import", "export", "pack"):
        return content.transfer(args, root)
    library = check.load(root)
    if args.command == "diff":
        return content.diff(args, root, library)
    return view(args, library)


def main():
    argv = sys.argv[1:]
    try:
        args = parse(argv)
        if args.checkout is not None:
            os.chdir(content.local(args.checkout))
        root = Path.cwd()
        read_only = args.command == "serve" or getattr(args, "action", None) in ("list", "view")
        if read_only and args.checkout is None and not (root / "examples").exists():
            root = check.ROOT
        value = run(args, root)
        if value is not None:
            print(json.dumps(value, ensure_ascii=False, allow_nan=False) if args.json else value)
        return 0
    except (ValueError, OSError, RecursionError) as error:
        message = str(error) if isinstance(error, ValueError) else "Cannot read or write the requested files."
        if "--json" in argv:
            print(json.dumps({"error": message}))
        else:
            print(f"leporo: {message}", file=sys.stderr)
        return 1
