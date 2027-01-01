import type { Docs } from '../shared/reference'
import { ALIASES, LISTS } from './running'

const DOCS: Docs = {
  glow: {
    text: 'Lets the sound strike something that rings: a bar, a string or a chord. So drums play notes.',
    args: { amount: ['from 0 (only the sound) to 1 (only what rings)'] },
    example: 's("bd*2, hh*8").glow(.6).glownote("<c3 eb3 g2 bb2>")',
  },
  glownote: {
    text: 'The note that `glow` rings at, or up to four of them, as in `"c3:eb3:g3"`.',
    args: { note: ['a name or a MIDI number', 'c3', 'string | number | Pattern'] },
    example: 's("hh*8").glow(.9).glowmodel("sympathetic").glownote("<c3:eb3:g3 ab2:c3:eb3>")',
  },
  glowmodel: {
    text: 'What is struck by `glow`: `"modal"` for bars, plates and bells, `"string"`, or `"sympathetic"` for a string with seven others that ring along.',
    args: { model: ['"modal", "string" or "sympathetic"', 'modal', 'string | Pattern'] },
    example: 's("bd*2, ~ sd").glow(.7).glowmodel("string").glownote("<c2 c2 eb2 g1>")',
  },
  glowstructure: {
    text: 'What the thing that rings in `glow` is made of, as `structure` for the synth of that name. Unless you set it, it is what suits the model.',
    args: { amount: ['from 0 to 1'] },
    example: 's("bd*2, ~ sd").glow(.7).glowmodel("string").glowstructure(.1).glownote("<c2 c2 eb2 g1>")',
  },
  glowbrightness: {
    text: 'How bright `glow` is: from wood and nylon to glass and steel.',
    args: { amount: ['from 0 to 1', 0.5] },
    example: 's("bd*2, hh*8").glow(.6).glowbrightness("<.2 .5 .8>")',
  },
  glowdamping: {
    text: 'How long `glow` rings, and higher is longer: from about 0.2 to 15 seconds.',
    args: { amount: ['from 0 to 1', 0.5] },
    example: 's("bd*2, hh*8").glow(.6).glowdamping("<.2 .5 .8>")',
  },
  glowposition: {
    text: 'Where `glow` is struck: hollow in the middle, at 0.5, and thin near the ends. Unless you set it, it is what suits the model.',
    args: { place: ['from 0 to 1'] },
    example: 's("hh*8").glow(.8).glowmodel("string").glowposition("<.1 .3 .5>")',
  },
  peaks: {
    text: 'A stereo filter with two peaks on each side, which you can pull apart, up to vowels.',
    args: { amount: ['from 0 (only the sound) to 1 (only the filter)'] },
    example: 'note("c2*4").s("sawtooth").peaks(1).peaksfreq("<400 800 1600>").peaksq(.7)',
  },
  peaksfreq: {
    text: 'The frequency halfway between the two peaks of `peaks`.',
    args: { frequency: ['in Hz, from 20 to 20000', 800] },
    example: 'note("c2*4").s("sawtooth").peaks(1).peaksfreq(sine.rangex(200, 4000).slow(4))',
  },
  peaksspread: {
    text: 'How far the two peaks of `peaks` are from each other. At 0 they are one.',
    args: { octaves: ['from 0 to 8', 1] },
    example:
      'note("c2*5").s("sawtooth").peaks(1).peaksq(.7).peaksfreq("860 890 710 590 480").peaksspread(".8 2 2.8 .9 .8")',
  },
  peakswidth: {
    text: 'How different left and right are in `peaks`. The peaks get closer on the left and move further apart on the right.',
    args: { amount: ['from 0 to 1', 0] },
    example: 's("white*8").decay(.15).sustain(0).peaks(1).peaksq(.8).peakswidth(.6)',
  },
  peaksq: {
    text: 'The resonance of `peaks`: from a soft color to peaks that ring.',
    args: { amount: ['from 0 to 1', 0.5] },
    example: 'note("c2*4").s("sawtooth").peaks(1).peaksq("<.2 .5 .8>")',
  },
  peakstype: {
    text: 'What else gets through `peaks`: `"bp"` for what is between the peaks, `"lp"` for all that is below too, `"hp"` for all that is above, or `"smile"` for what is below and above, but not between.',
    args: { type: ['"bp", "lp", "hp" or "smile"', 'bp', 'string | Pattern'] },
    example: 'note("c2*4").s("sawtooth").peaks(1).peakstype("<bp lp hp smile>")',
  },
  diode: {
    text: 'A dirty filter made of diodes, which sings by itself and can fall apart. A short click makes it ring, as a kick.',
    args: { amount: ['from 0 (only the sound) to 1 (only the filter)'] },
    example: 's("square*4").freq(1).decay(.01).sustain(0).diode(1).diodefreq(50).diodeq(.73)',
  },
  diodefreq: {
    text: 'The frequency of `diode`, which is also the pitch that it rings at.',
    args: { frequency: ['in Hz, from 10 to 18000', 800] },
    example: 'note("c2*4").s("sawtooth").diode(1).diodeq(.6).diodefreq(sine.rangex(100, 3000).slow(4))',
  },
  diodeq: {
    text: 'The resonance of `diode`. It rings longer and longer up to about 0.75, and from there it sings by itself.',
    args: { amount: ['from 0 to 1', 0.5] },
    example: 's("square*4").freq(1).decay(.01).sustain(0).diode(1).diodefreq(50).diodeq("<.6 .7 .73 .75>")',
  },
  diodesalt: {
    text: 'Lets the sound of `diode` shake its own frequency: from grit to chaos, and more so with a high `diodeq`.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("c2*4").s("sawtooth").diode(1).diodeq(.7).diodesalt("<0 .1 .3 1>")',
  },
  diodelp: {
    text: 'How loud the sound goes into `diode`, which takes away what is above its frequency. Softer is cleaner, and lets it ring more.',
    args: { level: ['from 0 to 3', 1] },
    example: 'note("c2*4").s("sawtooth").diode(1).diodeq(.7).diodelp("<.3 1 3>")',
  },
  diodehp: {
    text: 'The same for a second way in, which takes away what is below its frequency instead.',
    args: { level: ['from 0 to 3', 0] },
    example: 's("white*8").decay(.1).sustain(0).diode(1).diodelp(0).diodehp(1).diodefreq("<500 2000>")',
  },
  sway: {
    text: 'From a chorus to a vibrato: a copy of the sound whose pitch goes up and down.',
    args: { amount: ['0 is only the sound, 0.5 the fullest chorus, and 1 only the copy, which is a vibrato'] },
    example: 'note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("sawtooth").lpf(1200).sway(.5)',
  },
  swayrate: {
    text: 'How many times a second `sway` goes up and down.',
    args: { frequency: ['in Hz, from 0.05 to 10', 0.5] },
    example: 'note("c4 eb4 g4 bb4").s("triangle").sway(1).swayrate(6).swaydepth(30)',
  },
  swaydepth: {
    text: "How far `sway` bends the pitch each way. A slow one can't go as far.",
    args: { cents: ['from 0 to 100', 8] },
    example: 'note("c4 eb4 g4 bb4").s("triangle").sway(1).swayrate(6).swaydepth("<10 30 60>")',
  },
  swaywidth: {
    text: 'How different left and right are in `sway`. At 1 they move in opposite directions, and at 0 together.',
    args: { amount: ['from 0 to 1', 1] },
    example: 'note("<c3 ab2>").s("sawtooth").sway(.5).swaywidth("<0 1>")',
  },
  grains: {
    text: 'Records the sound all the time, and plays many short pieces of it at once: a cloud or a rhythm.',
    args: { amount: ['from 0 (only the sound) to 1 (only the grains)'] },
    example: 'note("c3 eb3 g3 bb3").s("sawtooth").lpf(2000).grains(.5).grainpitch(12).grainjitter(1)',
  },
  graindensity: {
    text: 'How many `grains` there are in a cycle.',
    args: { count: ['from 0 to 256', 16] },
    example: 'note("c3 eb3 g3 bb3").s("sawtooth").grains(.7).graindensity("<8 32 128>")',
  },
  grainjitter: {
    text: 'How irregular the `grains` are: from on the beat to random.',
    args: { amount: ['from 0 to 1', 0] },
    example: 's("bd*2, hh*8").grains(.6).grainsize(.06).graindelay(.25).grainjitter("<0 1>")',
  },
  graindelay: {
    text: 'How long ago the `grains` play from, up to 40 seconds.',
    args: { cycles: ['0 is now', 0] },
    example: 's("bd*2, hh*8").grains(.6).grainsize(.06).grainshape(0).graindelay("<.25 .5>")',
  },
  grainsize: {
    text: 'How long the `grains` are, up to 4 seconds. Below 0, they play backwards.',
    args: { cycles: ['such as .5, or -.5 for backwards', 0.25] },
    example: 'note("c3 eb3 g3 bb3").s("sawtooth").grains(.7).graindelay(.5).grainsize("<.1 .4 -.4>")',
  },
  grainpitch: {
    text: 'How much higher the `grains` play.',
    args: { semitones: ['from -48 to 48', 0] },
    example: 'note("c3 eb3 g3 bb3").s("sawtooth").lpf(2000).grains(.7).grainpitch("0 7 12".perGrain())',
  },
  grainshape: {
    text: 'How each of the `grains` starts and ends: from even, through a sharp attack and a bell, to a slow attack that ends at once.',
    args: { shape: ['from 0 to 1, where 0.5 is a bell', 0.5] },
    example: 's("bd*2, hh*8").grains(.6).grainsize(.06).graindelay(.25).grainshape("<0 .3 1>")',
  },
  grainfeedback: {
    text: 'How much of the `grains` is recorded again. With `grainpitch`, they climb each time around.',
    args: { amount: ['from 0 to 1', 0] },
    example:
      's("bd*2, hh*8").grains(.5).grainsize(.0625).grainshape(0).graindelay(.1875).grainfeedback(.6).grainpitch(12)',
  },
  grainfreeze: {
    text: 'Stops the recording, so that the `grains` go on with what is there.',
    args: { freeze: ['1 to freeze, 0 to record', 0] },
    example: 'note("c3 eb3 g3 bb3").s("sawtooth").grains(.8).grainjitter(1).grainfreeze("<0 1 1 1>")',
  },
  grainseek: {
    text: 'Where the `grains` play from in a loop of `looper`, instead of `graindelay`.',
    args: { place: ['from 0, where the loop starts, to 1'] },
    example:
      'n(irand(8).segment(2)).scale("C:minor").s("sawtooth").looper(.8).grains(.8).grainseek("0 .5 .25 .75".perGrain())',
  },
  loopwear: {
    text: 'How fast the sound of a `looper` or of frozen `grains` wears out each time around.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.5).looper(.95).loopwear(.4)',
  },
  perGrain: {
    text: 'Gives each grain a value of its own, rather than each note. It goes at the end of a pattern for `graindelay`, `grainseek`, `grainsize`, `grainpitch` or `grainshape`.',
    example:
      'note("c3 eb3 g3 bb3").s("sawtooth").grains(.7).grainsize(rand.range(.1, .4).perGrain()).grainpitch("0 7 12".perGrain())',
  },
  looper: {
    text: 'A loop that everything new is added to, so that a track builds up out of its own past.',
    args: { amount: ['how much of the old sound stays each time around, from 0 to 1, where everything piles up'] },
    example: 'n(irand(12).segment(4)).scale("C:minor").degradeBy(.6).s("triangle").gain(.5).looper(.85)',
  },
  looptime: {
    text: 'How long the loop of `looper` is, up to about 40 seconds. A longer one is halved until it fits.',
    args: { cycles: ['such as 2', 4] },
    example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(.7).looptime(2)',
  },
  looplevel: {
    text: "How loud you hear the loop of `looper` next to what is new. It doesn't change what stays in it.",
    args: { level: ['from 0 to 2', 1] },
    example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(.8).looplevel("<1 .3>")',
  },
  looprecord: {
    text: "Whether `looper` adds what is new to its loop. When it doesn't, the loop plays on as it is.",
    args: { record: ['1 to record, 0 to only play', 1] },
    example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(1).looprecord("<1 0!3>")',
  },
  looprounds: {
    text: 'How many times around `looper` records before it stops by itself.',
    args: { count: ['0 for as long as it is on', 0] },
    example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(1).looprounds(2)',
  },
  loopclear: {
    text: 'Empties the loop of `looper` at once, each time that it gets to 1.',
    args: { clear: ['1 to empty it', 0] },
    example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(1).loopclear("<1 0!7>")',
  },
  loopreel: {
    text: 'A name for the loop of `looper`. It is then kept in your browser for all patterns, and is a sound with that name too.',
    args: { name: ['such as "pads"', undefined, 'string | Pattern'] },
    example: 'n(irand(12).segment(4)).scale("C:minor").s("triangle").gain(.4).looper(.9).loopreel("pads")',
  },
  haze: {
    text: 'Echoes that blur into a room, and get darker and dirtier each time around, up to a drone.',
    args: { amount: ['from 0 (only the sound) to 1 (only the echoes)'] },
    example: 'note("c3 ~ eb3 ~").s("sawtooth").lpf(1200).haze(".4:.1875:.7")',
  },
  hazetime: {
    text: 'The time between the echoes of `haze`, or the size of the room. Up to about 5 seconds.',
    args: { cycles: ['from 0 to 8', 0.1875] },
    example: 'note("c3 ~ eb3 ~").s("sawtooth").lpf(1200).haze(.4).hazetime("<.1875 .25>")',
  },
  hazedecay: {
    text: 'How much of `haze` is left after each time around. From about 0.95, it goes on forever.',
    args: { amount: ['from 0 to 1', 0.5] },
    example: 'note("c3 ~ eb3 ~").s("sawtooth").lpf(1200).haze(.4).hazedecay("<.3 .8>")',
  },
  hazedensity: {
    text: 'How many echoes `haze` has: one on each side at 0, then more in rhythm. From about 0.4 they blur, and at 1 they are a room.',
    args: { amount: ['from 0 to 1', 0.3] },
    example: 'note("c4 eb4 g4 bb4").s("triangle").haze(.5).hazedensity("<0 .3 .6 1>")',
  },
  hazewidth: {
    text: 'Makes the echoes of `haze` on the left faster than those on the right.',
    args: { amount: ['from 0 to 1, where they are twice as fast', 0] },
    example: 'note("c4 eb4 g4 bb4").s("triangle").haze(.5).hazedensity(0).hazewidth("<0 .33 1>")',
  },
  hazefilter: {
    text: 'The filter that the echoes of `haze` go through each time around: it takes the highs below 0.5, and the lows above it.',
    args: { amount: ['from 0 to 1', 0.4] },
    example: 'note("c3 ~ eb3 ~").s("sawtooth").haze(.5).hazedecay(.8).hazefilter("<.3 .5 .7>")',
  },
  hazeq: {
    text: 'The resonance of `hazefilter`. It colors the echoes, then rings, and whistles from about 0.9.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("c3 ~ eb3 ~").s("sawtooth").haze(.5).hazedecay(.8).hazeq("<0 .6>")',
  },
  hazedegrade: {
    text: 'How cheap the delay of `haze` is: clean at 0, then warmer and duller. From about 0.4, you hear its clock, and it hisses.',
    args: { amount: ['from 0 to 1', 0.2] },
    example: 'note("c3 ~ eb3 ~").s("sawtooth").haze(.5).hazedecay(.8).hazedegrade("<0 .4 .8>")',
  },
  hazeself: {
    text: 'How much the echoes of `haze` influence themselves. From about 0.2, a drone keeps moving by itself, and from about 0.6, the pitch goes all over the place.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("<c2 g2>").s("sawtooth").clip(.2).haze(.8).hazedecay(.96).hazedegrade(.8).hazeself(.3)',
  },
  shimmer: {
    text: 'A reverb of which the tail goes around again an octave higher, and then another, so that it climbs.',
    args: { amount: ['from 0 (only the sound) to 1 (only the reverb)'] },
    example: 'note("<c3 eb3>").s("sawtooth").lpf(2000).shimmer(.5)',
  },
  shimmersize: {
    text: 'How large `shimmer` is, and how long it lasts.',
    args: { amount: ['from 0 to 1', 0.7] },
    example: 'note("c3 eb3 g3 ~").s("triangle").shimmer(.5).shimmersize("<.3 .9>")',
  },
  shimmerfeedback: {
    text: 'How much of the tail of `shimmer` climbs again. At 0, it is a plain reverb.',
    args: { amount: ['from 0 to 1', 0.5] },
    example: 's("bd*2, hh*8").shimmer(.2).shimmerfeedback(0)',
  },
  shimmerpitch: {
    text: 'How far `shimmer` climbs each time: 7 for fifths, and below 0 to go down.',
    args: { semitones: ['from -24 to 24', 12] },
    example: 'note("<c3 eb3>").s("sawtooth").lpf(2000).shimmer(.5).shimmerpitch("<12 7 -12>")',
  },
  wow: {
    text: 'Bends the pitch slowly, as a tape machine that turns unevenly.',
    args: { amount: ['from 0 to 1'] },
    example: 'note("c4 eb4 g4 bb4").s("triangle").wow(.6)',
  },
  wowrate: {
    text: 'How many times a second `wow` bends the pitch.',
    args: { frequency: ['in Hz, from 0.1 to 10', 1] },
    example: 'note("c4 eb4 g4 bb4").s("triangle").wow(.6).wowrate("<.5 3>")',
  },
  flutter: {
    text: 'Bends the pitch fast, as the tremble of a tape machine.',
    args: { amount: ['from 0 to 1'] },
    example: 'note("c4 eb4 g4 bb4").s("triangle").flutter(.5)',
  },
  flutterrate: {
    text: 'How many times a second `flutter` bends the pitch. It is rough from about 30.',
    args: { frequency: ['in Hz, from 10 to 100', 12] },
    example: 'note("c4 eb4 g4 bb4").s("triangle").flutter(.5).flutterrate("<12 40>")',
  },
  tapespeed: {
    text: 'Plays the sound slower, faster or backwards, and its pitch goes along. It plays in pieces that start over on the beat.',
    args: { speed: ['from -4 to 4. Below 0 is backwards, and at 0 it stands still.', 1] },
    example: 's("bd hh sd hh").tapespeed("<1 1 -1 .5>")',
  },
  tapelength: {
    text: 'How long the pieces are that `tapespeed` plays.',
    args: { cycles: ['such as .25 for a beat', 1] },
    example: 's("bd hh sd hh").tapespeed(-1).tapelength(.25)',
  },
  wear: {
    text: 'Ages the tape: the highs fade, loud parts saturate, and the level is uneven.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("c4 eb4 g4 bb4").s("sawtooth").wear("<0 .5 1>")',
  },
  dropout: {
    text: 'Loses the sound for a moment, at random, as a worn tape does.',
    args: { amount: ['from now and then, close to 0, to several times a second at 1', 0] },
    example: 'note("c4 eb4 g4 bb4").s("sawtooth").dropout(.5)',
  },
  hiss: {
    text: 'Adds the noise of a tape.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("c4 eb4 g4 bb4").s("triangle").hiss(.3)',
  },
  stutter: {
    text: 'Repeats the first bit of sound that it hears.',
    args: { count: ['how many of them fit in a cycle: 16 repeats a 1/16, and 0 brings the sound back'] },
    example: 's("bd hh sd hh").stutter("<0 0 0 [8 16]>")',
  },
  tapestop: {
    text: 'Slows the sound down until it stands still.',
    args: { cycles: ['how long that takes. 0 brings the sound back.'] },
    example: 's("bd hh sd hh").tapestop("<0 0 0 1>")',
  },
  level: {
    text: 'Turns the whole track up or down, after all of its effects. So it also fades out what still rings.',
    args: { level: ['0 is silent', 1] },
    example: 'note("c2 ~ eb2 ~").s("sawtooth").haze(.7).level("<1 .5>")',
  },
  fxorder: {
    text: 'Changes the order of the effects of strudel-scripts and of `djf`. The first one that it names stays where it is, and each of the others comes right after the one before it.',
    args: { names: ['separated by a colon, as in "haze:peaks"', undefined, 'string | Pattern'] },
    example: 'note("c3 eb3 g3 bb3").s("sawtooth").haze(.5).peaks(1).peaksfreq("<300 900 2000>").fxorder("haze:peaks")',
  },
}
// these are only for tracks, and not in master()
const ON_TRACKS: Docs = {
  lpg: {
    text: 'A low-pass gate, which turns any sound into a woody pluck: the level and the brightness of each note close together. Loud notes, by `velocity`, ring longer.',
    args: { ring: ['how long it rings, from 0 to 1'] },
    example: 'note("c3 eb3 g3 bb3").fast(2).s("sawtooth").lpg(.5)',
  },
  fxbus: {
    text: 'Sends the finished sound of a track, with all of its effects, to a bus. Another track can play it with `s("bus:1")`.',
    args: { bus: ['the number of a bus, or several, as in "1:2"'] },
    example: 'stack(s("bd*2, hh*8").glow(.6).orbit(1).fxbus(1), s("bus:1").orbit(2).attack(.01).distort(2).lpf(800))',
  },
  fxbusgain: {
    text: 'How much goes to the bus of `fxbus`.',
    args: { gain: ['0 is nothing', 1] },
    example: 'stack(s("hh*8").haze(.3).orbit(1).fxbus(1).fxbusgain(.3), s("bus:1").orbit(2).attack(.01).shimmer(1))',
  },
}

// with what running.ts knows about them
const complete = (docs: Docs): Docs =>
  Object.fromEntries(
    Object.entries(docs).map(([name, doc]) => {
      const list =
        LISTS[name] && `\nTakes its settings in one string too, in this order: \`${[name, ...LISTS[name]].join(':')}\``
      return [name, { ...doc, text: doc.text + (list ?? ''), synonyms: ALIASES[name] }]
    }),
  )
export const RUNNING_DOCS = complete(DOCS)
export const EFFECT_DOCS = { ...RUNNING_DOCS, ...complete(ON_TRACKS) }
