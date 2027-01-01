# Contribute to Leporo

A useful change can be one explanation that helps someone see where they went wrong. Use original examples you can share under [CC BY 4.0](examples/LICENSE.md). Credit sources and describe adaptations. Keep private notes, recordings, keys and study history out of the repository.

## Improve one exercise

1. In [Community](https://migarci2.github.io/leporo/community.html), open a course, pick a practice question and choose **Edit exercise**. For a question, edit the choices and mark the correct one. For a coding lab, edit the prompt, hint and input/output cases. For a launch, set the speed, starting angle, distance and tolerance. All accept images with alternative text and videos with transcripts.
2. Choose **Try it**. For a question, try both a right and a wrong answer. For code, review the cases here and run the exercise in the reader using a local copy. Check that the solution helps in both cases.
3. On [Leporo Cloud](docs/cloud.md), **Open pull request** sends the change from your GitHub account. Elsewhere, use **Copy for agent** to prepare it with your coding agent, or **Download JSON** to make it yourself. Drafts last until you close the tab. On a cloned course, **Save to my copy** keeps your changes in this browser.
4. For a manual change, fork the repository and work on a branch. Follow the [CLI workflow](docs/cli.md#edit-one-exercise) to apply the downloaded practice exercise. For example, `spanish-portions-exercise-2.json` replaces the second object of type `question` in the `steps` array of [spanish-portions.json](examples/spanish-portions.json). For an explanation or worked example from a browser copy, replace the corresponding step directly in the JSON. Keep `held` for the independent check.

## Share a lesson, unit or course

Teach one skill at a time. List its prerequisites in `requires`, include them in the course and use them in the new exercises. Keep the independent check unseen and aim for two fresh problems in `reviews`. See [prerequisites and reviews](docs/experiences.md#prerequisites-and-reviews) for all lesson types.

[Community](https://migarci2.github.io/leporo/community.html#contribute) can prepare a prompt for your coding agent and publish a finished course. You can also edit the files directly.

- **Standard lesson.** Follow [the lesson guide](IDENTITY.md#the-standard-lesson) and [list-slices.json](examples/list-slices.json). Each of the three sections has a short explanation, a worked example and two questions. Each question needs four distinct options, an `answer` index from 0 to 3 and a worked solution. Write a fresh question for `held`.
- **Coding lab.** Follow [slice-lab.json](examples/slice-lab.json). Choose installed languages, write input and expected output as JSON and test a solution in each language. Keep a new problem for `held`. The [experience guide](docs/experiences.md) covers the format, media on any step and how to add a plugin.
- **Mixed lesson.** Follow [paired-angles.json](examples/paired-angles.json) to combine video, reading, questions, code and simulation. The [block guide](docs/experiences.md#combine-experiences) covers sharing results between steps. Try the full sequence with a correct answer and with a skipped exercise. On a browser copy you can replace a video and edit its transcript.
- **Your own experience.** In Community, choose **Experiences → New experience** and edit the example until it does what you need. The preview runs as you write. The [experience guide](docs/experiences.md#share-an-experience) covers the two files, the commit that each course pins and the limits of the frame.
- **Unit.** Add a title and an ordered array of lesson IDs to `units` in [catalog.json](examples/catalog.json).
- **Course.** Add a title and an ordered array of unit IDs to `courses`. For example, linear regression and dimensionality reduction both reuse `vector-projection`.

Register each lesson in `lessons`, for example `"counting-beats": {}`. Use lowercase letters, numbers and hyphens for IDs. A lesson ID must match its JSON filename without the extension. Reuse IDs for the same material across courses. Changing an ID separates the lesson from saved progress.

Any subject is welcome. Entries use the Leporo hare by default. For an existing subject icon, use `mathematics`, `languages` or `code` as the optional `stamp`. A short `summary` can explain what the course teaches.

## Check and submit

If you change the numbers in the original fractions lesson, update [its arithmetic test](tests/test_library.py). From the repository root, refresh the data in both offline readers and verify the result.

```sh
./leporo check --write
./leporo check
./leporo diff
```

Open [Community](community.html) locally and try the changed material. Verify the solution independently, including any code or translations. Check the [reader](lesson.html) on a narrow screen. Review the diff, including the generated changes to [lesson.html](lesson.html) and [site/library.js](site/library.js). Follow the [pull request guide](docs/pull-requests.md) to open a proposal describing what the learner should be able to do and how you checked it. The editor never pushes changes or opens a pull request.
