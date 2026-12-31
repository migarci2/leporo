<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/leporo-white.svg">
    <img alt="Leporo" src="brand/leporo.svg" width="202">
  </picture>
</p>

<p align="center"><b>Keep what you learn.</b><br>
Open lessons for any subject, on your own computer.</p>

<p align="center"><a href="https://migarci2.github.io/leporo/">Set up with your agent</a> · <a href="https://migarci2.github.io/leporo/lesson.html">Try a lesson</a></p>

## What works today

Try a complete lesson on finding a fraction of a quantity. Start with a sheet of 24 stamps, reveal three worked examples at your own pace, answer six practice questions and finish with an independent check. Explanations stay beside your answers.

This is the first working slice of Leporo. The longer-term goal is a shared library of lessons with a personal review schedule. A skill you learn in one course should count in another. Planned work includes prerequisites, spaced reviews, lesson plugins and optional Gemini tools for authors. This preview makes no model calls.

## Run locally

On the [landing page](https://migarci2.github.io/leporo/), **Set up with your agent** copies instructions to paste into Claude Code, Codex or another coding agent. You can also download the [ZIP](https://github.com/migarci2/leporo/archive/refs/heads/main.zip) and unzip it, or use Git.

```sh
git clone https://github.com/migarci2/leporo.git
cd leporo
```

Open [lesson.html](lesson.html) directly in a browser. The lesson includes its own fonts and artwork. No server, package installation, account or API key is required. [index.html](index.html) opens the landing page.

- Use **1–4** to select an answer, **Enter** to check or continue, and **Escape** to pause. All actions also have visible controls.
- Return to the same file or URL in the same browser profile to resume. The hosted and local copies have separate progress. Local file storage depends on the browser. If unavailable, progress lasts only in the open tab.
- **Start over** resets this lesson. Moving the file or clearing site data can also make saved progress unavailable.

## Contribute a lesson

Start with [the lesson source](examples/fractions.json). An improvement can be as small as a clearer explanation of one wrong answer. Keep new examples original, include a worked solution and keep the independent question unseen during practice. See the [lesson conventions](IDENTITY.md#the-standard-lesson).

Update the corresponding JSON in the `content` script in [lesson.html](lesson.html). Escape any literal less-than sign as `\u003c` in the embedded JSON. Run the content check from the repository root with Python 3.

```sh
python3 examples/check.py
```

For the optional browser smoke test, run `node tests/site.cjs` with Playwright available to Node and Google Chrome installed. The test visits local files offline, checks the clipboard fallback, replays the hare and resumes the lesson.

In a pull request, describe the skill, what changed and how you checked it. Keep learner data and private sources out of contributions.

## Licences

Code is [MIT](LICENSE). Lesson content is [CC BY 4.0](examples/LICENSE.md). The Leporo name and visual identity are reserved. See [credits and third-party notices](NOTICE.md) and the [identity guide](IDENTITY.md).
