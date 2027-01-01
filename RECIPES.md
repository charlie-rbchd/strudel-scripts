# Recipes

Patches to play with Strudel and these features together, most of them after a piece of hardware. Each recipe is a pattern to paste, with what its knobs do and where it differs from the real thing. The [manual](MANUAL.md) tells what each feature does by itself.

**Sequencers**

- [Snake](#snake): melodies that walk over a grid
- [Touch plates](#touch-plates): eight steps, each with its own pitch, strength and time
- [Drum map](#drum-map): drums with a knob for how busy they are
- [Trig conditions](#trig-conditions): steps that only play now and then
- [Maze](#maze): two random loops that change bit by bit

**Voices**

- [Krell patch](#krell-patch): a synth that plays itself
- [Twin oscillators](#twin-oscillators): two voices locked together, from a chorus to hard sync
- [Seasick plucks](#seasick-plucks): plucks in a moving delay
- [Struck drone](#struck-drone): a low voice that never stops, and its echoes

**Desks and tape**

- [Dub mixing desk](#dub-mixing-desk): single hits thrown into an echo
- [Scene crossfader](#scene-crossfader): a fader from one sound of everything to another
- [Tape and microsound](#tape-and-microsound): layers on a tape, and clouds out of them

All of them need the [mixer](MANUAL.md#performance-mixer) for their knobs. Hold Alt and press / to see the keys.

Product names belong to their owners. This project isn't affiliated with or endorsed by any of them.

## Snake

After the Make Noise René. The notes are on a grid of 4 by 4, and a pattern of numbers says how to walk through it. Strudel's `pickOut` puts the two together:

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

## Touch plates

After the Make Noise 0-Ctrl. Three rows of eight knobs: the pitch of each step, its strength, and its time. The last row is what sets it apart, as each step lasts as long as you like, with [`lengths`](MANUAL.md#lengths). And under each step is a plate to touch, which is a [button](MANUAL.md#buttons) here:

```js
setcps(.5)
// a row for each kind of knob, and a column for each step
const pitches   = [0, 3, 7, 2, 10, 5, 12, 7]
const strengths = [1, .4, .7, .3, .9, .5, 1, .6]
const times     = [.25, .125, .125, .5, .25, .125, .375, .25]

// the plates: while you hold one, the sequence stays on its step
const plates = pitches.map((_, i) => knob('plate.' + (i + 1), 0, 0, 1, 1))
const held = plates.reduce((held, plate, i) => held.fmap(h => on => on > .5 ? i : h).appLeft(plate), pure(-1))
const step = "0 1 2 3 4 5 6 7".fmap(i => h => h < 0 ? i : h).appLeft(held)

// from even steps, at 0, through the times as they are, at 1, to twice as uneven
const uneven = knob('touch.time', 1, 0, 2)
const lengths = step.pickOut(times).fmap(t => k => .2 * (t / .2) ** k).appLeft(uneven)

touch: n(step.pickOut(pitches)).velocity(step.pickOut(strengths)).lengths(lengths)
  .scale("C2:minor")
  .s("dco").dcosub(.5).warp(.2).lpf(2500)
  .lpg(knob('touch.ring', .4, 0, 1))
```

- **To play the plates,** give them [numbers](MANUAL.md#knobs) from 1 to 8 and switch to momentary [mode](MANUAL.md#modes). Then Alt+K and a digit holds the sequence on that step, with its pitch, its strength and its time.
- **`touch.time`** isn't on the real one: it goes from even steps to very uneven ones. The rows are in the code, as 24 knobs would fill the dock.
- **Strength** makes a step louder and brighter, and lets it ring longer, as the [low-pass gate](MANUAL.md#low-pass-gate) follows it.
- **A plate waits for the note that plays,** and doesn't feel how hard you press. When you let go, the sequence is where it would have been without you.

## Drum map

After the Mutable Instruments Grids. Every drum has all of its steps, each with its own weight. A knob for each drum says how many you hear, the heaviest first, and another one moves all three from one groove to the other:

```js
setcps(.5)
const map = knob('drums.map', 0, 0, 1)
const chaos = knob('drums.chaos', 0, 0, 1)

// the weights of the steps on both ends of the map
const drum = (name, density, from, to) => x => {
  const weights = from.mul(map.fmap(m => 1 - m)).add(to.mul(map))
  const amount = knob(name + '.density', density, 0, 1).add(rand.segment(1).range(-.5, .5).mul(chaos))
  return x.struct("x*16").velocity(weights.range(.3, 1)).mask(weights.gt(amount.fmap(d => 1 - d)))
}
kick: s("sbd").decay(.3).gain(.7).apply(drum('kick', .3,
  "1 .1 .2 .4 .3 .1 .6 .1 .9 .1 .5 .2 .3 .1 .4 .2",
  "1 .1 .2 .8 .1 .2 .9 .1 .3 .1 .7 .2 .8 .1 .4 .3"))
snare: s("white").decay(.12).sustain(0).lpf(5000).gain(1).apply(drum('snare', .3,
  "0 .1 .2 .1 1 .1 .3 .4 .1 .3 .2 .1 .9 .2 .4 .5",
  "0 .2 .1 .3 .9 .1 .2 .6 .2 .5 .8 .1 .3 .7 .1 1"))
hats: s("white").decay(.04).sustain(0).hpf(7000).gain(.7).apply(drum('hats', .6,
  "1 .3 .7 .2 .9 .3 .8 .4 1 .3 .7 .2 .9 .5 .8 .6",
  "1 .6 .3 .9 .5 .2 .8 .4 .3 .9 .6 .2 1 .4 .7 .5"))
```

- **To play it,** turn the `density` knobs. At 0 a drum is silent, and at 1 it plays every step.
- **`drums.chaos`** makes each cycle a bit busier or emptier than the one before.
- **Another map:** The original has 25 grooves, on a square. Here there are two, which are yours to write.

## Trig conditions

On Elektron grooveboxes, a step can have a condition, so that a short pattern doesn't repeat itself. Strudel can say all of these too:

```js
setcps(.5)
kick: s("sbd").decay(.3).gain(.7).struct("x ~ ~ ~ x ~ <~ x> <~ ~ ~ x>") // 2:2 on the 7th step, and 4:4 on the 8th
snare: s("white").decay(.12).sustain(0).lpf(5000).gain(1).struct("~ ~ x ~ ~ ~ x ~")
  .fillAdd(s("white*16").decay(.06).sustain(0).velocity(saw).gain(.6)) // a roll, only in a fill
// two tracks that share their luck: where one plays, the other doesn't
const luck = knob('luck.high', .4, 0, 1)
high: note("<c4 eb4 g4 bb4>*8").s("complex").warp(.2).lpg(.3).undegradeBy(luck.fmap(x => 1 - x))
low: note("c2*8").s("complex").warp(.4).lpg(.3).gain(1).degradeBy(luck)
```

| Condition | In Strudel |
| --- | --- |
| `1:2`, `2:2`, `3:4` | `<x ~>`, `<~ x>`, `<~ ~ x ~>` in place of the step |
| `50%` | `x?` for a step, or `x?0.3` to leave it out 30% of the time. `degradeBy(.3)` does that for all steps. |
| `FILL` | [`.fillAdd(...)`](MANUAL.md#fills) for steps that are only in a fill |
| not `FILL` | `.fill(silence)` for a track that stops in a fill |
| `NEI` | the same `degradeBy(.5)` on both tracks, as they get the same luck at the same moment |
| not `NEI` | `undegradeBy(.5)` on the other one. The two numbers add up to 1, so `degradeBy(.3)` goes with `undegradeBy(.7)`. |
| `1ST` | `<x ~!15>`, which comes back every 16 cycles |

- **`PRE`,** which looks at the step before, has no short form. Put the steps that belong together in one: `[x x]?`.
- **For a track that listens to what another one really plays,** there is [`trigBy`](MANUAL.md#trigs-from-other-sounds).

## Maze

After the Moog Labyrinth. Two loops of random notes, of different lengths. Corrupt changes them bit by bit, first the notes and then the rhythm too, and the second loop also folds the sound of the first:

```js
setcps(.5)
// a loop of random values, and one of steps that are on or off, which only changes when corrupt is above 2
const values = (steps, seed, corrupt) => rand.late(seed).segment(steps).mutate(corrupt).fast(8 / steps)
const gates = (steps, seed, corrupt, density) => values(steps, seed + 50, corrupt.sub(2)).lt(density)

// a button for each step of the first loop, which turns a hit into a rest, and a rest into a hit
const flips = fastcat(...Array.from({ length: 8 }, (_, i) => knob('flip.' + (i + 1), 0, 0, 1, 1)))
const flip = gates => gates.fmap(on => f => on !== f > .5).appLeft(flips)

const corrupt1 = knob('maze.corrupt', 0, 0, 8)
const corrupt2 = knob('folds.corrupt', 0, 0, 8)
const one = values(8, 0, corrupt1)
const two = values(5, 200, corrupt2)

maze: n(one.mul(knob('maze.range', 9, 0, 21))).mask(flip(gates(8, 0, corrupt1, knob('maze.density', .7, 0, 1))))
  .scale("C2:minor:pentatonic")
  .s("complex").cross(.2).crossratio(1.5).lpg(.35)
  .warp(two.mul(knob('maze.fold', .6, 0, 1)))
folds: n(two.mul(knob('folds.range', 7, 0, 21))).mask(gates(5, 200, corrupt2, knob('folds.density', .6, 0, 1)))
  .scale("C4:minor:pentatonic")
  .s("complex").warp(.15).lpg(.5).gain(.6)
```

- **Another loop** is another seed, the second number of `values` and `gates`. The first one is its length.
- **Corrupt is how far a loop has changed,** and not how likely it is to change. So it stands still when you leave the knob alone, and turning it back brings the first loop back. To let it wander, use `const corrupt1 = time.slow(4)`.
- **Bit Flip** is a [button](MANUAL.md#buttons) for each step here, so you choose which one. On the original, it is the one that plays.

## Krell patch

After the patch by Todd Barton: a voice that plays itself. Each note rises and falls in its own time, and when it ends, it sets off the next one, with another pitch, another color and another length. So it never settles into a rhythm. That is what [`lengths`](MANUAL.md#lengths) does:

```js
setcps(1) // so that lengths are in seconds, as attack and decay are
const long = rand.pow(2).mul(knob('krell.slow', 4, .3, 12)).add(.1)
const rise = knob('krell.rise', .3, .01, .9)

krell: n(irand(15).late(9)).lengths(long).scale("C2:whole:tone")
  .s("complex")
  .attack(long.mul(rise)).decay(long.mul(rise.fmap(x => 1 - x))).sustain(0)
  .warp(lorenz.x.slow(5).range(0, knob('krell.fold', .6, 0, 1)))
  .cross(lorenz.y.slow(5).range(0, .5)).crossratio(1.41)
  .pan(lorenz.z.slow(5).range(.2, .8))
  .haze(.35).hazetime(.4).hazedensity(.7).hazedecay(.7)
master(x => x.limit(-1))
```

- **`krell.slow`** is how long the longest notes are, in seconds. Most are much shorter.
- **`krell.rise`** goes from plucks to notes that swell and stop.
- **It isn't really chance.** The same cycle always plays the same, so it starts the same way each time. For another one, change the number in `late(9)`.

## Twin oscillators

After the Winterbloom Castor & Pollux. Two oscillators with the sound of a Juno, of which the second follows the first. One knob chooses what they do together: a chorus, an LFO on the width of their pulse or on their pitch, or hard sync.

```js
setcps(100/60/4)
const cv = note("<[c2 c3 g2 eb3 c2 bb2 g2 c3] [ab1 ab2 eb2 c3 bb1 bb2 f2 d3]>")

// 0: chorus, 1: LFO on the width, 2: LFO on the pitch, 3: hard sync
const mode = knob('twins.mode', 0, 0, 3, 1)
const byMode = (...values) => mode.fmap(m => reify(values[Math.round(m)])).innerJoin()

// how deep the chorus is, or how fast the LFO is, up to 6 Hz
const lfo = knob('twins.lfo', .3, 0, 1)
const fast = lfo.mul(6).add(.01)
const rate = byMode(.2, fast, fast, .2)
// from only the first, through both, to only the second
const crossfade = knob('twins.crossfade', .5, 0, 1)

const twin = (name, chorus) => x => {
  const width = knob(name + '.width', .4, 0, 1) // of the pulse, or how far the LFO goes
  const still = width.fmap(w => 2 * w - 1)
  return x.s("dco").clip(.9).adsr(".005:.2:.7:.15")
    .pw(byMode(still, 0, 0, still)).pwrate(rate).pwsweep(byMode(0, width.mul(1.88), 0, 0))
    .lfo({ c: 's', r: rate, depth: byMode(chorus, 0, width.mul(.07), 0) })
    .dcoramp(knob(name + '.ramp', .8, 0, 1))
    .dcopulse(knob(name + '.pulse', .4, 0, 1))
    .dcosub(knob(name + '.sub', .3, 0, 1))
}
const pitch = knob('second.pitch', .2, -12, 12) // in semitones. In hard sync, it only moves the color.
twins: stack(
  cv.apply(twin('first', 0)).postgain(crossfade.fmap(x => Math.cos(x * Math.PI / 2))),
  cv.add(note(byMode(pitch, pitch, pitch, 0))).apply(twin('second', lfo.mul(.02)))
    .warp(byMode(0, 0, 0, pitch.fmap(p => (p + 12) / 24)))
    .postgain(crossfade.fmap(x => Math.sin(x * Math.PI / 2))),
).lpf(knob('twins.lpf', 3000, 100, 18000, 'log')).gain(.6)
```

- **The filter is an extra,** as the original has none.
- **The second always follows the first.** For a line of its own, give it another pattern than `cv`.
- **For chords,** make `cv` one: `note("<[c3,eb3,g3] [ab2,c3,eb3]>")`.

## Seasick plucks

After the Make Noise STO and Bruxa. A plain oscillator with a bit of shape, plucked by a low-pass gate, into a delay that never stands still. One slow voltage moves the time and the filter of the delay together:

```js
setcps(1)
const drift = tri.range(-1, 1).slow(10.7)
const arpeggio = note("c3 e3 g3 b3 d4 g4").velocity("1 .7 .8 .75 .85 .7")
// random notes of the same chord, higher: a loop of 4 cycles that changes bit by bit
const melody = irand(6).segment(3).pickOut(['c4', 'e4', 'g4', 'b4', 'd5', 'g5']).note()
  .degradeBy(knob('melody.rests', .45, 0, 1))
  .fast(4).mutate(time.slow(8)).slow(4)
  .velocity(.8)

plucks: stack(arpeggio, melody).s("complex")
  .warp(knob('plucks.shape', .22, 0, 1)).foldbias(.25).selfmod(.12)
  .complexsub(knob('plucks.sub', .15, 0, 1))
  .lpg(knob('plucks.ring', .5, 0, 1))
  .haze(knob('delay.blend', .6, 0, 1))
  .hazetime(drift.mul(knob('drift.time', .012, 0, .1)).add(knob('delay.time', .333, .01, 1)))
  .hazefilter(drift.mul(knob('drift.filter', .07, 0, .3)).add(knob('delay.filter', .36, 0, 1)))
  .hazedecay(knob('delay.decay', .72, 0, 1))
  .hazedegrade(.5).hazedensity(.22).hazeq(.3)
  .wow(.7).flutter(.5)
```

- **`drift.time`** bends the pitch of the echoes. A little is a worn tape, and a lot is seasick.
- **`delay.decay`** above .9 lets the chord pile up.

## Struck drone

After the Make Noise Strega. The other way to play the same kind of delay: one low voice that never stops. It is struck in an uneven rhythm, which only opens its folds, and those openings are what the delay repeats:

```js
setcps(.4)
const drift = lorenz.x.range(-1, 1).slow(6)

drone: note("<[c2@3 c2@5] [c2@6 c2@2] [g1@5 g1@3] [eb2@3 eb2@3 eb2@2]>").s("complex")
  .attack(.2).release(.5).clip(1.05)
  .warp(knob('voice.fold', .1, 0, 1)).foldbias(.4)
  .warpattack(.02).warpenv(knob('strike.depth', .6, 0, 1)).warpdecay(knob('strike.length', .18, .02, 1))
  .cross(knob('voice.cross', .25, 0, 1)).crossratio(1.01).crossfold(.2).complexsub(.2)
  .haze(knob('haze.blend', .6, 0, 1))
  .hazetime(drift.mul(.008).add(knob('haze.time', .1875, .01, 1)))
  .hazefilter(drift.mul(.1).add(knob('haze.filter', .42, 0, 1)))
  .hazedecay(knob('haze.decay', .85, 0, 1))
  .hazedegrade(.45).hazeself(knob('haze.self', .3, 0, 1))
  .hazedensity(.12).hazeq(.45).hazewidth(.15)
```

- **`strike.depth`** goes from a plain drone to a clear cascade.
- **`strike.length`** is short for separate echoes, and long for swells that melt into each other.
- **`haze.filter`** hides the cascade when it is low, as that is all in the highs.
- **There is nothing to touch.** On the original, your fingers are part of the circuit. Here, `haze.self` makes it unruly.

## Dub mixing desk

The mix is the instrument: everything runs, and you throw single hits into one long echo. Each track has a button that sends it there, by a [cable](MANUAL.md#cables):

```js
setcps(70/60/2)
const send = name => x => x
  .fxbus(1).fxbgain(knob(name + '.send', 0, 0, 1, 1))
  .level(knob(name + '.fader', 1, 0, 1))

kick: s("sbd*2").decay(.3).gain(.7).apply(send('kick'))
snare: s("~ white").decay(.15).sustain(0).lpf(4000).gain(1).apply(send('snare'))
hats: s("[~ white]*4").decay(.04).sustain(0).hpf(7000).gain(.5).apply(send('hats'))
bass: note("<[c2 ~ c2 eb2] [g1 ~ bb1 ~]>").s("dco").dcosub(.6).lpf(400).apply(send('bass'))
chords: note("<[c4,eb4,g4] [bb3,d4,g4]>").struct("[~ x]*2").s("dco").lpf(1400).decay(.12).sustain(0).gain(.6).apply(send('chords'))

echo: s("bus:1").attack(.01).gain(1).haze(1).hazedensity(.1).hazedegrade(.4)
  .hazetime(knob('echo.time', 3/8, 1/16, 1))
  .hazedecay(knob('echo.feedback', .75, 0, 1))
  .hazefilter(knob('echo.filter', .45, 0, 1))
  .level(knob('echo.fader', 1, 0, 1))

master(x => x.limit(-1))
```

- **To throw a hit,** give the `send` buttons a [number](MANUAL.md#knobs), and hold one in momentary [mode](MANUAL.md#modes).
- **The sends come before the faders.** So with its fader down, a track is only heard as echoes. A mute silences both.
- **Turn `echo.feedback` up to 1** and the echo goes on by itself. Then play `echo.time` and `echo.filter`, and bring it back down before the next verse.

## Scene crossfader

The fader of the Elektron Octatrack goes from one scene to another, and moves any number of settings on all tracks at once. The mixer has [the same](MANUAL.md#crossfader), so all that the code needs is a knob on everything that should move:

```js
setcps(.5)
kick: s("sbd*4").decay(.3).gain(.7).level(knob('kick.level', 1, 0, 1))
hats: s("white*16").decay(.04).sustain(0).hpf(6000).velocity("[1 .4 .7 .4]*4").gain(.5)
  .grains(knob('hats.grains', 0, 0, 1)).graindensity(24).grainsize(.2).grainpitch(-12).grainjitter(1)
bass: note("c2 c2 [~ c3] eb2 c2 c2 [~ g2] bb1").s("sawtooth")
  .peaks(1).peakstype("lp").peaksfreq(knob('bass.freq', 300, 100, 5000, 'log')).peaksspread(knob('bass.spread', 1, 0, 5))
  .haze(knob('bass.haze', 0, 0, 1))
pad: note("<[c4,eb4,g4] [bb3,d4,f4]>").s("dco").attack(.2).release(.4).lpf(1500)
  .sway(.5).shimmer(knob('pad.shimmer', 0, 0, 1)).level(knob('pad.level', .3, 0, 1))
master(x => x.djf(knob('master.djf', .5, 0, 1)).limit(-1))
```

1. **Store the groove as it is** in scene 1: Alt+Q, Shift and 1.
2. **Turn it into something else,** such as a cloud without a kick: `kick.level` to 0, and `hats.grains`, `bass.freq`, `bass.haze`, `pad.shimmer` and `pad.level` up. Store that in scene 2, and go back to 1.
3. **Put up the fader:** hold Alt+W, press - until it says "by hand", and then 2. Drag it, or use - and =.

- **All knobs that differ move,** where the original only moves the ones that you locked in a scene. To leave one out, give it the same value in both.
- **Mutes change at the ends.** That is why the kick has a `level`, to fade it.

## Tape and microsound

After the Make Noise Tape & Microsound Music Machine, a whole system around a tape. It records in layers and plays small pieces of them, a filter with two peaks colors that, and a delay repeats it. Something random moves the filter. It has no oscillator, so any sound will do:

```js
setcps(.5)
tape: n(irand(10).segment(4)).scale("D3:minor:pentatonic").degradeBy(.3)
  .s("complex").warp(rand.range(.1, .5)).lpg(.5).gain(.9)
  // the tape: the layers, and the pieces out of them
  .looper(knob('tape.sos', .85, 0, 1)).looptime(4).looplevel(knob('tape.level', .4, 0, 1))
  .looprec(knob('tape.record', 1, 0, 1, 1)).loopwear(knob('tape.wear', .1, 0, 1))
  .grains(knob('cloud.blend', .6, 0, 1))
  .graindensity(knob('cloud.morph', 12, 1, 64, 'log'))
  .grainsize(knob('cloud.size', .4, -1.5, 1.5)) // to the left, they play backwards
  .grainseek(rand.mul(knob('cloud.scatter', .1, 0, 1)).add(knob('cloud.slide', .2, 0, 1)).perGrain())
  .grainpitch("0 0 12 0 -12".perGrain())
  // the filter, which moves at random
  .peaks(knob('filter.blend', .5, 0, 1)).peakswidth(.6)
  .peaksfreq(knob('filter.freq', 900, 100, 8000, 'log')).lfo({ shape: 'drift', rate: knob('filter.drift', .5, .05, 8, 'log'), depth: .7 })
  // the delay
  .haze(knob('delay.mix', .35, 0, 1)).hazetime(knob('delay.time', .25, .01, 1))
  .hazedecay(knob('delay.repeats', .6, 0, 1)).hazedensity(knob('delay.halo', .4, 0, 1)).hazewidth(.2)
  // the motor of the tape, and the filter after it
  .tapespeed(knob('tape.speed', 1, -2, 2, .5)).fxorder("looper:tapespeed:peaks")
master(x => x.limit(-1))
```

- **Let it fill up first,** for a few times around the loop. Then turn `tape.record` off, and `cloud.slide` moves through what is there.
- **To use your voice,** begin the track with `s("liveinput")` instead, and record it in time as with [a looper pedal](MANUAL.md#recording-a-loop).
- **To keep what is on the tape,** give it a name with [`loopreel`](MANUAL.md#reels). That also goes to a real Morphagene and back.
- **`tape.speed`** plays all of the tape slower, faster or backwards, in [pieces of a cycle](MANUAL.md#tape-speed). On the original, it slides freely.
