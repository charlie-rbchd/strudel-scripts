# Contributing

Needs Node and [pnpm](https://pnpm.io).

| Command                 | What it does                                                                 |
| ----------------------- | ---------------------------------------------------------------------------- |
| `pnpm install`          | Install the tools                                                            |
| `pnpm build`            | Build `dist/` and `prebake.strudel`, and check that Strudel can read them    |
| `pnpm dev`              | The same, on every change                                                    |
| `pnpm test`             | Unit tests, in `test/unit/`                                                  |
| `pnpm test:integration` | Integration tests, in `test/integration/`, against a local Strudel           |
| `pnpm strudel`          | Serve that local Strudel, at http://localhost:4329                           |
| `pnpm check`            | Types, lint, formatting, unit tests, and that the built files are up to date |
| `pnpm format`           | Format the sources                                                           |

Commit `dist/` and `prebake.strudel` together with the sources they were built from.

Any string quotes work in the sources: the build tells Strudel not to read them as mini-notation. Labelled loops (`outer: for ...`) don't work, because Strudel takes every label for a track.

## Integration tests

They load the built prebake in a real browser and measure what each track sounds like. Install the browser once:

```sh
pnpm exec playwright install chromium
```

The first run also downloads and builds Strudel into `.strudel/`. The version is pinned in `scripts/strudel.mjs`: to test against a newer Strudel, change the commit there, or set `STRUDEL_COMMIT` to try one. The tests don't need the internet after that, and only use synths because samples are blocked. The live input tests play a tone through a fake microphone, never your own.

GitHub Actions runs `pnpm check` and the integration tests on every push, with the integration tests split over four machines. When an integration test fails there, the run has a `test-results-…` download with a trace: open it with `pnpm exec playwright show-trace <trace.zip>`. On your computer, add `--trace on` to get one. The built Strudel is kept between runs, so it is only downloaded again when `scripts/strudel.mjs` changes, or after a week without runs.

Every Monday, the workflow "Latest Strudel" runs the integration tests against the newest commit of Strudel, and GitHub sends an email when they fail. Run them again first, as a test can fail by chance. Otherwise, something in Strudel changed that the features rely on. To run it yourself, use `gh workflow run latest-strudel.yml`. GitHub pauses it after 60 days without activity here, and it can be turned on again in the Actions tab.

GitHub's machines are slow, so a test that depends on timing can fail there and not on yours. To find out, slow the page down and repeat the test: `SLOW=8 pnpm exec playwright test takes --repeat-each 5`. Their audio also has another sample rate than that of most computers, which `RATE=44100` gives you too. In a test, use `strudel.hold()` for notes that ring for many cycles, and `listen()` to wait for a sound.

## Adding a feature

1. Write a function that sets the feature up, and give it to `installFeature(name, setup)`. Evaluating the prebake again first undoes the previous run, so the setup has to clean up after itself: see `src/feature.ts`, and `src/theme.ts` for a short example.
2. Install it from a new file in `src/entries/`. The build makes a file of the same name in `dist/`.
3. Describe it in the README, with its line under Install, and give it its own part in the manual. What it changes in Strudel and the browser goes in [docs/internals.md](docs/internals.md).

A feature should work on its own, and not change what people didn't ask for. Settings that are a matter of taste belong in your own prebake, like `src/prebake.ts`.

## Releasing a version

People load the files of a version from [jsDelivr](https://www.jsdelivr.com/documentation#id-github), which reads them from the git tag. There is nothing to upload.

1. See which tools have a newer version with `pnpm outdated`, and update them with `pnpm update`, in a commit of their own. Leave a new first number for another time if it takes work. esbuild can change the built files, so build again and commit those too. Check if the last run of "Latest Strudel" passed, and move the commit in `scripts/strudel.mjs` to the one that it tested.
2. Change the version in `package.json` and in the lines of the README. A test checks that they match.
3. Describe the version at the top of `CHANGELOG.md`, for people who use the features: first what they have to change in their code, then what is new and what is fixed.
4. Run `pnpm check` and `pnpm test:integration`, commit, and merge to `main`.
5. On `main`, tag that commit and push the tag:

```sh
git tag v1.0.0
git push origin v1.0.0
```

Never move or reuse a tag: jsDelivr keeps the files of a version forever. Raise the first number when people have to change their code, the second for new features, and the third for fixes.
