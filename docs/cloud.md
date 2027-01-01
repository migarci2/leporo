# Leporo Cloud

A course is a GitHub repository. GitHub owns accounts, permissions, forks, stars, pull requests, reviews and history. Leporo Cloud signs people in with GitHub and turns those objects into something a learner can read. It keeps no database. With Gemini on, it stores how much each person used on the last day.

```
browser ── /api/* ──> cloud/api.ts ──> api.github.com
        │                          └─> Gemini API, with a key
        └─ static files (dist/)
```

`cloud/api.ts` exports `handle(request, env)` with web-standard `Request` and `Response`. Two thin adapters use it: `cloud/worker.ts` for Cloudflare Workers and `cloud/serve.ts` for Node, which serves `dist/` too. Self-hosting is the same server with your own GitHub OAuth app.

## What makes a repository a course

A public repository with the topic `leporo-course` and an `examples/catalog.json` in the existing `leporo-course` shape (see `site/courses.js`). One repository may hold several courses. `migarci2/leporo` is always indexed, with or without the topic. A course is addressed as `owner/repo/course-id`.

## Sign in

- Web flow with `state` and PKCE. `GET /api/login` asks for identity only. `GET /api/login?write=1` adds the `public_repo` scope and is used the first time someone stars, forks, comments or proposes a change.
- The session is a cookie sealed with AES-GCM under `SESSION_KEY`, holding the token, the login and an expiry of 30 days. `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `__Host-` prefix. On plain `http://127.0.0.1` or `http://localhost`, drop `Secure` and the prefix.
- The token never reaches the browser, a log line or an error message.
- `return` must be a same-origin path. Anything else becomes `/community.html`.
- Every request other than `GET` needs an `Origin` equal to the request’s own origin and `content-type: application/json`. Otherwise `403`.
- Local mode: when `cloud/serve.ts` runs on a loopback address with `LEPORO_GITHUB_TOKEN` set, that token is the session. There is no login screen. Refuse to start with that variable on any other address. Check the `Host` header too, so a rebinding page cannot use it.

| Variable | Use |
| --- | --- |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | The GitHub OAuth app |
| `SESSION_KEY` | 32 random bytes, base64 |
| `GEMINI_API_KEY` | Turns on [Gemini](#gemini). Keep it a secret of the server |
| `GEMINI_MODEL` | Reads text and recordings. Defaults to `gemini-3.5-flash-lite` |
| `GEMINI_TTS_MODEL` | Speaks. Defaults to `gemini-3.8-flash-lite-tts` |
| `GEMINI_DAILY` | Units a day for the whole server. Defaults to 600 |
| `GITHUB_API`, `GITHUB_WEB`, `GITHUB_RAW`, `GEMINI_API` | Only for tests. Default to GitHub and Google |
| `LEPORO_GITHUB_TOKEN` | Local mode only |

Without the OAuth variables the server still works, read-only and signed out.

## Gemini

With a key, people can use four things. Signing in is optional.

| Use | What goes to Gemini | Units |
| --- | --- | --- |
| **Read with Gemini**, in the graph | The title and the passage. The address stays in the browser | 3 |
| Reading an explanation, in [an activity](experiences.md#ask-gemini) | The exercise, its points and the answer | 1 |
| Writing down a recording | Up to a minute of sound | 1 |
| A voice | The sentence | 1 |

- The server keeps nothing that it sends or receives. Passages, answers and recordings go with `store: false`. Google documents no such option for the voice.
- A voice can only say a sentence of up to 400 characters, and the browser keeps the sound, so the same one is not made twice on a device.
- The instructions and schemas are in `extension/extraction.json`, shared with the extension, and `src/experiences/tutor.json`. `extension/reading.js` checks the concepts before anyone sees them, and `src/experiences/tutor.js` looks for every quote in the learner's answer.
- A day runs from midnight to midnight UTC. Each person gets 60 units. All guests together get half of the day’s total, so one guest can use up that half but not what signed-in people need. A failed answer counts too.
- The count is a login and a number. The first request of the next day replaces it. On Cloudflare one Durable Object keeps it for every location. A Node server keeps it in memory and starts again when it restarts.
- One passage is at most 12,000 characters and its answer at most 4,096 tokens. The other uses are smaller, so the daily total bounds the bill. Set a [monthly spend cap](https://aistudio.google.com/docs/billing) for the key’s project too.
- Google’s [terms](https://aistudio.google.com/docs/terms) ask for a paid project when people in the European Economic Area, Switzerland or the United Kingdom can use the server. In a free project, Google may use what people send to improve its products.

## Run it

| To | Run |
| --- | --- |
| Use your own account on this computer | `npm run cloud -- --gh` |
| Try it with made-up people | `npm run cloud:demo`, then the command it prints |
| Host it on a Node server | `HOST=0.0.0.0 npm run cloud` behind HTTPS, with the variables above |
| Host it on Cloudflare | `npx wrangler deploy`, after `npx wrangler secret put` for each variable above |

Run `npm run build` first. The [GitHub OAuth app](https://github.com/settings/developers) needs `https://<your host>/api/callback` as its callback URL.

Merging a change here updates the lesson in `examples/`. In `migarci2/leporo`, run `./leporo check --write` and `npm run build` afterwards, because the offline reader and the library embed a copy.

## Errors

`{ "error": { "code": string, "message": string } }` with the matching status. `message` is one plain sentence a person can act on. Codes: `signin` (401), `scope` (403, needs `write=1`), `forbidden` (403), `missing` (404), `invalid` (400 or 422), `conflict` (409, the course changed since you started), `limited` (429, with `retryAfter` seconds), `github` (502), `gemini` (422 when a passage has nothing to study or a recording has no words, 502, 503 or 504).

## Endpoints

Types are TypeScript. Dates are ISO strings. `Person` is `{ login: string }`. Validate every path part and body field. Never forward an arbitrary path to GitHub.

```ts
type Person = { login: string };
type CourseCard = {
  repo: string;            // owner/name
  id: string;              // course id inside the catalog
  sha: string;             // commit the card was read from
  title: string; summary?: string; stamp?: string;
  units: number; lessons: number;
  stars: number; forks: number; pulls: number;   // open pull requests in the repository
  owner: Person; updatedAt: string;
  forkOf?: string;
};
type Activity = {
  kind: 'pull-opened' | 'pull-merged' | 'discussion' | 'fork' | 'star' | 'commit';
  actor: Person; repo: string; title?: string; number?: number; at: string;
};
type Comment = { id: number; author: Person; body: string; at: string; review?: 'approved' | 'changes' | 'comment' };
type Pull = {
  number: number; title: string; body: string; author: Person;
  state: 'open' | 'merged' | 'closed'; draft: boolean;
  createdAt: string; updatedAt: string; comments: number;
  files?: string[];        // detail only
};
type Topic = { number: number; title: string; body: string; author: Person; open: boolean; comments: number; createdAt: string; updatedAt: string; labels: string[] };
```

| Request | Answer |
| --- | --- |
| `GET /api/me` | `{ person: Person \| null, name?: string, write: boolean, local: boolean, signin: boolean }`. Always `200`. `signin` says whether this server can sign people in. |
| `GET /api/tutor` | `{ source: 'Gemini' \| null, can: ('extract' \| 'judge' \| 'speak' \| 'listen')[] }`. Always `200`. The [local reader](cli.md#use-gemini-on-your-computer) answers it too and can say `Antigravity`. |
| `POST /api/extract` | Body `{ title, text }`. Answers `{ format: 'leporo-page/1', title, concepts }` with one to eight concepts. The app adds the address before saving it as a reading. Needs no session, like the three below. |
| `POST /api/judge` | Body `{ task, points: string[], answer }`. Answers `{ points: { met, quote }[], question }` with one entry for each point. |
| `POST /api/listen` | Body `{ audio, type }` with up to 500,000 bytes in base64, as `audio/webm`, `audio/ogg` or `audio/mp4`. Answers `{ text }`. |
| `POST /api/speak` | Body `{ text }`. Answers a WAV file. |
| `GET /api/login?return=&write=` · `GET /api/callback` | Redirects |
| `POST /api/logout` | `{}` and clears the cookie |
| `GET /api/courses?q=&sort=popular\|recent` | `{ courses: CourseCard[] }`. At most 30 repositories. A repository with a broken catalog is skipped, never an error. Forks are left out unless they have the topic themselves. |
| `GET /api/activity?following=1` | `{ activity: Activity[] }`, newest first, at most 30, from the indexed repositories. `following=1` keeps the repositories the person has starred and needs a session. Skip bots. |
| `GET /api/people/:login` | `{ person, name?, bio?, courses: CourseCard[], merged: (Activity & { kind: 'pull-merged' })[] }` |
| `GET /api/repos/:owner/:name` | `{ repo, sha, owner, stars, forks, pulls, topics, license?: string, updatedAt, forkOf?, starred: boolean, canMerge: boolean, people: { login: string; commits: number }[] }`. `topics` counts open issues that are not pull requests. |
| `GET /api/repos/:owner/:name/courses/:id?ref=` | `{ repo, sha, course: Copy }`, validated. `ref` is a full commit ID and defaults to the head of the default branch. |
| `PUT` · `DELETE /api/repos/:owner/:name/star` | `{ starred, stars }` |
| `POST /api/repos/:owner/:name/fork` | `{ repo }`. Returns the existing fork if there is one. |
| `GET /api/repos/:owner/:name/history` | `{ commits: { sha, title, author: Person, at, lessons: string[] }[] }`. Last 20 commits touching `examples/`. `lessons` are the lesson IDs whose JSON changed. |
| `GET /api/repos/:owner/:name/pulls?state=open\|closed` | `{ pulls: Pull[] }` |
| `GET /api/repos/:owner/:name/pulls/:n` | `{ pull: Pull, base: { repo, sha }, head: { repo, sha }, conversation: Comment[], mergeable: boolean \| null, canMerge: boolean, moves: Move[] \| null }`. `base.sha` is the merge base. `moves` lists every dependency that changes in any course of the repository, as `{ course, title, repo, from?, to? }`. It is null when its catalog can’t be read. |
| `POST …/pulls/:n/comments` | Body `{ body }`. Answers `{ comment: Comment }` |
| `POST …/pulls/:n/reviews` | Body `{ verdict: 'approve' \| 'changes' \| 'comment', body, sha }`. Reviews that exact commit. |
| `POST …/pulls/:n/merge` | Body `{ sha }`. Squash merge. `conflict` when the head moved. |
| `GET …/topics?state=open\|closed` · `GET …/topics/:n` | `{ topics }` · `{ topic, conversation: Comment[] }`. Issues without pull requests. |
| `POST …/topics` · `POST …/topics/:n/comments` | `{ title, body }` → `{ topic }` · `{ body }` → `{ comment }` |
| `POST …/proposals` | See below |
| `POST /api/courses` | See below |
| `GET /api/experiences?q=&sort=popular\|recent` | `{ experiences: Card[] }` from public repositories with the topic `leporo-experience`. |
| `GET /api/repos/:owner/:name/experience?ref=` | `{ repo, sha, about, html, accepted }`. `about` is a validated `experience.json`. The page travels as a string inside the JSON and is never served as a document. `accepted` is false for a commit of a fork that the owner has not merged. |
| `POST /api/experiences` | Body `{ name, about, html }`. Creates a public repository under the MIT licence and answers `{ repo }`. |
| `POST /api/repos/:owner/:name/experience` | Body `{ sha, about, html, title, body }`. Opens a pull request with the files that changed. |

### Propose a change

`POST /api/repos/:owner/:name/proposals`

```ts
{ sha: string;            // the commit the person was reading
  lesson: string;         // lesson id
  step: number | 'held';  // index in `steps`
  value: Step;            // the whole replacement step
  title: string; body: string }
```

1. Read `examples/<lesson>.json` at `sha`. Replace that one step. Validate the whole lesson with the rules in `site/courses.js`. Keep two-space indentation, unescaped Unicode and a final newline so the diff shows only what changed.
2. If the file on the default branch differs from the file at `sha`, answer `conflict`.
3. With push access, branch in the same repository. Otherwise reuse or create the person’s fork and wait until it can be read (up to 20 seconds).
4. Branch `leporo/<lesson>-<6 random hex>` from `sha`, commit the single file, open the pull request against the default branch.
5. Answer `201 { number, url }`.

### Publish a course

`POST /api/courses` with `{ name: string, course: Copy }`, where `Copy` is the `leporo-course/1` format. Creates a public repository `name` in the person’s account with `examples/catalog.json`, one file per lesson, a short `README.md`, the CC BY 4.0 notice, and the topic `leporo-course`. Answers `201 { repo, id }`. An existing repository of that name answers `conflict` and is left alone.

## Limits

Cache public reads in memory for 60 seconds, keyed by URL, and for an hour when the URL names a commit. Send the OAuth app’s credentials with them, or the local token, because GitHub allows only 60 anonymous reads an hour for each address. Use `etag` revalidation. Anything that depends on the person bypasses the shared cache. One request body is at most 2 MB. At most 8 parallel calls to GitHub per request. Every call has a 10 second timeout. Responses carry `cache-control: no-store`, `x-content-type-options: nosniff`, and static pages a content security policy that allows only this origin, `api.github.com` and `raw.githubusercontent.com` for connections, and no framing by other sites.
