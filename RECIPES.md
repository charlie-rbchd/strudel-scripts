# Recipes

Things to make with Strudel and these features together. The [manual](MANUAL.md) tells what each feature does.

## Paths on a grid

As on Make Noise's René, the notes are on a grid of 4 by 4, and a pattern of numbers says how to walk through it. Strudel's `pickOut` puts the two together:

```js
const cells = ["d3", "a3", "f3", "c4",
               "e4", "d4", "a4", "g3",
               "d3", "c4", "b3", "g4",
               "f4", "e4", "a3", "d5"]
const snake = "0 1 2 3 7 6 5 4 8 9 10 11 15 14 13 12"
const down = "0 4 8 12 13 9 5 1 2 6 10 14 15 11 7 3"
const spiral = "0 1 2 3 7 11 15 14 13 12 8 4 5 6 10 9"
// a knob chooses the path
walk: knob('walk.path', 0, 0, 2, 1).pick([snake, down, spiral]).slow(2).pickOut(cells).note().s("triangle")
// across and down, each at its own pace: a note plays when either of them moves
cross: "0 1 2 3".add.mix("0 4 8 12 8").pickOut(cells).note().s("triangle")
```

A `~` in the path is a rest. A path can also walk through a scale: `n(snake.slow(2)).scale("D:dorian").open(5)`, with [`open`](MANUAL.md#open).

## Drums that thin out

One knob takes hits away, the quiet ones first, until only the loudest are left. The accents decide which hits matter:

```js
const accents = "1 .3 .6 .3 .9 .3 .6 .4"
hats: s("white*8").decay(.05).sustain(0).velocity(accents)
  .mask(accents.gte(knob('hats.thin', 0, 0, 1)))
```

At 0 all of them play, at 0.5 four are left, and at 1 only the first one. The knob has to be in `mask`: inside the function of a `filterValues`, no notes play.

## One voice for all drums

After the DFAM by Moog: two oscillators, of which one bends the other, and noise, through a ladder filter. There is no kick or snare in it, as one turns into the other with the knobs. It uses the [mixer](MANUAL.md#performance-mixer) and [`master`](MANUAL.md#master-effects).

```js
// A drum voice after the Moog DFAM: two oscillators, noise and a ladder filter, played by 8 steps
// Hold Alt and press / for the keys. Alt+F plays the fill.
const bpm = 120
setcps(bpm/60/4)

// The sequencer: 8 steps, twice in a cycle. Pitches are in semitones.
const pitches = "0 0 7 0 -5 12 0 3".fast(2)
const velocities = "1 .3 .6 .4 .9 .3 .5 .7".fast(2)
const pitch = pitches.mul(knob('seq.pitch', 1, 0, 3))         // how far apart the steps are
const velocity = velocities.fmap(v => amount => 1 - (1 - v) * amount).appLeft(knob('seq.accents', 1, 0, 1))

const wave = name => knob(name, 0, 0, 1, 1).fmap(x => x > .5 ? 'square' : 'triangle')
const ratio = semitones => 2 ** (semitones / 12)

// VCO 1 can be heard, and bends the pitch of VCO 2
const freq1 = knob('vco1.freq', 19, -24, 48)                  // semitones above C1
const wave1 = wave('vco1.wave')                               // 0: triangle, 1: square
const eg1 = knob('vco1.eg', 12, 0, 48)                        // how far above its pitch it starts, in semitones
const fm = knob('vco1.fm', 3, 0, 12)                          // how much it bends VCO 2
const freq2 = knob('vco2.freq', 0, -24, 48)
const wave2 = wave('vco2.wave')
const eg2 = knob('vco2.eg', 24, 0, 48)
const fall = knob('vco2.decay', 0.08, 0.01, 2, 'log')         // of the pitch of both, in seconds

const level = (name, value) => knob(name, value, 0, 1).mul(2) // Strudel's synths are quiet

const decay = knob('vca.decay', 0.25, 0.01, 2, 'log')
const steps = decay.fmap(seconds => seconds * bpm / 60 * 4)   // how many steps that is

const drop = (control, eg) => x => x.env({ c: control, a: .001, d: fall, s: 0, dc: .6, depth: eg.fmap(v => ratio(v) - 1) })

const vco1 = note(pitch.add(freq1).add(24)).s(wave1)
  .apply(drop('s', eg1))
  .postgain(level('mix.vco1', 0.3))
const vco2 = note(pitch.add(freq2).add(24)).s(wave2)
  .fm(fm).fmwave(wave1).fmh(freq1.sub(freq2).fmap(ratio))
  .apply(drop('s', eg2)).apply(drop('fmh', eg1))
  .postgain(level('mix.vco2', 0.9))
const noise = pitch.fmap(() => ({ s: 'white' }))
  .postgain(level('mix.noise', 0.15))

dfam: stack(vco1, vco2, noise)
  .ftype('ladder')
  .lpf(knob('vcf.cutoff', 500, 20, 12000, 'log'))
  .lpq(knob('vcf.res', 8, 0, 30))
  .lpenv(knob('vcf.eg', 4, 0, 8).mul(velocity))               // octaves, less on quiet steps
  .lpdecay(knob('vcf.decay', 0.12, 0.01, 2, 'log')).lpsustain(0)
  .bmod({ b: 1, c: 'lpf', depth: knob('vcf.noise', 0.2, 0, .9) }) // noise shakes the cutoff
  .drive(knob('vca.drive', 1, 0, 4))
  .attack(knob('vca.attack', 0.001, 0.001, 0.1, 'log'))
  .decay(decay).sustain(0).clip(steps)                        // long hits ring over each other
  .velocity(velocity)
  .fill(x => x.ply("2 4").add(note("0 12")))

// what shakes the filter. It isn't heard itself.
shake: s("white").clip(1).dry(0).bus(1)

master(x => x.limit(-1))
```

[Scenes](MANUAL.md#scenes) can hold different drums, and a [morph](MANUAL.md#morphing) melts one into the other. Start each of these from the values in the code:

| Scene | What to change |
| --- | --- |
| Kick | `seq.pitch` 0, `vco1.fm` 0, `mix.vco1` 0, `mix.noise` .05, `vco2.eg` 36, `vco2.decay` .06, `vca.decay` .4, `vcf.noise` 0 |
| Metal | `vco1.freq` 31, `vco2.freq` 24, `vco1.fm` 6, `vco1.eg` and `vco2.eg` 0, `vcf.cutoff` 2500, `vcf.eg` 2, `vca.decay` .6 |
| Hat | `mix.vco1` 0, `mix.vco2` .1, `mix.noise` .8, `vco1.freq` and `vco2.freq` 48, `vco1.fm` 12, `vcf.cutoff` 9000, `vcf.eg` 1, `vcf.res` 4, `vca.decay` .05 |

- **The steps are in the code.** `seq.pitch` and `seq.accents` set how much of them you hear.
- **Long hits ring over each other,** where a DFAM has a single voice.
- **To take the noise off the filter,** turn `vcf.noise` down. Muting `shake` doesn't do it.
