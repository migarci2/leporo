"""Verify the offline lesson and its answer key with the Python standard library."""

import json
from pathlib import Path

base = Path(__file__).resolve().parent
lesson = json.loads((base / "fractions.json").read_text(encoding="utf-8"))
page = (base.parent / "lesson.html").read_text(encoding="utf-8")
embedded = page.split('<script type="application/json" id="content">', 1)[1].split("</script>", 1)[0]
assert json.loads(embedded) == lesson, "Update the lesson embedded in the offline page"
assert page.count('class="taken"') == 18 and page.count('class="left"') == 6
steps = lesson["steps"]
assert [item["type"] for item in steps] == ["text", "example", "question", "question"] * 3
questions = [item for item in steps if item["type"] == "question"]
assert lesson["held"] not in questions
expected = [45 * 2 // 5, 56 * 3 // 7, 64 * 5 // 8, 72 * 7 // 9, 54 * 5 // 6, 56 * 3 // 8, 63 * 4 // 7]
for question, value in zip([*questions, lesson["held"]], expected):
    choices = question["options"]
    assert len(set(choices)) == len(choices) == 4
    assert int(choices[question["answer"]].split()[0]) == value, question["body"]
    assert question["solution"]
print("Verified 12 lesson steps, 24 stamps and 7 answer keys.")
