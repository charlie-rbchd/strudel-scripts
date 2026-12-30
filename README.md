# strudel-scripts

Features for [Strudel](https://strudel.cc) that you can pick from to build your own prebake: the script Strudel runs before your patterns.

![The mixer in Strudel: knobs, tracks and scenes over the code](docs/mixer.png)

## Install

In Strudel, open the settings, go to the prebake tab, and paste the lines of the features you want. Click **save**, and reload the page.

```js
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@3.2.0/dist/mixer.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@3.2.0/dist/master.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@3.2.0/dist/effects.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@3.2.0/dist/live-input.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@3.2.0/dist/synths.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@3.2.0/dist/patterns.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@3.2.0/dist/vim-clipboard.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@3.2.0/dist/theme.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@3.2.0/dist/strudel-fixes.js')
```

Your own settings can go in the same place, above these lines so that they also work without a connection. To remove a feature, delete its line.

- **Updates.** The number after `@` is the version. It never changes under you: to update, replace it with a newer one from the [changelog](CHANGELOG.md), which also tells what changed.
- **Offline.** The lines above need the internet when Strudel starts. To play without it, paste the content of the files in [dist/](dist/) instead.
- **Sharing.** Strudel puts your prebake in the links you share, unless you turn off **share with patterns** in the prebake tab. These lines keep the links short.

## Features

### Performance mixer

Play your patterns like a groovebox: mute, solo, scenes, fills and knobs, from the keyboard and on screen. Every `name:` in your code becomes a track. Changes can wait for the next bar, so they land in time.

<!-- prettier-ignore -->
```js
bass: note("c2 eb2 g2").s("sawtooth").lpf(knob('bass.lpf', 800, 100, 5000, 'log'))
hats: s("hh*8").fillAdd(s("hh*16").gain(0.6))
```

Hold Alt and press 1 to mute `bass`. Hold Alt and `/` to see every shortcut. Alt+C records what you play.

File: `mixer.js`. The [manual](MANUAL.md#performance-mixer) covers all of it, and the [roadmap](ROADMAP.md) what may come next.

### Master effects

Effects on the whole mix, after all your tracks: a compressor that glues them together, a limiter that keeps them from clipping, or one filter over everything.

<!-- prettier-ignore -->
```js
master(x => x.compressor("-20:4").lpf(knob('master.lpf', 20000, 100, 20000, 'log')))
```

It works on its own. With the mixer, knobs in it move at once, scenes and morphs included, and recordings have the effects too.

File: `master.js`. More in the [manual](MANUAL.md#master-effects).

### Effects

More effects, for any track or for the whole mix. `wow` and `flutter` bend the pitch like a worn tape, `wear`, `dropout` and `hiss` age its sound, `tapespeed` plays a sound slower, faster or backwards, `stutter` and `tapestop` repeat it or bring it to a halt, `grains` turns a sound into a cloud of small pieces of itself, inspired by Beads by Mutable Instruments, `haze` goes from echoes to a room that wears out, inspired by the delays of Make Noise, and `shimmer` is a reverb that climbs an octave each time around:

<!-- prettier-ignore -->
```js
keys: note("c4 eb4 g4 bb4").s("triangle").wow(.6).flutter(.3)
lead: note("c3 eb3 g3 bb3").s("sawtooth").grains(.5).grainpitch(12).grainjitter(1).shimmer(.4)
dub: note("c3 ~ eb3 ~").s("sawtooth").lpf(1200).haze(.4).hazedecay(.7)
```

File: `effects.js`. More in the [manual](MANUAL.md#effects).

### Synths

More sounds to play notes with. `dco` has a ramp, a pulse and a sub, made by one oscillator, with hard sync for metallic sounds. `complex` starts as a sine and gets brighter as you fold it, inspired by the synths of Buchla and Make Noise. `modal`, `string` and `sympathetic` are struck and plucked: bars, bells, and strings from slack to tight, inspired by Rings by Mutable Instruments. With `glide`, their notes slide from one to the next, and `lpg` is a low-pass gate, which makes a woody pluck of each note of any sound:

<!-- prettier-ignore -->
```js
bass: note("c2 c2 eb2 g1").s("dco").dcosub(.6).lpf(900)
acid: note("c2 eb2 c3 g2").s("dco").glide("<0 .1>*4").lpf(400).lpq(12).lpenv(4)
pluck: note("c3 eb3 g3 bb3").s("complex").warp(.45).foldbias(.3).lpg(.5)
bells: note("c4 g4 eb5 bb4").s("modal").structure(.6).damping(.6)
strings: note("c3 g3 eb3 bb3").s("sympathetic").brightness(.6)
```

File: `synths.js`. More in the [manual](MANUAL.md#synths).

### Patterns

Functions, signals and LFO shapes for patterns, which work with any sound. `strum` plays the notes of a chord one after the other, as a hand does on a guitar, `mutate` lets a loop change a note at a time, `open` opens a scale from its root to all of its notes, `tie` joins equal notes into long ones, `trail` makes chords of the last notes of a melody, `lorenz` and `rossler` are LFOs that never go around the same way twice, and `lfo` gets two random shapes, `steps` and `drift`:

<!-- prettier-ignore -->
```js
guitar: note("[a2,e3,a3,c4,e4]*8").strum("[.06 -.06]*4").s("sawtooth").lpf(1500).clip(1)
melody: n(irand(8).segment(8)).mutate(time.slow(8)).scale("C:minor").open(knob('melody.open', 5, 1, 7)).s("triangle")
swarm: note("c2*16").s("sawtooth").lpf(lorenz.x.slow(2).rangex(200, 4000)).pan(lorenz.y.slow(2))
```

File: `patterns.js`. More in the [manual](MANUAL.md#patterns).

### Live input

Sing or play into Strudel: `s('liveinput')` is your microphone or line input as a sound. It can correct your pitch, from subtle to robotic, sing harmonies and chords, and turn your voice into another one.

<!-- prettier-ignore -->
```js
lead: s("liveinput").tunescale("C:minor").tunespeed(.1)
choir: s("liveinput").note("<[c3,eb3,g3] [c3,f3,ab3]>")
```

Alt+V and a digit record a take, in time with the pattern, that plays like any sample: `s("take1").chop(8)`. The pitch controls work on it too, so the chords can change after you sang.

Your voice can also move other sounds: `lpf(inputLevel(200, 4000))` opens a filter as you sing louder, and `note(inputPitch("C:minor"))` plays your melody on a synth. With `.vocoder(16)`, any sound says what you say.

With the mixer, Alt+L turns the input on. Without it, run `liveInput.start()` in the browser's console. Use headphones.

File: `live-input.js`. More in the [manual](MANUAL.md#live-input).

### Vim clipboard

Yank in Strudel and paste anywhere, and the other way around. It works like `set clipboard=unnamedplus`: `y`, `d` and `p` use the system clipboard, and named registers stay separate. For Strudel's Vim mode, which you turn on in its settings.

File: `vim-clipboard.js`. More in the [manual](MANUAL.md#vim-clipboard).

### Theme

A red cursor that is easy to find on stage, also in Vim mode, and an active line in the color of your theme's selection.

File: `theme.js`. More in the [manual](MANUAL.md#theme).

### Strudel fixes

Fixes for clear bugs in Strudel itself, until it has them. For now there are three: notes of `pulse` and a few other sounds that sometimes go missing, notes with a filter that are silent now and then, and hydra visuals that are cropped or stretched after the window changes size. Patterns that already play as they should sound the same.

File: `strudel-fixes.js`. More in the [manual](MANUAL.md#strudel-fixes).

## An example

[src/prebake.ts](src/prebake.ts) is my own prebake: every feature, a steeper gain curve, which changes how loud every pattern is, and [less delay](MANUAL.md#latency), which asks more of the computer. [prebake.strudel](prebake.strudel) is the same in one file, to paste or import as it is.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to build and test this, and how to add a feature.

## AI use

Much of the code, tests and documentation here was written with Claude, Anthropic's AI model. I decide what gets built and how it should work, and I try the features in Strudel myself. Automated tests run on every push. Commits made with Claude usually name it as co-author.

## License

[AGPL-3.0-or-later](LICENSE), like Strudel itself. You can use, change and share this, also in your own prebake. If you publish a changed version, publish its source under the same license.

Parts of the grains and the shimmer come from [Beads](https://github.com/pichenettes/eurorack/tree/master/beads) by Emilie Gillet, under the MIT license. The resonators come from [Rings](https://github.com/pichenettes/eurorack/tree/master/rings), by the same author and under the same license. The notices are in the source of the [grains](src/effects/grain-parts.ts) and the [resonators](src/synths/resonator.ts), and in the built files.
