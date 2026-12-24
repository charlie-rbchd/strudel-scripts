# strudel-scripts

A prebake for [Strudel](https://strudel.cc): a performance mixer with mutes, solos, scenes, fills and knobs. See [MANUAL.md](MANUAL.md) for how to use it, and [ROADMAP.md](ROADMAP.md) for what may come next.

`prebake.strudel` is the file to import into Strudel (settings, prebake tab). It is generated from the TypeScript in `src/`, so edit the sources and rebuild.

## Development

Needs Node and [pnpm](https://pnpm.io).

| Command                 | What it does                                                                  |
| ----------------------- | ----------------------------------------------------------------------------- |
| `pnpm install`          | Install the tools                                                             |
| `pnpm build`            | Bundle `src/` into `prebake.strudel`, and check that Strudel can read it      |
| `pnpm dev`              | The same, on every change                                                     |
| `pnpm test`             | Unit tests, in `test/unit/`                                                   |
| `pnpm test:integration` | Integration tests, in `test/integration/`, against a local Strudel            |
| `pnpm strudel`          | Serve that local Strudel, at http://localhost:4329                            |
| `pnpm check`            | Types, lint, formatting, unit tests, and that `prebake.strudel` is up to date |
| `pnpm format`           | Format the sources                                                            |

Commit `prebake.strudel` together with the sources it was built from.

Any string quotes work in the sources: the build tells Strudel not to read them as mini-notation. Labelled loops (`outer: for ...`) don't work, because Strudel takes every label for a track.

## Integration tests

They load the built prebake in a real browser and measure what each track sounds like. Install the browser once:

```sh
pnpm exec playwright install chromium
```

The first run also downloads and builds Strudel into `.strudel/`. The version is pinned in `scripts/strudel.mjs`: to test against a newer Strudel, change the commit there. The tests don't need the internet after that, and only use synths because samples are blocked. The live input tests play a tone through a fake microphone, never your own.

GitHub Actions runs `pnpm check` and the integration tests on every push. When an integration test fails there, the run has a `test-results` download with a trace: open it with `pnpm exec playwright show-trace <trace.zip>`.

## License

[AGPL-3.0-or-later](LICENSE), like Strudel itself. You can use, change and share this, also in your own prebake. If you publish a changed version, publish its source under the same license.
