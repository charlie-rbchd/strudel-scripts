export const FADE = 0.01 // seconds, between the sound with and without the effect
const STEREO = { channelCount: 2, channelCountMode: 'explicit' } as const

// A way in, with a second one next to it. What feeds it changes without a gap or a click by fading from one to the other.
export function createEntry(context: BaseAudioContext, ...to: AudioNode[]) {
  const input = new GainNode(context, STEREO)
  const second = new GainNode(context, { ...STEREO, gain: 0 }) // off, but while it changes
  for (const node of to) for (const way of [input, second]) way.connect(node)
  return { input, second }
}
export type Entry = ReturnType<typeof createEntry>
export type Stage = Entry & { output: AudioNode } // of a row of effects

// An effect that can come and go while others play before and after it. It is off at first: the sound goes around it, and
// also into it.
export function createBypass(context: BaseAudioContext, node: AudioNode) {
  const [output, around] = [0, 1].map(() => new GainNode(context, STEREO))
  const through = new GainNode(context, { ...STEREO, gain: 0 })
  const entry = createEntry(context, node, around)
  node.connect(through)
  through.connect(output)
  around.connect(output)
  return {
    ...entry,
    output,
    // returns when it is done
    turn(on: boolean, at: number) {
      for (const [gain, value] of [[through.gain, on ? 1 : 0] as const, [around.gain, on ? 0 : 1] as const]) {
        gain.setValueAtTime(1 - value, at)
        gain.linearRampToValueAtTime(value, at + FADE)
      }
      return at + FADE
    },
    remove: () =>
      [entry.input, entry.second, node, around, through, output].forEach((x) => {
        x.disconnect()
      }),
  }
}
export type Bypass = ReturnType<typeof createBypass>
