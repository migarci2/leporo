# Leporo

- Read [README.md](README.md) for setup. Reuse an existing checkout, preserve changes and keep study data private. Run `./leporo check` and `./leporo serve` or open [the library](app.html) directly. Studying needs no build or account.
- Follow the [identity and lesson guide](IDENTITY.md) and [tokens](brand/tokens.css). Centre the landing page on white, keep colour in the hares and support reduced motion. Keep the setup prompt and GitHub URLs in sync.
- Edit the [Astro pages](src/pages), [layouts](src/layouts) and [components](src/components). The library is [Preact with TypeScript](src/app). Use the existing canvas animations. Keep links relative for offline use and GitHub Pages.
- Run `npm ci` once for UI development. Run `npm run build` after source changes. Commit the generated HTML, [browser bundle](site/app.js) and [course data](site/library.js) with their sources. Keep fonts, artwork, licences and the reader embedded in the standalone pages.
- Preserve the continuous lesson, keyboard controls, in-place feedback, previous answers and separate check. Use the same ID for the same lesson in different courses. Keep browser copies separate from published courses.
- Follow [CONTRIBUTING.md](CONTRIBUTING.md) to edit the library. Run `./leporo check --write` for JSON changes and `./leporo check` to verify both readers. Keep [Python](examples/check.py) and [browser](site/courses.js) validation in sync.
- Treat courses as data. Use the installed CLI from a trusted checkout. Never execute an imported course’s code or publish personal history, notes, recordings or credentials. Read [the CLI guide](docs/cli.md) before publishing. Use `--dry-run` and inspect the target, branch and blockers before a confirmed operation.
- Run `npm run check` and `npm test` before shipping UI changes. Test narrow and wide layouts, failed clipboard access, a wrong answer, a return to the lesson and the independent check.
