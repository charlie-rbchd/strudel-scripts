import { readWav } from './files'
import { expect, listen, type Strudel, test } from './strudel'

// how loud the output is, once Strudel has made one
const loudness = (strudel: Strudel, ms = 200) =>
  strudel.page.evaluate(async (ms) => {
    const { output, audioContext } = (globalThis as any).getSuperdoughAudioController()
    const analyser: AnalyserNode = audioContext.createAnalyser()
    output.destinationGain.connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    let peak = 0
    for (const end = performance.now() + ms; performance.now() < end;) {
      await new Promise((resolve) => setTimeout(resolve, 20))
      analyser.getFloatTimeDomainData(samples)
      for (const x of samples) peak = Math.max(peak, Math.abs(x))
    }
    output.destinationGain.disconnect(analyser)
    return peak
  }, ms)
const RINGS = 'a: note("c7").s("sine").slow(64)' // 2093 Hz

test('filters the whole mix, and a knob moves it while a note rings', async ({ strudel }) => {
  await strudel.hold(`${RINGS}\nmaster(x => x.lpf(knob('master.lpf', 20000, 50, 20000, 'log')))`)
  const open = await loudness(strudel)
  expect(open).toBeGreaterThan(0.05)
  await strudel.mixer((m) => m.set('master.lpf', 50))
  await listen(() => loudness(strudel)).toBeLessThan(open / 100)
  await strudel.expectAudible('a') // the track itself is as it was
  await strudel.mixer((m) => m.set('master.lpf', 20000))
  await listen(() => loudness(strudel)).toBeGreaterThan(open * 0.9)
  // and without it in the code, the effect is gone
  await strudel.mixer((m) => m.set('master.lpf', 50))
  await listen(() => loudness(strudel)).toBeLessThan(open / 100)
  await strudel.evaluate(RINGS)
  await listen(() => loudness(strudel)).toBeGreaterThan(open * 0.9)
})

test('fills the whole mix with the fill key, also when no track has a fill', async ({ strudel }) => {
  const { keyboard } = strudel.page
  await strudel.hold(`setcps(1)\n${RINGS}\nmaster(x => x.fill(x => x.lpf(50)))\nmaster(x => x.limit(0))`)
  const open = await loudness(strudel)
  expect(open).toBeGreaterThan(0.05)
  await keyboard.down('Alt')
  await keyboard.down('KeyF')
  await listen(() => loudness(strudel)).toBeLessThan(open / 100)
  await keyboard.up('KeyF')
  await keyboard.up('Alt')
  await listen(() => loudness(strudel)).toBeGreaterThan(open * 0.9)
  await strudel.alt('KeyF') // a tap lasts one cycle
  await listen(() => loudness(strudel)).toBeLessThan(open / 100)
  await listen(() => loudness(strudel)).toBeGreaterThan(open * 0.9)
})

test('has every effect, and none of them stops in a silence', async ({ strudel }) => {
  const all =
    'x.gain(1).lpf(9000).hpf(100).bpf(2000).distort("1:1:hard").compressor("-20:4").postgain(1).djf(.5).limit(0)'
  await strudel.evaluate(`a: note("c7").s("sine").clip(.1).slow(2)\nmaster(x => ${all})`)
  const { page } = strudel
  await listen(() => loudness(strudel, 100)).toBeGreaterThan(0.05)
  await listen(() => loudness(strudel, 100)).toBeLessThan(0.0001)
  await page.waitForTimeout(1500)
  await listen(() => loudness(strudel, 100)).toBeGreaterThan(0.05)
  await strudel.alt('Digit1')
  await strudel.expectSilent('a')
  await page.waitForTimeout(500)
  expect(await loudness(strudel, 1500)).toBeLessThan(0.0001)
})

test('compresses the sum of the tracks', async ({ strudel }) => {
  const tracks = 'a: note("c7").s("sine").slow(64)\nb: note("c6").s("sine").slow(64)'
  await strudel.hold(tracks, { tracks: ['a', 'b'] })
  const before = await loudness(strudel)
  await strudel.evaluate(`${tracks}\nmaster(x => x.compressor("-50:20:0:.001:.1").postgain(.1))`)
  await listen(() => loudness(strudel)).toBeLessThan(before / 2)
})

test('limits the sum of the tracks, and a knob moves the ceiling', async ({ strudel }) => {
  const tracks = 'a: note("c7").s("sine").slow(64)\nb: note("c6").s("sine").slow(64)'
  await strudel.hold(`${tracks}\nmaster(x => x.postgain(50))`, { tracks: ['a', 'b'] })
  await listen(() => loudness(strudel)).toBeGreaterThan(2)
  await strudel.evaluate(`${tracks}\nmaster(x => x.postgain(50).limit(knob('master.limit', -6, -40, 0)))`)
  await listen(() => loudness(strudel)).toBeLessThan(0.502)
  expect(await loudness(strudel, 1000)).toBeLessThan(0.502) // -6 dB
  expect(await loudness(strudel)).toBeGreaterThan(0.45)
  await strudel.mixer((m) => m.set('master.limit', -20))
  await listen(() => loudness(strudel)).toBeLessThan(0.101)
  expect(await loudness(strudel)).toBeGreaterThan(0.09)
})

test('is in a recording, and stays with a new output or prebake', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('a: note("c7").s("sine*8")\nmaster(x => x.lpf(50))')
  await strudel.expectAudible('a')
  await listen(() => loudness(strudel)).toBeLessThan(0.005)
  await strudel.alt('KeyC')
  await page.waitForTimeout(1500)
  await page.evaluate(() => (globalThis as any).getSuperdoughAudioController().reset())
  await page.waitForTimeout(500)
  await strudel.expectAudible('a')
  expect(await loudness(strudel, 500)).toBeLessThan(0.005)
  const downloading = page.waitForEvent('download')
  await strudel.alt('KeyC')
  const { seconds, loud } = await readWav(await downloading)
  expect(seconds).toBeGreaterThan(2)
  expect(loud(0, 1.2)).toBeLessThan(0.005)
  expect(loud(0, 1.2)).toBeGreaterThan(0)
  await strudel.evaluatePrebake()
  await strudel.expectAudible('a')
  expect(await loudness(strudel, 500)).toBeLessThan(0.005)
})
