import type { Docs } from '../shared/reference'

export const LIVE_INPUT_DOCS: Docs = {
  tunescale: {
    text: 'Corrects the pitch of the sound `liveinput`, or of a take, to a scale. For all twelve notes, use `tuneamount(1)` instead.',
    args: { name: ['as in scale, such as "C:minor"', undefined, 'string | Pattern'] },
    example: 's("liveinput").tunescale("C:minor").tunespeed(.1)',
  },
  tuneamount: {
    text: 'How much of the pitch correction of `liveinput` there is. In between, held notes stay partly out of tune.',
    args: { amount: ['from 0 to 1'] },
    example: 's("liveinput").tunescale("C:minor").tuneamount(.7)',
  },
  tunespeed: {
    text: 'How long the pitch correction of `liveinput` takes to get to the note. 0 is the hard, robotic effect. From about 0.15, vibrato and slides start to come through.',
    args: { seconds: ['0 is at once', 0] },
    example: 's("liveinput").tunescale("C:minor").tunespeed(.1)',
  },
  tuneharmony: {
    text: 'Moves the voice of `liveinput` by steps of the scale, an octave at most. 2 is a third above, and 0 the voice itself.',
    args: { steps: ['up, or down below 0', 0] },
    example: 's("liveinput").tunescale("C:minor").tuneharmony("[0,2,4]")',
  },
  tunetranspose: {
    text: 'Moves the pitch of `liveinput`.',
    args: { semitones: ['from -12 to 12', 0] },
    example: 's("liveinput").tunetranspose(7).formant(2)',
  },
  formant: {
    text: 'Moves the vowels of `liveinput`, but not the pitch: up sounds like a smaller singer, down like a larger one.',
    args: { semitones: ['such as 2.5 or -3', 0] },
    example: 's("liveinput").formant("<-3 0 3>")',
  },
  tunevibrato: {
    text: 'What the pitch correction of `liveinput` does with your vibrato. Without it, vibrato is corrected like the rest.',
    args: { amount: ['0 flattens it, 1 keeps it, and up to 3 boosts it'] },
    example: 's("liveinput").tunescale("C:minor").tunespeed(.1).tunevibrato(1)',
  },
  tunehumanize: {
    text: 'Slows the pitch correction of `liveinput` down on held notes, so that they start in tune and then move.',
    args: { amount: ['from 0 to 1', 0] },
    example: 's("liveinput").tunescale("C:minor").tunespeed(.05).tunehumanize(.5)',
  },
  tuneflex: {
    text: 'Only corrects the pitch of `liveinput` close to a note, so that slides and bends come through.',
    args: { amount: ['from 0 (everywhere) to 1 (very close)', 0] },
    example: 's("liveinput").tunescale("C:minor").tunespeed(.1).tuneflex(.4)',
  },
  tunebreath: {
    text: 'How loud everything without a pitch is in `liveinput`, mostly breaths and some consonants.',
    args: { level: ['from 0 to 1', 1] },
    example: 's("liveinput").note("<[c3,eb3,g3] [c3,f3,ab3]>").tunebreath(0)',
  },
  tunedrift: {
    text: 'How far the notes of a chord drift apart in `liveinput`, so that they sound like several singers.',
    args: { amount: ['from 0 to 1', 0] },
    example: 's("liveinput").note("<[c3,eb3,g3] [c3,f3,ab3]>").tunedrift(.7)',
  },
  vocoder: {
    text: 'Makes any sound say what you say into the live input.\nTakes its bus in one string too: `vocoder:vocoderbus`',
    args: { bands: ['from 4 to 40. More are clearer, fewer more robotic.'] },
    example: 'note("<[c3,eb3,g3] [c3,f3,ab3]>").s("supersaw").vocoder(20)',
  },
  vocoderbus: {
    text: 'Takes the voice for `vocoder` from a bus of Strudel, instead of the live input.',
    args: { bus: ['the number of the bus that the voice plays into'] },
    example: 'stack(s("take1").slow(4).bus(1).dry(0), note("c2").s("sawtooth").vocoder(16).vocoderbus(1))',
  },
}
