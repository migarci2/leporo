# Learning experiences

Use one installed plugin for a whole lesson or combine several in a continuous sequence. Try [Two angles, one target](../lesson.html?lesson=paired-angles&from=app/projectile-motion) to see a video, a short explanation, a launch, a question and a coding exercise. The next launch uses the result of your program. All six steps share one progress bar, one independent check and one review schedule.

## Author a lesson

Give the lesson a `title`, a list of practice `steps` and an independent `held` step. Write the prompt as an array of paragraphs in `body`. Backticks mark inline code and double asterisks mark emphasis. Keep the same ID when reusing the lesson. Register its optional summary and stamp in [the catalog](../examples/catalog.json).

**Standard** is the default when `experience` is absent or `"standard"`. Follow the [standard lesson guide](../IDENTITY.md#the-standard-lesson). Each of the three sections consists of `text`, `example`, `question`, `question`. The first explanation includes a `method`. Questions have four choices, a zero-based `answer` and a worked `solution`. Write a new question for `held`.

**Code** uses `"experience": "code"` and an ordered `languages` list. The first language is selected on first use. Supply 1–24 practice steps and one new challenge for `held`. The smallest complete lab looks like this.

```json
{
  "title": "Count pairs",
  "experience": "code",
  "languages": ["python", "javascript"],
  "steps": [{
    "type": "code",
    "title": "Socks in a drawer",
    "body": ["Each pair contains two socks. Return the number of socks in `value` pairs."],
    "cases": [{"input": 3, "expected": 6}, {"input": 0, "expected": 0}],
    "hint": "Add the number of pairs to itself.",
    "solution": ["Use `return value * 2` inside the function. Three pairs give six socks."]
  }],
  "held": {
    "type": "code",
    "title": "Wheels on bicycles",
    "body": ["A bike rack holds `value` bicycles. Return the number of wheels."],
    "cases": [{"input": 4, "expected": 8}, {"input": 7, "expected": 14}],
    "solution": ["Each bike has two wheels. Return `value * 2`."]
  }
}
```

- The learner implements a synchronous `solve(value)`. Instructions and solutions are inert text. Each language supplies its own starter function.
- Each step has 1–12 cases. The first is a visible example. Include boundary cases. Inputs and expected values can be booleans, integers from −1,000,000 to 1,000,000, strings of up to 256 Unicode characters or flat lists of up to 64 such values. Order and types matter.
- A practice run shows each actual result, the expected result for failures and any printed output. Learners can retry, consult an optional hint or reveal the solution after an unsuccessful run. Revealing it records a miss.
- The independent check starts with fresh code in the last language used. Its first completed run counts. Syntax errors, exceptions, stopping and timeouts allow a retry. **I don’t know** records a miss. Solutions and answer keys are available in the offline file, so use this for self-assessment.
- **Continue** records one activity step. Drafts, submitted code, video positions, activity and results stay out of course exports.

## Prerequisites and reviews

For any lesson type, add an optional `requires` array of distinct lesson IDs, as in `"requires": ["fractions", "list-slices"]`. Include each prerequisite in every course containing the lesson. Omit the field for a starting skill. The validators reject missing links and cycles. Use the prerequisite in the new problems, as [Splitting lists](../examples/splitting-lists.json) does with fractions and slice boundaries.

Choose a fresh graded problem for `held`. An optional `reviews` array holds 1–8 further problems. Use questions for standard lessons, coding challenges for code labs and graded blocks for mixed lessons. Give each a distinct prompt. Omit `id` and `from` on all assessments so they work on their own.

Practice mistakes need a successful correction before the check. The first check uses `held`. Passing rotates to the next problem on the next due date, wrapping back to `held`. A miss repeats the same problem the next day. With no alternatives, the same check recurs. See [the study plan](learning.md) for intervals, prerequisites and optional drills.

## Combine experiences

Set `"experience": "mixed"` on the lesson. Give each entry in `steps`, `held` and optional `reviews` its own `experience` and `type`. Use 1–24 practice steps with at least one graded exercise. Use at least two plugins across the lesson and its assessments. Include `languages` whenever a block uses code, even if it is only a review. Omit it otherwise.

| Plugin | Block types | What counts as an answer |
| --- | --- | --- |
| `standard` | `text`, `example`, `question` | The choice submitted for a question |
| `video` | `video` | Ungraded. Supply a title, body and exactly one video in `media` |
| `code` | `code` | A completed run against the cases |
| `trajectory` | `trajectory` | A launch within the target tolerance scores a hit |

Use the [complete lesson](../examples/paired-angles.json) as a template. These two practice steps illustrate the link between plugins.

```json
[
  {
    "experience": "code", "type": "code", "id": "partner",
    "title": "Find the other angle",
    "body": ["Return the angle that adds to the input to make 90 degrees."],
    "cases": [{"input": 30, "expected": 60}, {"input": 45, "expected": 45}],
    "solution": ["Subtract the input from 90."]
  },
  {
    "experience": "trajectory", "type": "trajectory", "from": "partner",
    "title": "Try the angle",
    "body": ["Land within one metre of the flag."],
    "speed": 20, "angle": 25, "target": 35, "tolerance": 1,
    "solution": ["At 60 degrees the ball travels 35.31 metres."]
  }
]
```

Give a code or trajectory block a unique `id` to share a result. A later practice block can reference it with `from`. The reader displays the result and passes it to the plugin as data. Code shares the first case's actual output after all cases pass. A trajectory shares the angle launched. Reloading uses the recorded answer without running the code again. If no result is available, the reader says so and the simulator starts at its configured angle.

The simulator accepts a previous launch angle or a code result in whole degrees from 5 to 85. Set integer `speed` (5–40 m/s), `angle` (5–85°), `target` (1–160 m) and `tolerance` (1–10 m). At least one integer angle must reach the target. For launch and landing at the same height without air resistance, range is `speed² × sin(2 × angle) / 9.81` metres. The slider and arrow keys adjust the angle. Press **Enter** to launch. A missed practice shot can be retried. The first shot counts in a check or review.

## Add an image or video

Attach a `media` array with 1–8 entries to a reading, example, question, coding exercise or launch, including a check or review. A dedicated video step takes one video. The optional caption is visible to everyone. Describe the information in the image and supply a transcript that conveys what the video teaches.

```json
{
  "media": [
    {"type": "image", "src": "https://example.org/tray.png", "alt": "Tickets 1, 2 and 3 form the first batch."},
    {"type": "video", "src": "https://example.org/tray.webm", "caption": "Moving the stop", "transcript": "At stop 3, tickets at indices 0, 1 and 2 move into the tray."}
  ]
}
```

In Community, choose **Edit exercise → Images and videos** to embed a file or paste a direct HTTPS URL. In a cloned course, **Edit my copy → Edit lesson** also lets you choose an explanation, worked example or video from **Lesson step**. Save the copy or download the edited step. Change the independent check and reviews in the source JSON.

Use embedded PNG, JPEG, GIF, WebP, MP4 or WebM as base64 data URLs for offline study. The 2 MB course import limit includes base64 overhead. Linked media load on request in the reader and the host must allow anonymous cross-origin access. Community and proposal previews play embedded videos and show a description for external links.

The [Leporo player](../src/experiences/video.js) starts paused. Click the picture to play or pause, drag the timeline to seek, choose a speed from 0.5× to 2× or open **Video transcript**. With focus in the player, **K** toggles playback, **M** toggles sound and **F** toggles fullscreen on supported devices. Left and right arrows skip five seconds or adjust the focused volume or speed control. Leaving a step pauses playback. The reader saves positions locally while studying. Reading the transcript and pressing **Continue** works even if the video is unavailable.

## Extend the reader

Plugin installation is a source change to a trusted Leporo checkout. Courses carry data only. The reader rejects unknown experiences, languages and executable fields. Opening a course, inspecting a proposal and restoring a draft never run a program.

1. Follow [video](../src/experiences/video.js) for an ungraded block or [trajectory](../src/experiences/trajectory.js) for a graded one. Register the plugin in [the browser registry](../src/courses.js) and add a matching validator to `EXPERIENCES` in [the CLI](../examples/check.py). Include graded types in `EXERCISES`. Update the app types, Community preview and editor, CLI view and any specific link rules. Include styles in the standalone reader.
2. Declare `id`, `name` and `validStep(step)`. The shared validator checks common metadata, paragraphs, links and media. Only plugins that also own a whole lesson need extra lesson `fields` and `validate(lesson)`. Use `graded(step)` and `canOpen(step)` for every block. Provide `validDraft(step, draft, lesson)` when saving drafts, plus `validAnswer(step, answer, lesson)` and `correct(step, answer)` for graded work. Both the reader and planner ask the plugin for correctness.
3. Return a title from `heading(step)`. The [reader](../src/reader/reader.js) supplies `render` with the card, heading, prose, UI helpers, lesson, step, state and callbacks. Use `choose` for a draft, `submit` for a final answer and `advance` on Continue. Render earlier answers read-only. Optional `start` initializes a new draft and `keydown(event, card)` handles shortcuts. Use `output(step, answer)` to share a result, `accepts(sourceStep)` to constrain a link and `input` in the renderer to consume it. Return a cleanup function to stop active work on pause or exit.
4. Keep practice and the independent check separate. Cover import, rejected fields, keyboard use, resumption, a miss and a due review in the tests.

### Add a programming language

Add an ID, display name, filename and trusted starter to [languages.json](../src/experiences/languages.json). The CLI, app and [build](../src/reader/bundles.ts) read this registry. Add a matching `src/experiences/runners/<id>.js` adapter. Use [the worker helper](../src/experiences/runners/worker.js) to load the interpreter once per run and return a function mapping each input to `[value, printedText]` in a fresh environment. Include its licence in the standalone reader and test the same cases across all supported languages.

[MicroPython](../src/experiences/runners/python.js) and [QuickJS](../src/experiences/runners/javascript.js) run as bundled WebAssembly in a disposable worker. Only editor text and JSON inputs go to the worker. The reader compares the outputs against the answer key. Keep host objects, network, filesystem and package installation unavailable. These runtimes support small functions, with a subset of Python and no Node or browser APIs. The reader limits source to 16,384 UTF-16 code units, terminates a run after three seconds and caps displayed logs at 4,096 code units. A deployment with a restrictive content security policy must allow the inline reader, blob workers and WebAssembly compilation.

After source changes run `npm run build`, `./leporo check`, `npm run check` and `npm test`. For focused offline runs use `node tests/experiences.cjs` and `node tests/mixed.cjs`. For course JSON alone follow [the contribution workflow](../CONTRIBUTING.md).
