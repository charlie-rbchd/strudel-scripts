// A vocoder: it splits the voice and another sound into bands, and gives each band of the sound the level that it has
// in the voice. So the sound says what the voice does.
//
// Like the corrector, this runs in an audio worklet, which gets it as text. So these can't use anything from outside
// their function, and get each other as arguments. They allocate nothing once they run, and work in blocks of 128.

// Band filters from 80 Hz to 8 kHz, evenly spread in pitch
export function createFilters(rate: number, count: number) {
  const [LOW, HIGH] = [80, 8000]
  const apart = (HIGH / LOW) ** (1 / (count - 1))
  const q = 1 / (Math.sqrt(apart) - 1 / Math.sqrt(apart))
  const centers = Array.from({ length: count }, (_, b) => LOW * apart ** b)
  // band passes with a gain of 1 in their middle
  const parts = centers.map((hz) => {
    const w = (2 * Math.PI * hz) / rate
    const alpha = Math.sin(w) / (2 * q)
    return [alpha / (1 + alpha), (-2 * Math.cos(w)) / (1 + alpha), (1 - alpha) / (1 + alpha)]
  })
  const state = new Float64Array(count * 4)
  return {
    centers,
    // One band of a block, through two filters in a row, which separates the bands better
    split(b: number, input: Float32Array, output: Float32Array) {
      const [gain, a1, a2] = parts[b]
      const at = b * 4
      let [s1, s2, t1, t2] = [state[at], state[at + 1], state[at + 2], state[at + 3]]
      for (let i = 0; i < input.length; i++) {
        const x = gain * input[i]
        const y = x + s1
        s1 = s2 - a1 * y
        s2 = -x - a2 * y
        const u = gain * y
        const z = u + t1
        t1 = t2 - a1 * z
        t2 = -u - a2 * z
        output[i] = z
      }
      state[at] = s1
      state[at + 1] = s2
      state[at + 2] = t1
      state[at + 3] = t2
    },
  }
}
type Filters = ReturnType<typeof createFilters>

// How loud each band of the voice is. The same for all notes, so they share one.
export function createEar(rate: number, { centers, split }: Filters) {
  const HISS = 3000 // Hz, above which consonants are louder than vowels
  const [rising, falling] = [0.004, 0.02].map((seconds) => 1 - Math.exp(-1 / rate / seconds))
  const band = new Float32Array(128)
  const levels = new Float32Array(centers.length) // at the end of the block
  const before = new Float32Array(centers.length) // and at its start
  const ear = {
    levels,
    before,
    hiss: 0, // how much of a consonant without a pitch it is, from 0 to 1
    hear(input: Float32Array) {
      before.set(levels)
      let [high, all] = [0, 1e-9]
      for (let b = 0; b < centers.length; b++) {
        split(b, input, band)
        let level = levels[b]
        for (let i = 0; i < band.length; i++) {
          const x = Math.abs(band[i])
          level += (x - level) * (x > level ? rising : falling)
        }
        levels[b] = level
        all += level * level
        if (centers[b] > HISS) high += level * level
      }
      const wanted = Math.min(1, Math.max(0, (high / all - 0.3) / 0.4))
      ear.hiss += (wanted - ear.hiss) * 0.4
    },
  }
  return ear
}
type Ear = ReturnType<typeof createEar>

// One channel of a note
export function createVocoder(rate: number, { centers, split }: Filters, ear: Ear) {
  const HISS = 3000
  // Voices and synths both have less in their higher bands, which together would sound muffled. The rest is what
  // makes the result about as loud as the sound itself, for a voice at -20 dB.
  const gains = centers.map((hz) => 65 * Math.sqrt(centers.length / 16) * Math.sqrt(hz / 1000))
  const smooth = 1 - Math.exp(-1 / rate / 0.01)
  const hissing = new Float32Array(128)
  const band = new Float32Array(128)
  let loud = 0 // how loud the sound is
  let seed = 1
  return function play(input: Float32Array, output: Float32Array) {
    // consonants need something to be made of, which few synths have
    for (let i = 0; i < input.length; i++) {
      loud += (Math.abs(input[i]) - loud) * smooth
      seed = (seed * 16807) % 2147483647
      hissing[i] = input[i] * (1 - ear.hiss) + (seed / 1073741823.5 - 1) * loud * ear.hiss
    }
    output.fill(0)
    for (let b = 0; b < centers.length; b++) {
      split(b, centers[b] > HISS ? hissing : input, band)
      let level = ear.before[b] * gains[b]
      const step = (ear.levels[b] * gains[b] - level) / output.length
      for (let i = 0; i < output.length; i++) output[i] += band[i] * (level += step)
    }
  }
}
