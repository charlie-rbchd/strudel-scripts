import type { Docs } from '../shared/reference'

export const PATTERN_DOCS: Docs = {
  strum: {
    text: 'Plays the notes of a chord one after the other, as a hand does on a guitar or a harp.',
    args: { seconds: ['between the first note and the last. Below 0, it starts with the last one.'] },
    example:
      'note("<[a2,e3,a3,c4,e4] [f2,c3,f3,a3,c4,f4]>").struct("x ~ x x").strum("[.06 -.06]*2").s("string").clip(1)',
  },
  mutate: {
    text: 'Repeats the first cycle of a pattern, and replaces some of its steps by those of later cycles.',
    args: { amount: ['how far the loop has changed: 0 is the first one, and at 1 every step has been replaced once'] },
    example: 'n(irand(8).segment(8)).mutate(time.slow(8)).scale("C:minor").s("triangle")',
  },
  branch: {
    text: 'Plays a cycle of a melody, and then variations of it, each made from the one before. It comes before `scale`.',
    args: {
      count: ['how many variations, up to 16'],
      path: ['which changes they go through: with 3 variations, from 0 to 7', 0],
    },
    example: 'n("0 2 4 1 5 3 2 7").branch(3, "<0 5 6>/4").scale("C:minor").s("triangle")',
  },
  lengths: {
    text: 'Gives each note a length of its own, and the next one starts when it ends.',
    args: { cycles: ['how long the notes are, in cycles, one after the other'] },
    example: 'n("0 4 2 7 5").lengths("<.25 .5 .125 .75>").scale("C:minor").s("triangle")',
  },
  open: {
    text: 'Sets how many notes of its scale a melody has. The most important ones come first: the root, the fifth, the third and the seventh. It comes right after `scale`.',
    args: { count: ['from 1, only the root, to 7, the whole scale'] },
    example: 'n("0 2 4 5 7 5 4 2").scale("C:minor").open("<1 3 5 7>").s("triangle")',
  },
  tie: {
    text: 'Joins equal notes that follow each other into one long note, up to 4 cycles.',
    example: 'chord("<C Am F Fm>").voicing().tie().s("sawtooth").lpf(800).attack(.1).release(.3)',
  },
  trail: {
    text: 'Plays each note together with those that came just before it, so that a melody makes its own chords.',
    args: {
      count: ['how many notes, with the newest, up to 8'],
      change: ['a function of the pattern and its number, where 0 is the newest (optional)', undefined, 'function'],
    },
    example: 'n(irand(10).segment(4)).scale("D:dorian").trail(3).s("sawtooth").lpf(700).attack(.2).release(.5)',
  },
  lorenz: {
    text: "Signals from 0 to 1, between an LFO and randomness. They circle on one side for a while, and flip to the other when you don't expect it. The three belong together.",
    syntax: 'lorenz.x\nlorenz.y\nlorenz.z',
    example: 'note("c2*16").s("sawtooth").lpf(lorenz.x.slow(2).rangex(200, 4000)).pan(lorenz.y.slow(2))',
  },
  rossler: {
    text: 'Signals from 0 to 1, between an LFO and randomness. They go around evenly, but for `rossler.z`, which stays close to 0 until it suddenly jumps up. The three belong together.',
    syntax: 'rossler.x\nrossler.y\nrossler.z',
    example: 'note("c3 eb3 g3 bb3").fast(4).s("triangle").gain(rossler.z.slow(2).range(.4, 1))',
  },
  trigBy: {
    text: "Plays the next note of a pattern each time that another track makes a hit, or that you do on the microphone with `'liveinput'`. For a track, it needs the mixer.",
    args: {
      track: ['the name of the track', undefined, 'string'],
      grid: ['in cycles, for the note to wait for the next place on it, such as 1/8. At 0, it plays at once.', 0],
      threshold: ['how loud a hit has to be, in dB', -40],
    },
    example:
      'drums: s("white*8").decay(.05).sustain(0).gain("1 0 0 .8 0 0 1 0")\nkeys: n("0 2 4 7 5 4").scale("C:minor").trigBy(\'drums\').s("triangle").decay(.3).sustain(0)',
  },
  levelOf: {
    text: "Follows how loud another track is, or your voice with `'liveinput'`, to move any control. For a track, it needs the mixer.",
    args: {
      track: ['the name of the track, or its number', undefined, 'string | number'],
      min: ['the value at -50 dB', 0, 'number'],
      max: ['the value at -10 dB', 1, 'number'],
      curve: ["'lin' or 'log'", "'lin'", 'string'],
    },
    example:
      'drums: s("white*8").decay(.05).sustain(0).gain("1 .3 .6 .3")\npad: note("<c3 ab2>").s("sawtooth").lpf(levelOf(\'drums\', 200, 4000, \'log\'))',
  },
  played: {
    text: 'The notes that you play yourself on the letters of your keyboard, as on a piano, for as long as you hold them. It needs the mixer: Alt+J turns that on and off. R records, and writes the notes into the code.',
    example: 'lead: played().s("sawtooth").lpf(1200).release(.2)',
  },
  pitchOf: {
    text: 'The note that you sing into the live input, or without a scale the exact pitch.',
    args: {
      sound: ["only 'liveinput'", undefined, 'string'],
      scale: ['such as "C:minor" (optional)', undefined, 'string | Pattern'],
    },
    example: 's("supersaw*8").note(pitchOf(\'liveinput\', "C:minor"))',
  },
}
