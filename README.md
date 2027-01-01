<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/leporo-white.svg">
    <img alt="Leporo" src="brand/leporo.svg" width="240">
  </picture>
</p>

<p align="center"><b>Keep what you learn.</b><br>
A local, open-source app for learning anything.</p>

<p align="center"><a href="https://migarci2.github.io/leporo/">Set up with your agent</a> · <a href="https://migarci2.github.io/leporo/app.html">Open app</a> · <a href="https://migarci2.github.io/leporo/community.html">Community</a> · <a href="https://migarci2.github.io/leporo/manifesto.html">Manifesto</a></p>

## Try it

Open [Linear regression](https://migarci2.github.io/leporo/app.html?course=linear-regression). Find the closest point on a line and use it to fit a sensor calibration. Switch to [Dimensionality reduction](https://migarci2.github.io/leporo/app.html?course=dimensionality-reduction) and the projection lesson remembers your place. The same works for fractions in the Spanish and Python courses.

In [Working with lists in Python](app.html?course=python-lists), [watch how a slice works](lesson.html?lesson=list-slices&from=app/python-lists), then [write a function to fill a printer tray](lesson.html?lesson=slice-lab&from=app/python-lists). Choose Python or JavaScript and run the cases offline.

Try several [learning experiences](docs/experiences.md) in one lesson with [Two angles, one target](lesson.html?lesson=paired-angles&from=app/projectile-motion). Watch a short video, aim a ball at a flag, answer a question and write a function. The next launch uses the angle your code returned. A separate check and two scheduled review problems test the same idea in different ways.

With Gemini, [explain an idea to the hare](lesson.html?lesson=explain-fit&from=app/linear-regression), in writing or aloud, and it asks about what you left out. Or [listen to a recipe and write it down](lesson.html?lesson=kitchen-dictation&from=app/kitchen-spanish). Without Gemini, you compare your own explanation and your device reads the recipe. On your computer, Leporo can use [your own Antigravity](docs/cli.md#use-gemini-on-your-computer) instead of a key.

## Your study week

- [Today](https://migarci2.github.io/leporo/app.html) schedules reviews, checks, corrections and lessons together. A day can be all reviews. Expand **Upcoming** for future dates. Uncheck a course to skip it for the day.
- [Courses](https://migarci2.github.io/leporo/app.html?courses) lets you study, clone, import or assemble courses. Archiving keeps your edits and progress.
- [Plan](https://migarci2.github.io/leporo/app.html?plan) sets course priorities and a daily goal, initially 24 steps. A standard lesson takes 12 steps. Each review, check, correction, coding exercise or mixed block takes one. Zero keeps due reviews, checks and corrections while skipping new lessons.
- [Graph](https://migarci2.github.io/leporo/app.html?graph) connects lessons and saved articles. Follow **Pass first** to a prerequisite. Passing a shared lesson counts in every course that uses it.

[How Leporo plans practice](docs/learning.md) explains the eleven learning strategies, review intervals and private XP.

The [walkthrough](https://migarci2.github.io/leporo/#method) illustrates a longer-term goal. Follow the hare from a sample week through a graph of 1,316 concepts across 18 subjects. Try changing Tuesday’s result and print Wednesday again. This example leaves your library untouched. Graph-based placement, automatic connections between subjects and multi-lesson exams remain future work.

## Read the web

1. [Download the Chrome extension](https://migarci2.github.io/leporo/site/leporo-chrome.zip) and unzip it into a folder you can keep. In `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
2. Open [How far is the trail?](https://migarci2.github.io/leporo/web.html), move the hare and click Leporo in the Chrome toolbar. **Send to** defaults to your local reader on port 4317. You can also choose the public web app or your own HTTPS installation.
3. Choose **Review in Leporo** and check the two concepts. **Save to graph** connects them to the projection lesson. To move a reading between installations, use **Download** and **Graph → Import reading**.

On other pages, select a passage or let the extension find the article. Review the text and keep a passage, use your own agent, or extract ideas with Gemini. [Read about extraction and privacy](docs/web.md#read-a-page-without-a-leporo-block).

Publish a blog? [Copy the example HTML](https://migarci2.github.io/leporo/web.html#publish) and edit the titles, summaries and prerequisites. One inline block works on a static page.

## Run locally

Download the [ZIP](https://github.com/migarci2/leporo/archive/refs/heads/main.zip) and open [app.html](app.html). You can also use Git and Python 3 to give the library a stable local address.

```sh
git clone https://github.com/migarci2/leporo.git
cd leporo
./leporo check
./leporo serve --open
```

The app opens on **Today** at `http://127.0.0.1:4317/` and runs until you press **Ctrl+C**. No Node installation, account, model key or subscription is needed to study. [Set up with your agent](https://migarci2.github.io/leporo/) copies the same instructions for Antigravity, Codex, Cursor, OpenCode, Claude Code or another coding agent.

- **1–4** selects an answer, **Enter** reveals choices, checks or continues, and **Escape** pauses. In the editor, **Enter** inserts a line and **Ctrl/⌘ + Enter** runs your code. The visible controls also work with touch.
- In the video player, **K** plays or pauses, **←** and **→** skip five seconds, **M** mutes and **F** toggles fullscreen where available. Choose a speed or open **Video transcript** to read along. The reader remembers your position on this device.
- [lesson.html](lesson.html) includes the fonts, illustrations, example lessons and both interpreters. MicroPython and QuickJS run small functions locally with WebAssembly. Drafts are saved per language. Linked media load only when you choose to contact their host.
- Your plan, daily step counts, attempts and editable copies stay in this browser profile at this address. The local server and the hosted version have separate storage. Keep the same port when returning. Direct file storage varies by browser. Clearing site data removes these records.
- **Start over** resets the current lesson or practice round. **Download course** saves an editable copy without personal answers. For a durable course folder, use the [CLI](docs/cli.md).

## Courses on GitHub

[Community](community.html) opens on **Discover**. A course page keeps a repository’s structure, with a path of lessons where the files would be. Open one to read its syllabus, answer its exercises and edit any of them. **Clone → To my courses** creates a local copy, where your edits stay in this browser. Use **Edit outline** to rename it, add units from the catalog or change their order. Edit any exercise, its test cases or media and compare both versions. Add a public GitHub course from **Courses → Import**, or import a `.leporo.json` file. Opening a public repository reads the catalog and selected lesson files at one commit. No repository code runs in the reader.

Community also has **Experiences**: simulators, instruments and other exercises that anyone can write and any course can use. A course pins the exact version it depends on. Their code runs in an isolated frame, and only when you choose to load it. [See what the frame allows](docs/experiences.md#what-the-frame-allows).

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

## Host the app

```sh
./leporo build ../leporo-site
```

Serve the resulting directory with any static host. Use `app.html` as the entry point to open Today, or `index.html` for the landing page. This is the same app as the local server. The export includes validated course content and answer keys. Your browser’s copies, plan and answers stay on your device. Only publish content you have permission to share. For a single course, first use `./leporo course export linear-regression ../linear` and then `./leporo -C ../linear build ../linear-site`. Run the same command from a trusted installation when working on another author’s course.

To carry a course between installations, use **Download course** and **Courses → Import**. Progress stays separate. The [public app](https://migarci2.github.io/leporo/app.html) has no account server, automatic progress sync or billing, so Community is read-only there. A public GitHub course link can point to an exact commit. Use the CLI for private repositories.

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

For extension development, load `dist/chrome` after building. Run `CHROME=/path/to/chrome npm run test:extension` with a recent Chrome for Testing (tested with 159). The test uses a disposable browser profile, local fixtures and a simulated Gemini response.

## Licences

Code is [MIT](LICENSE). Lesson content is [CC BY 4.0](examples/LICENSE.md). The Leporo name and visual identity are reserved. The Bunny artwork has its own licence. See [credits and third-party notices](NOTICE.md) and the [identity guide](IDENTITY.md).
