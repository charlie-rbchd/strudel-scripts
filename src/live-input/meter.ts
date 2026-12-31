// How loud a sound is, from 0 (-50 dB) to 1 (-10 dB). It runs in an audio worklet, which gets it as text.
export function createMeter(rate: number, fall = 0.1) {
  // up at once, and down slowly enough not to follow each period of a sound
  const [rising, falling] = [0.005, fall].map((seconds) => 1 - Math.exp(-1 / rate / seconds))
  let energy = 0
  return function hear(input: Float32Array) {
    for (const x of input) energy += (x * x - energy) * (x * x > energy ? rising : falling)
    return Math.min(1, Math.max(0, (10 * Math.log10(energy + 1e-12) + 50) / 40))
  }
}

// The pitch without its strays: when a voice starts or stops, it can be somewhere else for a few looks. So another
// note only counts once it was there for 16 ms.
export function createSteady() {
  let steady = 0
  let other = 0
  let looks = 0
  return function next(pitch: number) {
    if (!pitch || Math.abs(pitch - steady) < 1) {
      looks = 0
      return (steady = pitch)
    }
    looks = Math.abs(pitch - other) < 1 ? looks + 1 : 1
    other = pitch
    if (looks >= 6) steady = pitch
    return steady
  }
}
