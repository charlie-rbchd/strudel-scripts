import { readWav } from './files'
import { expect, listen, type Strudel, test } from './strudel'

// the loudest difference between left and right
const width = (strudel: Strudel, ms = 300) =>
  strudel.page.evaluate(async (ms) => {
    const { output, audioContext } = (globalThis as any).getSuperdoughAudioController()
    const splitter: ChannelSplitterNode = audioContext.createChannelSplitter(2)
    const sides: AnalyserNode[] = [0, 1].map((side) => {
      const analyser = audioContext.createAnalyser()
      splitter.connect(analyser, side)
      return analyser
    })
    output.destinationGain.connect(splitter)
    const [left, right] = sides.map(({ fftSize }) => new Float32Array(fftSize))
    let widest = 0
    for (const end = performance.now() + ms; performance.now() < end;) {
      await new Promise((resolve) => setTimeout(resolve, 20))
      sides[0].getFloatTimeDomainData(left)
      sides[1].getFloatTimeDomainData(right)
      left.forEach((x, i) => (widest = Math.max(widest, Math.abs(x - right[i]))))
    }
    output.destinationGain.disconnect(splitter)
    return widest
  }, ms)
const RINGS = 'a: note("a4").s("sine").slow(64)'

test('puts the chorus on a track, also on its first note', async ({ strudel }) => {
  await strudel.hold(`${RINGS}.juno(1)`)
  expect(await width(strudel, 1500)).toBeGreaterThan(0.05)
})

test('leaves a note without the chorus, or with 0, as it is', async ({ strudel }) => {
  await strudel.hold(`${RINGS}.juno(0)`)
  expect(await width(strudel)).toBeLessThan(0.0001)
})

test('puts the chorus on the whole mix, and a knob turns it on', async ({ strudel }) => {
  await strudel.hold(`${RINGS}\nmaster(x => x.juno(knob('master.juno', 0, 0, 2)))`)
  expect(await width(strudel)).toBeLessThan(0.0001)
  await strudel.mixer((m) => m.set('master.juno', 2))
  await listen(() => width(strudel, 1000)).toBeGreaterThan(0.05)
  await strudel.mixer((m) => m.set('master.juno', 0))
  await listen(() => width(strudel)).toBeLessThan(0.0001)
})

// how far the pitch goes from the lowest to the highest, in cents, in a recording of a sine
const bend = async (strudel: Strudel) => {
  await strudel.alt('KeyC')
  await strudel.page.waitForTimeout(2500)
  const downloading = strudel.page.waitForEvent('download')
  await strudel.alt('KeyC')
  const { samples } = await readWav(await downloading)
  const left = samples.filter((_, i) => i % 2 === 0)
  const zeros: number[] = []
  left.forEach((x, i) => i && left[i - 1] <= 0 && x > 0 && zeros.push(i - x / (x - left[i - 1])))
  const every = 20 // periods, as one alone is not exact enough
  const lengths = zeros.slice(every).map((at, i) => at - zeros[i])
  lengths.sort((a, b) => a - b)
  const at = (part: number) => lengths[Math.floor(part * lengths.length)]
  return 1200 * Math.log2(at(0.9) / at(0.1)) // without the ends, where a dropout of a slow computer would be
}

test('bends the pitch of the mix as a worn tape', async ({ strudel }) => {
  await strudel.hold(RINGS)
  expect(await bend(strudel)).toBeLessThan(1)
  await strudel.evaluate(`${RINGS}\nmaster(x => x.wow(1))`)
  await strudel.page.waitForTimeout(300)
  expect(await bend(strudel)).toBeGreaterThan(10)
})

test('bends the pitch of a track as a worn tape', async ({ strudel }) => {
  await strudel.hold(`${RINGS}.wow(.8).flutter(.3)`)
  expect(await bend(strudel)).toBeGreaterThan(10)
})
