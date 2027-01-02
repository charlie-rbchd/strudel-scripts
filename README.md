# strudel-scripts

**Play [Strudel](https://strudel.cc) like a groovebox.** Mute, solo and switch scenes in time with the music, turn knobs from the keyboard, and get new synths, effects and ways to make melodies. All of it runs in your browser, on top of the Strudel you know.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/mixer-light.png">
  <img alt="Strudel with a song of five tracks. Under the code are their knobs, and a bar with scenes. Scene 2 lands in 2.6 cycles." src="docs/mixer-dark.png">
</picture>

- 🎛️ **[Mixer](#performance-mixer):** every track gets mutes, solos, fills and knobs. Changes can wait for the next bar.
- 🎹 **[Synths](#synths):** oscillators with wavefolding and hard sync, plucked strings, and bells.
- 🌫️ **[Effects](#effects):** worn tape, layered loops, grains, drums that ring in tune, a filter that makes vowels, echoes that turn into drones, and a reverb that climbs.
- 🌱 **[Patterns](#patterns):** melodies that slowly change, scales that open, movement that never repeats, and tracks that move each other.
- 🎤 **[Live input](#live-input):** sing in tune, in chords or through a vocoder, and chop up what you sang.

Take all of it, or only the parts that you like. The [manual](MANUAL.md) has the details, and there are [recipes](RECIPES.md) to start from.

## Install

1. In Strudel, open the settings and go to the **prebake** tab.
2. Paste the lines below, without those that you don't want.
3. Click **save**, and reload the page.

```js
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@5.4.0/dist/mixer.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@5.4.0/dist/master.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@5.4.0/dist/effects.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@5.4.0/dist/live-input.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@5.4.0/dist/synths.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@5.4.0/dist/patterns.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@5.4.0/dist/vim-clipboard.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@5.4.0/dist/theme.js')
await import('https://cdn.jsdelivr.net/gh/charlie-rbchd/strudel-scripts@5.4.0/dist/strudel-fixes.js')
```

The number after `@` is the version. Nothing changes until you replace it with a newer one from the [changelog](CHANGELOG.md).

<details>
<summary>Playing offline, sharing patterns, and your own settings</summary>

- **Offline.** These lines need the internet when Strudel starts. To play without it, paste the content of the files in [dist/](dist/) instead.
- **Sharing.** Strudel puts your prebake in the links you share, unless you turn off **share with patterns** in the prebake tab. These lines keep the links short.
- **Your own settings** can go in the same place. Put them above these lines, so that they also work without a connection.

</details>

## Try it

This is the song in the picture. It needs no samples:

<!-- prettier-ignore -->
```js
setcps(.5)
const chords = "<D3:dorian F3:lydian G3:mixolydian>/2"

kick: note("c1*4").s("complex").penv(30).pdecay(.06).decay(.25).sustain(0).gain(1.2)

hats: s("white*16").hpf(8000).decay(knob('hats.decay', .04, .02, .2)).sustain(0)
  .gain(rossler.z.slow(2).range(.4, .9)).fill(x => x.ply("<2 4>"))

bass: n(lorenz.y.slow(3).range(-7, 0).segment(8)).scale(chords).open(2).tie()
  .s("complex").warp(knob('bass.fold', .3, 0, 1)).cross(knob('bass.cross', .1, 0, 1))

keys: n(irand(12).segment(8)).mutate(time.slow(8)).scale(chords)
  .open(knob('keys.open', 4, 1, 7)).s("string").damping(knob('keys.ring', .4, 0, 1))
  .haze(knob('keys.haze', .4, 0, 1)).hazedecay(knob('keys.echoes', .6, 0, 1))

pad: n(irand(9).segment(2)).scale(chords).open(5).trail(4).tie()
  .s("dco").attack(.3).release(.8).gain(.4)
  .lpf(knob('pad.lpf', 900, 200, 5000, 'log')).shimmer(knob('pad.shimmer', .4, 0, 1))
```

Press play, and hold Alt for all of these:

| Keys           |                                                                                         |
| -------------- | --------------------------------------------------------------------------------------- |
| 1              | Mute the kick. Press it again to bring it back.                                         |
| F              | Play a fill on the hats, for as long as you hold it                                     |
| \[ and \]      | Select a knob. - and = turn it: try `keys.open`, from a single note to the whole scale. |
| Q, Shift and 1 | Store a scene. Change something, and Q then 1 brings it back.                           |
| /              | Show every shortcut                                                                     |

## Features

### Performance mixer

Every `name:` in your code becomes a track. Mute, solo, fills, scenes and knobs are on the keyboard, and on screen under your code. Changes can land on the next bar, or glide there over several, by the clock or by hand. Scenes can also follow each other in a chain, with a crash on each if you like, and one key turns the same knob of every track. Alt+C records what you play, and Alt+Shift+C also each track as a file of its own.

<!-- prettier-ignore -->
```js
bass: note("c2 eb2 g2").s("sawtooth").lpf(knob('bass.lpf', 800, 100, 5000, 'log'))
hats: s("hh*8").fillAdd(s("hh*16").gain(0.6))
```

`mixer.js` · [Manual](MANUAL.md#performance-mixer)

### Master effects

Effects on the whole mix: a compressor that glues the tracks together, a limiter that keeps them from clipping, or one filter over everything.

<!-- prettier-ignore -->
```js
master(x => x.compressor("-20:4").lpf(knob('master.lpf', 20000, 100, 20000, 'log')).limit(-1))
```

`master.js` · [Manual](MANUAL.md#master-effects)

### Effects

For a track or the whole mix, but for `lpg` and `fxbus`, which are for tracks:

- **Tape:** `wow`, `flutter`, `wear`, `dropout` and `hiss` age it, and `tapespeed` and `tapestop` play with its speed.
- **`haze`** goes from echoes to a drone that wears out, and the echoes can influence themselves.
- **`looper`** builds a track up in layers. Loops with a name are kept, as sounds that you can chop or play as an oscillator, and save as files.
- **`grains`** turns a sound into a cloud of small pieces.
- **`glow`** lets drums play notes, as they strike bars, strings or chords.
- **`peaks`** is a stereo filter with two peaks on each side. Pull them apart, up to vowels.
- **`brine`** is a dirty filter that sings, for basses, and for a kick when a click strikes it.
- **`sway`** goes from a wide chorus to a vibrato.
- **`lpg`** is a low-pass gate, which makes a woody pluck of any sound.
- **`shimmer`** is a reverb that climbs an octave each time around, and **`stutter`** repeats a bit of the sound.
- **`fxbus`** sends a track with all of its effects to another one, also back again as feedback.
- **`lfo`, `env` and `bmod`** move the settings of these too, for some of them up to the speed of a sound.
- **`level`** fades a track with all that rings in it, and **`fxorder`** changes the order of the effects: `fxorder("haze:peaks")` filters the echoes too.

<!-- prettier-ignore -->
```js
keys: note("c4 eb4 g4 bb4").s("triangle").wow(.6).flutter(.3)
lead: note("c3 eb3 g3 bb3").s("sawtooth").grains(.5).grainpitch(12).grainjitter(1).shimmer(.4)
layers: n(irand(12).segment(4)).scale("C:minor").degradeBy(.6).s("triangle").gain(.5).looper(.85)
bells: s("bd*2, hh*8").glow(.6).glownote("<c3 eb3 g2 bb2>")
vowels: note("c2*5").s("sawtooth").peaks(1).peaksq(.7).peaksfreq("860 890 710 590 480").peaksspread(".8 2 2.8 .9 .8")
pad: note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("sawtooth").lpf(1200).sway(.5)
pluck: note("c3 eb3 g3 bb3").fast(2).s("sawtooth").lpg(.5)
dub: note("c3 ~ eb3 ~").s("sawtooth").lpf(1200).haze(.4).hazedecay(.7)
```

`effects.js` · [Manual](MANUAL.md#effects)

### Synths

- **`complex`** starts as a sine and gets brighter as you fold it, in the tradition of West Coast synths.
- **`dco`** has a ramp, a pulse and a sub from one oscillator, with hard sync.
- **`modal`, `string` and `sympathetic`** are struck and plucked: bars, bells and strings.
- **`glide`** slides from note to note.

<!-- prettier-ignore -->
```js
pluck: note("c3 eb3 g3 bb3").s("complex").warp(.45).foldbias(.3).decay(.4).sustain(0)
acid: note("c2 eb2 c3 g2").s("dco").glide("<0 .1>*4").lpf(400).lpq(12).lpenv(4)
bells: note("c4 g4 eb5 bb4").s("modal").structure(.6).damping(.6)
```

`synths.js` · [Manual](MANUAL.md#synths)

### Patterns

Ideas from modular synths for making notes and movement, with any sound:

- **`mutate`** lets a loop change a note at a time, as on a Turing Machine, and **`branch`** grows variations out of one that you wrote.
- **`lengths`** gives each note a length of its own, for rhythms without a grid.
- **`open`** opens a scale from its root to all of its notes.
- **`trail`** makes chords of the last notes of a melody, **`tie`** joins equal notes, and **`strum`** plays a chord as a hand does on a guitar.
- **`lorenz` and `rossler`** are LFOs that never go around the same way twice. `lfo` gets two random shapes, `steps` and `drift`.
- **`levelOf`** lets a track move another one, as an envelope follower does, and **`trigBy`** plays a note with each of its hits. They need the mixer.
- **`jam()`** is a track that you play on your keyboard, and that writes what you record into the code. It needs the mixer too.

<!-- prettier-ignore -->
```js
melody: n(irand(8).segment(8)).mutate(time.slow(8)).scale("C:minor").open(knob('melody.open', 5, 1, 7)).s("triangle")
choir: n(irand(10).segment(4)).scale("D:dorian").trail(3).tie().s("sawtooth").lpf(700).attack(.2).release(.5)
drums: s("white*8").decay(.05).sustain(0).gain("1 .3 .6 .3 1 .3 .8 .5")
pad: note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("sawtooth").lpf(levelOf('drums', 200, 4000, 'log'))
swarm: note("c2*16").s("sawtooth").lpf(lorenz.x.slow(2).rangex(200, 4000)).pan(lorenz.y.slow(2))
```

`patterns.js` · [Manual](MANUAL.md#patterns)

### Live input

`s('liveinput')` is your microphone or line input as a sound. Correct its pitch, from subtle to robotic, sing chords, or make a synth say what you say. Record a take in time with the pattern, and chop it like any sample. With `levelOf` and `pitchOf` of the patterns, your voice moves other sounds.

<!-- prettier-ignore -->
```js
lead: s("liveinput").tunescale("C:minor").tunespeed(.1)
choir: s("liveinput").note("<[c3,eb3,g3] [c3,f3,ab3]>")
robot: note("<[c3,eb3,g3] [c3,f3,ab3]>").s("supersaw").vocoder(20)
```

Turn it on with Alt+M in the mixer, and use headphones.

`live-input.js` · [Manual](MANUAL.md#live-input)

### And the small ones

- **Vim clipboard.** Yank in Strudel's Vim mode and paste anywhere, and the other way around. `vim-clipboard.js` · [Manual](MANUAL.md#vim-clipboard)
- **Theme.** A red cursor that is easy to find on stage, and a clearer active line. `theme.js` · [Manual](MANUAL.md#theme)
- **Strudel fixes.** Notes that sometimes went missing, tracks with a delay that went silent, and hydra visuals that got cropped. `strudel-fixes.js` · [Manual](MANUAL.md#strudel-fixes)

## More

- [src/prebake.ts](src/prebake.ts) is my own prebake: every feature, a steeper gain curve, which changes how loud every pattern is, and [less delay](MANUAL.md#latency), which asks more of the computer. [prebake.strudel](prebake.strudel) is the same in one file, to paste as it is.
- The [roadmap](ROADMAP.md) has what may come next, and the [changelog](CHANGELOG.md) what is new.
- [CONTRIBUTING.md](CONTRIBUTING.md) tells how to build and test this, and how to add a feature.

## AI use

Much of the code, tests and documentation here was written with Claude, Anthropic's AI model. I decide what gets built and how it should work, and I try the features in Strudel myself. Automated tests run on every push. Commits made with Claude usually name it as co-author.

## License

[AGPL-3.0-or-later](LICENSE), like Strudel itself. You can use, change and share this, also in your own prebake. If you publish a changed version, publish its source under the same license.

Parts of the grains and the shimmer come from [Beads](https://github.com/pichenettes/eurorack/tree/master/beads) by Emilie Gillet, under the MIT license. The resonators come from [Rings](https://github.com/pichenettes/eurorack/tree/master/rings), by the same author and under the same license. The notices are in the source of the [grains](src/effects/grain-parts.ts) and the [resonators](src/synths/resonator.ts), and in the built files.

Two others follow the circuits of open hardware by Winterbloom, without any of its files or code. The hardware is under the CERN-OHL-P v2 license:

- `brine` follows [Neptune](https://github.com/wntrblm/Neptune), © 2024 Winterbloom LLC, Alethea Katherine Flowers and Carson Walls.
- The hard sync and the sub of `dco` follow [Castor & Pollux](https://github.com/wntrblm/Castor_and_Pollux), © 2020 Winterbloom / Alethea Katherine Flowers. So does [its recipe](RECIPES.md#twin-oscillators).

Product names belong to their owners. This project isn't affiliated with or endorsed by any of them.
