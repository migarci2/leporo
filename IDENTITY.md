# Leporo

**Keep what you learn.** In Spanish, *Quédate con lo que aprendes.*

[Leporo means hare in Esperanto](https://esperantopedia.org/dictionary/leporo/). Say *le-PO-ro*. Use **Leporo** in prose and the lowercase lettering in the logo.

Open the [identity sheet](identity.html) or the [standard lesson](lesson.html) offline. The learner should be able to read a whole lesson without interruption.

## Visual identity

Keep the hare, lettering and actions on a single centre line. Use dark ink on white for text and controls. Use a flat ink silhouette with a coral inner ear (`#EC6352`). The same coral travels from tail to nose. The [Bunny artwork](NOTICE.md) has its own licence. With reduced motion, show the seated hare in a fixed colour and let the reader choose whether to replay the run.

| Asset | Use |
| --- | --- |
| [Hare](brand/hare.svg) | Always reuse this seated hare, including its coral ear, eye and paw gap, in the logo, icons and [small stamps](brand/hare-16.svg). Scale the 16 × 16 grid by whole numbers where possible. |
| [Wordmark](brand/wordmark.svg) | Hand-drawn 84 × 24 lettering. On the cover, place it below the hare. |
| [Horizontal logo](brand/leporo.svg) · [White](brand/leporo-white.svg) | Use the 120 × 37 logo in headers, at its own size or a whole multiple. The hare sits on the letters’ baseline at twice its native size. |
| [Favicon](brand/favicon.svg) · [16 px](brand/favicon-16.png) · [32 px](brand/favicon-32.png) | The SVG reverses on dark browser chrome. Keep the white backing on the toolbar PNGs so the hare stays visible on any theme. |
| [App icon](brand/app-icon.svg) · [192 px](brand/app-icon-192.png) · [512 px](brand/app-icon-512.png) | Let the platform mask the corners. |
| [Animated hare](site/hare.js) | Reuse the same poses for running, jumping, resting and looking up at the map. |
| [Community](brand/community.png) · [Hare row](brand/art/hares.svg) | Reserve the multicolour crowd for Community and invitations to join it. Keep the original silhouettes and white space between neighbours. Course pages keep a repository’s structure in Leporo’s own ink, type and icons. Every account is a hare, and a login always gives the same one. The black hare marks the next lesson. |
| [Icons](src/icons.ts) | One set for every page and the extension. Each icon is 9 × 9 dots in the ink of its text, and a dot is always two screen pixels. Draw a new one in the same file. Use these arrows and signs in place of typed ones. Companies keep their own logos. |
| [Maths](brand/art/mathematics.svg) · [Languages](brand/art/languages.svg) · [Code](brand/art/code.svg) | Example subject stamps. Give each new subject a distinct symbol and a text label. Show the 26 × 32 grid at 2, 3 or 4 screen pixels a dot. |
| [Identity sheet](brand/identity.png) · [Link preview](brand/share.png) | Static exports for reference and sharing. |

The [design tokens](brand/tokens.css) define Ink `#171717` and Paper `#FFFFFF`. Use `#626262` for secondary text. Reserve green and red for written answer feedback with a symbol. Use **Jersey 10** for lesson headings and **DM Sans** for reading and controls. The bundled fonts cover Latin text. Check glyphs and readability when introducing another script.

## The standard lesson

The reading flow takes inspiration from Learn. The lesson text, mathematical illustrations and reader code are original to Leporo. The hare follows the [Bunny licence](NOTICE.md).

1. Teach one observable skill. Begin with a concrete case, a figure and a short method.
2. Keep the reading column at most 844 px wide, including side padding. Leave an exit control and a small progress strip.
3. Append each step below the last. Leave past steps readable. Reveal example solutions on request and show reasoning beside the learner’s answer.
4. Vary one thing at a time across three examples. Give two practice questions after each. Keep an additional question unseen until the separate check.
5. Support touch and keyboard. Number keys select, Enter checks or continues, and Escape leaves the reader. A visible button performs each action. Honour reduced motion.

Keep labels short. “Show solution” reveals an explanation. “Check answer” commits an attempt. Feedback should name the step the learner can change. For instance, “You found one fifth. The question asks for two fifths.”

The sample stores a position and answers locally when browser storage is available. The answer key is embedded for offline use. The separate check is for self-assessment.

See [licences and credits](NOTICE.md) before reusing materials.
