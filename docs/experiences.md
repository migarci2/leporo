# Learning experiences

Each lesson selects one installed plugin. A course can mix [a standard lesson](../examples/list-slices.json) and [a coding lab](../examples/slice-lab.json) in any unit. They share the continuous reader, keyboard navigation, pause, daily counts and Reviews. Open the **Working with lists in Python** course and choose **Slicing in code** to try both languages.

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
- **Continue** records one activity step. A missed check returns in one day. A pass starts at two days and doubles the previous interval up to 30. Only the independent check sets the review date. A course copy keeps separate progress. Drafts, submitted code, activity and results stay out of course exports.

## Add an image or video

Any step in either experience, including an explanation or the independent check, can have a `media` array with 1–8 entries. The optional caption is visible to everyone. Describe the information in the image and supply a transcript that conveys what the video teaches.

```json
{
  "media": [
    {"type": "image", "src": "https://example.org/tray.png", "alt": "Tickets 1, 2 and 3 form the first batch."},
    {"type": "video", "src": "https://example.org/tray.webm", "caption": "Moving the stop", "transcript": "At stop 3, tickets at indices 0, 1 and 2 move into the tray."}
  ]
}
```

In Community, choose **Edit exercise → Images and videos** to embed a file or paste a direct HTTPS URL. In a cloned course, **Edit my copy → Edit lesson** also lets you choose an explanation or worked example from **Lesson step**. Save the copy or download the edited step. Change the independent check in the source JSON.

Use embedded PNG, JPEG, GIF, WebP, MP4 or WebM as base64 data URLs for offline study. The 2 MB course import limit includes base64 overhead. Linked media load on request and the host must allow anonymous cross-origin access. The player has native controls and never autoplays.

## Share an experience

Anyone can publish a new kind of exercise, such as a simulator or an instrument. It lives in its own public GitHub repository with the topic `leporo-experience` and two files at the root.

`experience.json` names it and carries one complete example lesson. A course author starts from that example.

```json
{
  "format": "leporo-experience/1",
  "title": "Number line",
  "summary": "Place a value on a line.",
  "stamp": "mathematics",
  "steps": [{
    "type": "activity",
    "title": "Three quarters",
    "body": ["Place the hare at `3/4` of the line."],
    "data": {"target": 0.75},
    "solution": ["Split the line into four equal parts and count three."]
  }],
  "held": {
    "type": "activity",
    "title": "Two fifths",
    "body": ["Place the hare at `2/5` of the line."],
    "data": {"target": 0.4},
    "solution": ["Split the line into five equal parts and count two."]
  }
}
```

`experience.html` draws the activity. Leporo shows the title, the instructions, the solution and the buttons around it.

```html
<input type="range" min="0" max="1" step="0.01" aria-label="Position">
<button>Check</button>
<script>
leporo.start(({ data, check, draft }) => {
  const line = document.querySelector('input');
  line.value = draft ?? 0;
  line.oninput = () => leporo.save(Number(line.value));
  document.querySelector('button').onclick = () =>
    leporo.finish(Math.abs(line.value - data.target) < 0.02, Number(line.value));
});
</script>
```

- `data` is any JSON object of up to 16 KB. `check` is true in the independent check, where the first result counts. Do not show hints there.
- `leporo.save(value)` keeps a draft and `leporo.finish(passed, value)` sends the result. A value is JSON of up to 4 KB. In practice a learner can try again after a miss.
- Write 1–24 practice `steps` and a different exercise for `held`. Steps accept [images and videos](#add-an-image-or-video).
- Keep the page in one file of up to 1 MB. Put styles, scripts, WebAssembly and images inside it.

### Use one in a course

Name the repository in the lesson and pin it in the course. Each course lists exactly the experiences that its lessons use. The value is the full ID of a commit, so new code never reaches a learner until the course changes it.

```json
{"courses": {"fractions": {"title": "Fractions", "units": ["line"], "dependencies": {"ada/number-line": "0123456789abcdef0123456789abcdef01234567"}}}}
```

```json
{"title": "Fractions on a line", "experience": "ada/number-line", "steps": [], "held": {}}
```

In Community, open an experience and choose **Use in a course** to write both for you.

### What the frame allows

The page runs in a sandboxed frame with an opaque origin. It cannot load or send anything by request, read storage or cookies, open windows or reach Leporo, your account or other lessons. It receives the exercise and the learner’s draft for it. A learner chooses **Load** the first time, and the page is then kept on the device. Courses still carry data only.

Browsers have no policy for two features. Leporo removes WebRTC from the frame, which stops ordinary code but not a determined attacker. A `<link rel="preconnect">` can open a connection, and a host name can carry data. Through either one, a hostile page could learn the learner’s IP address and what they do in that exercise. A page can also keep the processor busy until the learner leaves. Remove links to font services from your page, and pin a commit that you have read.

GitHub serves the commits of a fork under the address of its parent. Community warns when a course points at a commit that the owner never accepted, and a pull request shows every dependency it moves, in any course of the repository. Merging asks for a second click in a dialog, because a page inside a frame can change what is around it.

## Extend the reader

A built-in plugin is a source change to a trusted Leporo checkout, for an experience that needs the reader itself. The reader rejects unknown languages and executable fields. Opening a course, inspecting a proposal and restoring a draft never run a program.

1. Implement a descriptor alongside [standard](../src/experiences/standard.js) and [code](../src/experiences/code.js). Register it in [the browser registry](../src/courses.js) and add a matching validator to `EXPERIENCES` in [the CLI](../examples/check.py). Update the app types and the Community preview and editor for any new step shape.
2. Declare `id`, `name`, extra lesson `fields` and `validate(lesson)`. The shared validator checks common metadata, paragraphs and media. Use `graded(step)`, `canOpen(step)`, `validDraft(step, draft, lesson)`, `validAnswer(step, answer, lesson)` and `correct(step, answer)` to define progress. Both the reader and the planner ask the plugin for correctness.
3. Return a title from `heading(step)`. The [reader](../src/reader/reader.js) supplies `render` with the card, heading, prose, UI helpers, lesson, step, state and callbacks. Use `choose` for a draft, `submit` for a final answer and `advance` on Continue. Render earlier answers read-only. Optional `start(previousAnswer)` initializes a new draft and `keydown(event, card)` handles shortcuts. Return a cleanup function to stop active work on pause or exit. It can return another one that starts again on resume.
4. Keep practice and the independent check separate. Cover import, rejected fields, keyboard use, resumption, a miss and a due review in the tests.

### Add a programming language

Add an ID, display name, filename and trusted starter to [languages.json](../src/experiences/languages.json). The CLI, app and [build](../src/reader/bundles.ts) read this registry. Add a matching `src/experiences/runners/<id>.js` adapter. Use [the worker helper](../src/experiences/runners/worker.js) to load the interpreter once per run and return a function mapping each input to `[value, printedText]` in a fresh environment. Include its licence in the standalone reader and test the same cases across all supported languages.

[MicroPython](../src/experiences/runners/python.js) and [QuickJS](../src/experiences/runners/javascript.js) run as bundled WebAssembly in a disposable worker. Only editor text and JSON inputs go to the worker. The reader compares the outputs against the answer key. Keep host objects, network, filesystem and package installation unavailable. These runtimes support small functions, with a subset of Python and no Node or browser APIs. The reader limits source to 16,384 UTF-16 code units, terminates a run after three seconds and caps displayed logs at 4,096 code units. A deployment with a restrictive content security policy must allow the inline reader, blob workers and WebAssembly compilation.

After source changes run `npm run build`, `./leporo check`, `npm run check` and `npm test`. For a focused offline run use `node tests/experiences.cjs`. For course JSON alone follow [the contribution workflow](../CONTRIBUTING.md).
