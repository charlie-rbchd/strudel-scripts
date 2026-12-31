import type { Docs } from '../shared/reference'

export const MIXER_DOCS: Docs = {
  knob: {
    text: "A knob in the dock of the mixer, for any control. With only two values, as in `knob('hold', 0, 0, 1, 1)`, it is a button.",
    args: {
      name: ["with the name of its track in front, such as 'bass.lpf'", undefined, 'string'],
      value: ['where it starts', undefined, 'number'],
      min: ['the lowest value', 0, 'number'],
      max: ['the highest value, twice where it starts unless you set it', undefined, 'number'],
      curve: ["'lin' or 'log', or the size of its steps", "'lin'", 'string | number'],
    },
    example: 'note("c2 eb2 g2").s("sawtooth").lpf(knob(\'bass.lpf\', 800, 100, 5000, \'log\'))',
  },
  knobLink: {
    text: 'Follows another `knob`, in a range of its own. With the first value above the last, it goes the other way.',
    args: {
      leader: ['the name of the other knob', undefined, 'string'],
      min: ['its value when the other one is at its lowest', undefined, 'number'],
      max: ['its value when the other one is at its highest', undefined, 'number'],
      curve: ["'lin' or 'log'", "'lin'", 'string'],
      label: ['its name on the screen', undefined, 'string'],
    },
    example:
      "note(\"c2 eb2 g2\").s(\"sawtooth\").lpf(knob('bass.lpf', 800, 100, 5000, 'log')).gain(knobLink('bass.lpf', 1, .5))",
  },
  fill: {
    text: 'Plays something else instead of the track during a fill, for as long as you hold Alt+F.',
    args: { alt: ['a pattern, or a function of the track', undefined, 'Pattern | function'] },
    example: 's("hh*8").fill(x => x.ply(2))',
  },
  fillAdd: {
    text: 'Plays something on top of the track during a fill.',
    args: { extra: ['a pattern, or a function of the track', undefined, 'Pattern | function'] },
    example: 'note("c2 eb2 g2").s("sawtooth").fillAdd(x => x.add(note(12)))',
  },
  fillSet: {
    text: 'Sets controls of the track during a fill.',
    args: { locks: ['the controls', undefined, 'Pattern'] },
    example: 'note("c2 eb2 g2").s("sawtooth").lpf(500).fillSet(lpf(5000))',
  },
  perFill: {
    text: 'Moves a pattern on with each fill, rather than with each cycle.',
    example: 's("hh*8").fill(x => x.ply("<2 4>".perFill()))',
  },
  perScene: {
    text: 'Plays one cycle of a pattern for each scene that you arrive in, from where it lands: the first one for the first scene, the second for the next. It is silent the rest of the time.',
    example: 's("<cr sbd>").perScene()',
  },
}
