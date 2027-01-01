# Work with a course

Run `./leporo` from a trusted checkout. It uses Python 3 and the standard library. Git handles repository operations, and GitHub CLI handles [pull requests](pull-requests.md). You can inspect, edit and export a local course offline.

## Read a course

```sh
./leporo course list
./leporo course view linear-regression
./leporo unit view vector-projection
./leporo lesson view projection
./leporo lesson view slice-lab
./leporo lesson view paired-angles
./leporo serve --course linear-regression --open
```

Use the same executable from other folders by putting a symlink to it on your PATH. Run `leporo -C ~/courses/algebra check` to choose the working directory. Relative input and output paths start there. When working with a contribution, run your trusted copy of Leporo and treat downloaded files as data.

Outside a course checkout, `leporo serve`, `leporo course list` and the three `view` commands open the installed library. Commands that write files use the selected working directory.

## Use Gemini on your computer

The [Chrome extension](web.md) works with the regular local reader on port 4317. Add a source of intelligence to extract concepts from articles and to use [activities that listen, speak and read explanations](experiences.md#explain-and-listen).

| Start | Articles and explanations | Voice and recordings |
| --- | --- | --- |
| `./leporo serve --gemini` | Gemini API | Gemini API |
| `./leporo serve --antigravity` | Antigravity | The voices of the device. Answer in writing |
| `./leporo serve --antigravity --gemini` | Antigravity | Gemini API |

**Gemini API.** Set `GEMINI_API_KEY` in the server environment. Usage may incur charges. Set `GEMINI_MODEL` to override the default `gemini-3.5-flash-lite` and `GEMINI_TTS_MODEL` to override `gemini-3.8-flash-lite-tts`. Keep the key out of the extension, the page and the repository.

**Antigravity.** Leporo runs the [Antigravity CLI](https://antigravity.google) that you have installed and signed in to, so it needs no key and uses the limits of your own plan. Set `ANTIGRAVITY_MODEL` to override the default `gemini-helium-low`. `agy models` lists the others.

- Each request runs by itself in an empty folder. The agent can only return an answer. Leporo stops it if it tries any other tool.
- Leporo deletes the conversation from your computer when it ends. Google may use what you send to improve its products, depending on the settings of your account.
- It is for you, on your computer. Google's terms don't allow sharing one account with the visitors of a server, so [Leporo Cloud](cloud.md#gemini) only uses the API.

**Send to Gemini** submits the reviewed title and passage to the local reader and returns proposed concepts for review. The server only accepts same-origin requests to the loopback address and has nothing to call without these flags. Static exports have no server.

## Clone the history

```sh
./leporo clone linear-regression ../algebra
./leporo -C ../algebra course view linear-regression
```

This clones the full repository from `git@github.com:migarci2/leporo.git` using your usual SSH configuration. Add `--https` for HTTPS. To use a fork, pass `--source OWNER/REPO`, a GitHub SSH or HTTPS URL, or an absolute path to a local repository. The destination must be new.

If you only know the repository, use `./leporo clone OWNER/REPO ../algebra`. A single course is selected automatically. In a repository with several courses, use `git config --local leporo.course linear-regression` to choose which one to open and link to. Other courses remain available, including ones that share a lesson with yours.

## Edit one exercise

Choose **Edit exercise** in [Community](../community.html), try your change and download the exercise JSON. Save it beside the checkout. Work on a Git branch if you intend to contribute.

```sh
git switch -c improve/projection
./leporo exercise apply projection 2 ../projection-exercise-2.json --dry-run
./leporo exercise apply projection 2 ../projection-exercise-2.json
./leporo check
./leporo diff
```

The number selects a graded practice exercise, starting at 1. Count questions, code and launches. Skip reading, video and worked examples. Each exercise has a worked solution. In a mixed lesson the edit preserves its plugin, `id` and `from`. Edit the source lesson to change the sequence, the links, the independent check or the optional review problems. Use `-` as the file to read JSON from standard input. See [learning experiences](experiences.md) for the formats. The CLI shows test cases, launch parameters, alternative text and transcripts. Run your own solutions in the reader.

The edit validates the library and refreshes the offline readers when present. If you edit source JSON by hand, run `./leporo check --write` to regenerate the readers and `./leporo check` to verify them. In a folder containing only course data, both commands validate the source. Test the answers and explanation yourself before sharing.

`./leporo diff` compares the current course data with `HEAD`. Use `./leporo diff --base origin/main` to compare against your local copy of the main branch. The report groups changes by course, unit, lesson, step, exercise, independent check and numbered review. Use `git status` and `git diff` to inspect other files.

## Share a copy

```sh
./leporo course pack linear-regression ../algebra.leporo.json
./leporo course import ../algebra.leporo.json ../imported
./leporo course export linear-regression ../editable
./leporo -C ../editable check
```

**Pack** saves a single `leporo-course/1` file for the app, up to 2 MB. **Import** unpacks that file into a fresh directory. **Export** creates the same directory directly. Only the selected course, its units and the lessons they reference travel together. Repeated lessons keep their original IDs. Both directory commands include the [lesson licence](../examples/LICENSE.md). Keep attribution and indicate adaptations when sharing.

Every destination must be new. These copies contain course data only. Keep recordings, credentials and personal study history outside course data and Git commits.

## Publish a branch

Review and commit only the intended changes with Git. Check the destination before sending anything.

```sh
./leporo publish --dry-run
./leporo publish --confirm
```

The preview stays local. Confirmation pushes the current commit to the same branch on `origin` and requires a clean working tree. Git rejects non-fast-forward updates. For a public GitHub repository with a selected course, the reader link points to the exact commit. A preview link works once that commit is publicly accessible. Follow [Propose a course change](pull-requests.md) to open and review a PR.

## Use an agent

Add `--json` anywhere in a command. Successful commands print structured results. Errors exit with a nonzero status and print an `error` field. In a publish or PR preview, inspect `blockers` even when the command succeeds. Keep `--confirm` out of unattended workflows.

```sh
./leporo --json course list
./leporo lesson view projection --json
./leporo exercise apply projection 2 - --dry-run --json < ../projection-exercise-2.json
./leporo diff --json
```
