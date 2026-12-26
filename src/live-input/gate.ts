// Silence below a level, for all channels at once. Like the corrector, it runs in an audio worklet, which gets it as text.
export function createGate(rate: number) {
  const HOLD = 0.08 * rate // samples for which it stays open, so that it doesn't cut into words
  const [opening, closing, smooth] = [0.004, 0.025, 0.01].map((seconds) => 1 - Math.exp(-1 / rate / seconds))
  let energy = 0 // of the latest 10 ms or so
  let left = 0 // samples until it closes
  let gain = 1

  // `level` is in dB. At -100, everything passes.
  return function pass(input: Float32Array[], output: Float32Array[], level: number) {
    const least = level > -100 ? 10 ** (level / 10) : 0
    for (let i = 0; i < input[0].length; i++) {
      let loudest = 0
      for (const channel of input) loudest = Math.max(loudest, channel[i] ** 2)
      energy += (loudest - energy) * smooth
      // once open, it stays so down to 6 dB below its level, or it would flutter
      if (energy >= (left > 0 ? least / 4 : least)) left = HOLD
      else if (left > 0) left--
      const wanted = left > 0 ? 1 : 0
      gain += (wanted - gain) * (wanted > gain ? opening : closing)
      for (let c = 0; c < output.length; c++) output[c][i] = (input[c] ?? input[0])[i] * gain
    }
  }
}
