# strudel-scripts

A prebake for [Strudel](https://strudel.cc): a performance mixer with mutes, solos, scenes, fills and knobs. See [MANUAL.md](MANUAL.md) for how to use it.

`prebake.strudel` is the file to import into Strudel (settings, prebake tab). It is generated from the TypeScript in `src/`, so edit the sources and rebuild.

## Development

Needs Node and [pnpm](https://pnpm.io).

| Command        | What it does                                                             |
| -------------- | ------------------------------------------------------------------------ |
| `pnpm install` | Install the tools                                                        |
| `pnpm build`   | Bundle `src/` into `prebake.strudel`, and check that Strudel can read it |
| `pnpm dev`     | The same, on every change                                                |
| `pnpm check`   | Types, lint, formatting, and that `prebake.strudel` is up to date        |
| `pnpm format`  | Format the sources                                                       |

Commit `prebake.strudel` together with the sources it was built from.

Any string quotes work in the sources: the build tells Strudel not to read them as mini-notation. Labelled loops (`outer: for ...`) don't work, because Strudel takes every label for a track.
