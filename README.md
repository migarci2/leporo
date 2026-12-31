<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/leporo-white.svg">
    <img alt="Leporo" src="brand/leporo.svg" width="202">
  </picture>
</p>

<p align="center"><b>Keep what you learn.</b><br>
Open lessons for any subject, on your own computer.</p>

<p align="center"><a href="https://migarci2.github.io/leporo/">Set up with your agent</a> · <a href="https://migarci2.github.io/leporo/#method">How it works</a> · <a href="https://migarci2.github.io/leporo/community.html">Community</a></p>

## What works today

Start with [a sheet of 24 stamps](https://migarci2.github.io/leporo/lesson.html). Work through three examples at your own pace, try six practice questions and finish with a separate check. Explanations stay beside your answers.

In [Community](https://migarci2.github.io/leporo/community.html), **Cooking in Spanish** and **Working with lists in Python** share the same first unit. Start fractions in one course and pick up where you left off in the other. Share a course, a unit or a lesson by link. You can also edit an exercise and try it before proposing a change on GitHub.

The [interactive walkthrough](https://migarci2.github.io/leporo/#method) shows how the same idea can come back in a different context after a few days. The dates are illustrative. Automatic scheduling, prerequisites, lesson plugins and Gemini integration are future work. This preview makes no model calls.

## Run locally

On the [landing page](https://migarci2.github.io/leporo/), **Set up with your agent** copies instructions for Antigravity, Codex, Cursor, OpenCode, Claude Code or another coding agent. Each logo copies the same prompt. You can also download the [ZIP](https://github.com/migarci2/leporo/archive/refs/heads/main.zip) and unzip it, or use Git.

```sh
git clone https://github.com/migarci2/leporo.git
cd leporo
```

Open [community.html](community.html) directly in a browser to choose a course. [lesson.html](lesson.html) contains all lessons, fonts and artwork and opens on fractions by default. [index.html](index.html) opens the landing page. No server, package installation, account or API key is required.

- Use **1–4** to select an answer, **Enter** to check or continue, and **Escape** to pause. All actions also have visible controls.
- Return to the same file or URL in the same browser profile to resume. The hosted and local copies have separate progress. Local file storage depends on the browser. If unavailable, progress lasts only in the open tab.
- **Start over** resets this lesson. Moving the file or clearing site data can also make saved progress unavailable.

## Contribute

Start with [one exercise](https://migarci2.github.io/leporo/community.html#contribute) or assemble a course from existing units. Follow the [contribution guide](CONTRIBUTING.md) to prepare a pull request.

Check the library from the repository root with Python 3.

```sh
python3 examples/check.py
```

With Playwright available to Node and Google Chrome installed, run `node tests/site.cjs` and `node tests/community.cjs`. These optional offline checks cover setup, the walkthrough, shared progress, exercise previews and exports.

## Licences

Code is [MIT](LICENSE). Lesson content is [CC BY 4.0](examples/LICENSE.md). The Leporo name and visual identity are reserved. See [credits and third-party notices](NOTICE.md) and the [identity guide](IDENTITY.md).
