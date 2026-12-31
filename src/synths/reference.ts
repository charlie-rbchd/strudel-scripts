import type { Docs } from '../shared/reference'

export const SYNTH_DOCS: Docs = {
  dcoramp: {
    text: 'Level of the ramp in the sound `dco`.',
    args: { level: ['0 is silent', 1] },
    example: 'note("c2 c2 eb2 g1").s("dco").dcoramp("<1 0>").dcopulse(.8)',
  },
  dcopulse: {
    text: 'Level of the pulse in the sound `dco`. `pw`, `pwrate` and `pwsweep` are for its width.',
    args: { level: ['0 is silent', 0] },
    example: 'note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("dco").dcoramp(.5).dcopulse(.8).pwrate(.4).pwsweep(.6)',
  },
  dcosub: {
    text: 'Level of the sub in the sound `dco`, a square an octave lower.',
    args: { level: ['0 is silent', 0] },
    example: 'note("c2 c2 eb2 g1").s("dco").dcosub(.6).lpf(900)',
  },
  foldbias: {
    text: 'How uneven the folds are in the sound `complex`, which `warp` folds: odd harmonics at 0, even ones at 1, and both in between.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("c3 eb3 g3 bb3").s("complex").warp(.45).foldbias("<0 .3 1>")',
  },
  foldwidth: {
    text: 'Folds the left less and the right more in the sound `complex`.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("<c3 ab2>").s("complex").warp(.4).foldwidth(.8)',
  },
  cross: {
    text: 'How much the second oscillator of the sound `complex` modulates the first.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("c4 g4 eb5 bb4").s("complex").cross(.6).crossratio(3.5).decay(1.5).sustain(0)',
  },
  crossratio: {
    text: 'The pitch of the second oscillator of the sound `complex`. Whole numbers are in harmony, and others sound like metal.',
    args: { ratio: ['a multiple of the note', 1] },
    example: 'note("c4 g4 eb5 bb4").s("complex").cross(.5).crossratio("<1 2 3.5>")',
  },
  crossback: {
    text: 'How much the first oscillator of the sound `complex` modulates the second back. It gets rough, and wild near 1. It needs some `cross`.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("c1*4").s("complex").cross(.5).crossback("<0 .3 .5 .7>").warp(.3)',
  },
  crossfold: {
    text: 'How much the second oscillator of the sound `complex` moves the folds of the first: from a growl to a snarl.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("c2 c2 eb2 g1").s("complex").warp(.3).crossfold("<.2 .5>").crossratio(2)',
  },
  selfmod: {
    text: 'How much the first oscillator of the sound `complex` modulates itself: from a sine to a ramp around 0.6, and to noise above 0.9.',
    args: { amount: ['from 0 to 1', 0] },
    example: 'note("c2 c2 eb2 g1").s("complex").selfmod("<0 .3 .6 .95>")',
  },
  complexsub: {
    text: 'Level of a sine an octave lower in the sound `complex`, which skips everything else.',
    args: { level: ['0 is silent', 0] },
    example: 'note("c2 c2 eb2 g1").s("complex").warp(.3).complexsub(.6)',
  },
  structure: {
    text: 'What the sounds `modal`, `string` and `sympathetic` are made of. `modal` goes from a bowl to a metal bar, `string` from slack to tight, and `sympathetic` moves the other strings up.',
    args: { amount: ['from 0 to 1. Unless you set it, .78 for modal, .5 for string and .4 for sympathetic.'] },
    example: 'note("c4 g4 eb5 bb4").s("modal").structure("<.1 .28 .6 .78>")',
  },
  brightness: {
    text: 'How bright the sounds `modal`, `string` and `sympathetic` are: from wood and nylon to glass and steel.',
    args: { amount: ['from 0 to 1', 0.5] },
    example: 'note("c3 eb3 g3 c4").s("modal").brightness("<.3 .8>")',
  },
  damping: {
    text: 'How long the sounds `modal`, `string` and `sympathetic` ring, and higher is longer: from about 0.2 to 15 seconds.',
    args: { amount: ['from 0 to 1', 0.5] },
    example: 'note("c3 g3 eb3 bb3").s("string").damping("<.25 .6>")',
  },
  position: {
    text: 'Where the sounds `modal`, `string` and `sympathetic` are struck: hollow in the middle, at 0.5, and thin near the ends. Unless you set it, it is what suits the sound.',
    args: { place: ['from 0 to 1'] },
    example: 'note("c3 g3 eb3 bb3").s("string").position("<.1 .5>")',
  },
  glide: {
    text: 'Makes a note slide from the one before it, on `dco`, `complex`, `modal`, `string` and `sympathetic`. It never takes longer than the note.',
    args: { seconds: ['how long that takes'] },
    example: 'note("c2 c2 c3 g2").s("dco").glide("0 0 0 .1").lpf(400).lpq(12).lpenv(4)',
  },
}
