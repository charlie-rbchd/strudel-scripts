import { byMod, defineWorklet, type Mod } from '../shared/worklet'

// The level of all that a track or the mix plays, also of what rings in the other effects. So it comes after them.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export function createLevel(rate: number) {
  const SMOOTH = 1 - Math.exp(-1 / (0.005 * rate))
  let now = -1
  // `levelby` is what is added to it for each sample (see modulate.ts)
  type Params = { level: number; levelby?: Mod }
  return function play(input: Float32Array[], output: Float32Array[], { level, levelby: by = [0] }: Params) {
    // in a silence it can jump, so that a note starts at its own level
    if (now < 0 || input.every((side) => side.every((x) => x === 0))) now = level
    const from = now
    output.forEach((side, c) => {
      const x = input[c] ?? input[0]
      now = from
      for (let i = 0; i < side.length; i++) {
        now += (level - now) * SMOOTH
        side[i] = (x?.[i] ?? 0) * (now + by[by.length > 1 ? i : 0])
      }
    })
    if (Math.abs(level - now) < 1e-5) now = level
  }
}

export const level = defineWorklet(
  'level',
  [{ name: 'level', defaultValue: 1, minValue: 0, maxValue: 10 }, byMod('levelby')],
  { createLevel },
  `createLevel(sampleRate)`,
)
