const FADE = 0.01 // seconds, between the sound with and without the effect

// An effect that can come and go while others play before and after it. It is off at first: the sound goes around it, and
// also into it.
export function createBypass(context: BaseAudioContext, node: AudioNode) {
  const stereo = { channelCount: 2, channelCountMode: 'explicit' } as const
  const [input, output, around] = [0, 1, 2].map(() => new GainNode(context, stereo))
  const through = new GainNode(context, { ...stereo, gain: 0 })
  input.connect(node)
  node.connect(through)
  through.connect(output)
  input.connect(around)
  around.connect(output)
  return {
    input,
    output,
    // returns when it is done
    turn(on: boolean, at: number) {
      for (const [gain, value] of [[through.gain, on ? 1 : 0] as const, [around.gain, on ? 0 : 1] as const]) {
        gain.setValueAtTime(1 - value, at)
        gain.linearRampToValueAtTime(value, at + FADE)
      }
      return at + FADE
    },
    // closes and opens it as a whole, with what goes in
    gate(value: number, at: number, fade: number) {
      for (const { gain } of [input, output]) {
        gain.setValueAtTime(1 - value, at)
        gain.linearRampToValueAtTime(value, at + fade)
      }
    },
    remove: () => [input, node, around, through, output].forEach((node) => node.disconnect()),
  }
}
export type Bypass = ReturnType<typeof createBypass>
