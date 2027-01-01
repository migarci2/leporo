<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/leporo-white.svg">
    <img alt="Leporo" src="brand/leporo.svg" width="202">
  </picture>
</p>

<p align="center"><b>Keep what you learn.</b><br>
A local, open-source app for learning anything.</p>

<p align="center"><a href="https://migarci2.github.io/leporo/">Set up with your agent</a> · <a href="https://migarci2.github.io/leporo/app.html">Open app</a> · <a href="https://migarci2.github.io/leporo/community.html">Community</a> · <a href="https://migarci2.github.io/leporo/manifesto.html">Manifesto</a></p>

## Try it

Open [Linear regression](https://migarci2.github.io/leporo/app.html?course=linear-regression). Find the closest point on a line and use it to fit a sensor calibration. Switch to [Dimensionality reduction](https://migarci2.github.io/leporo/app.html?course=dimensionality-reduction) and the projection lesson remembers your place. The same works for fractions in the Spanish and Python courses.

The library suggests a next step from your progress and the course order. Each lesson contains three worked examples, six practice questions and an independent check. A missed check puts the solution first and prompts a retry in a day. A correct answer doubles the interval, starting at two days and stopping at thirty. A due review comes before new material. You can always open a different lesson.

The [walkthrough](https://migarci2.github.io/leporo/#method) illustrates a longer-term goal. Follow the hare from a sample week through a graph of 1,316 concepts across 18 subjects. Try changing Tuesday’s result and print Wednesday again. This example leaves your library untouched. Graph-based placement, automatic connections between subjects, multi-lesson exams and Gemini integration remain future work.

## Run locally

Download the [ZIP](https://github.com/migarci2/leporo/archive/refs/heads/main.zip) and open [app.html](app.html). You can also use Git and Python 3 to give the library a stable local address.

```sh
git clone https://github.com/migarci2/leporo.git
cd leporo
./leporo check
./leporo serve --open
```

The reader runs at `http://127.0.0.1:4317/` until you press **Ctrl+C**. No Node installation, account, model key or subscription is needed to study. [Set up with your agent](https://migarci2.github.io/leporo/) copies the same instructions for Antigravity, Codex, Cursor, OpenCode, Claude Code or another coding agent.

- **1–4** selects an answer, **Enter** checks or continues, and **Escape** pauses. The visible controls also work with touch. [lesson.html](lesson.html) includes the font files, illustrations and all example lessons.
- Progress and editable browser copies stay in this browser profile at this address. Local files, the local server and the hosted version have separate storage. File storage varies by browser. Keep the same port when returning. Clearing site data removes your copies and attempts.
- **Start over** resets one lesson. **Download course** saves an editable copy without personal answers. For a durable course folder, use the [CLI](docs/cli.md).

## Courses on GitHub

[Community](community.html) opens on **Discover**. A course page follows GitHub’s layout, with lessons where the files would be. Open one to read its syllabus, answer its exercises and edit any of them. **Clone → To my library** creates a local copy, where your edits stay in this browser. Add a public GitHub course from **My library → Add course**, or import a `.leporo.json` file. Opening a public repository reads the catalog and selected lesson files at one commit. No repository code runs in the reader.

For a real Git checkout, the CLI uses your existing SSH setup and accepts HTTPS too.

```sh
./leporo clone linear-regression ../algebra
./leporo -C ../algebra course view linear-regression --json
./leporo -C ../algebra serve
```

When contributing, use the [exercise workflow](CONTRIBUTING.md), [CLI reference](docs/cli.md) and [pull request guide](docs/pull-requests.md). Git publishes branches. GitHub handles permissions, discussion, reviews and merges. On a course page, **Pull requests** lets you compare the exercises in a public proposal and test both versions without recording attempts. The CLI uses GitHub CLI for authenticated PR operations.

### Accounts

[Leporo Cloud](docs/cloud.md) is the same site with a small server that signs people in with GitHub. Star or fork a course, propose a change from the exercise itself, review, merge, discuss and publish new courses without leaving the page. GitHub stays the only place where any of it is stored. To use your own `gh` account from this computer, run

```sh
npm ci && npm run build
npm run cloud -- --gh
```

To try it with made-up people and no GitHub account, run `npm run cloud:demo` and follow the command it prints.

## Host the reader

```sh
./leporo build ../leporo-site
```

Serve the resulting directory with any static host. Open `app.html` to go straight to the library. The export includes all validated course content and answer keys. Only publish content you have permission to share. For a single course, first use `./leporo course export linear-regression ../linear` and then `./leporo -C ../linear build ../linear-site`. Run the same command from a trusted installation when working on another author’s course.

The [public app](https://migarci2.github.io/leporo/app.html) is the same reader. It has no account server, automatic progress sync or billing, so Community is read-only there. A public GitHub course link can point to an exact commit. Use the CLI for private repositories.

## Develop the app

Astro builds the pages and shared components. Preact and TypeScript handle the interactive library and GitHub views. The standalone reader and identity sheet embed their resources. The generated HTML stays in the repository so the ZIP and GitHub Pages work immediately.

Use Node matching [package.json](package.json), Python 3 and Git. The browser tests use the Playwright package and an installed Google Chrome.

```sh
npm ci
npm run dev
npm run build
npm run check
npm test
```

Use the development URL printed by Astro. The build refreshes the distributable files at the root and creates a static copy in `dist/`. The check verifies types and compares a fresh build against the checked-in outputs. Run `python3 -m unittest discover -s tests` for the CLI and content tests alone.

## Licences

Code is [MIT](LICENSE). Lesson content is [CC BY 4.0](examples/LICENSE.md). The Leporo name and visual identity are reserved. The Bunny artwork has its own licence. See [credits and third-party notices](NOTICE.md) and the [identity guide](IDENTITY.md).
