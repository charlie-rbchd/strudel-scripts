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
// the same for each part of a longer time
const loudnesses = async (strudel: Strudel, ms: number, each: number) => {
  const parts: number[] = []
  while (parts.length < ms / each) parts.push(await loudness(strudel, each))
  return parts
}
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

test('an lfo moves the effects of the mix, ours and those of Strudel, until it is gone', async ({ strudel }) => {
  const swing = async () => {
    const parts = await loudnesses(strudel, 1600, 100)
    return Math.max(...parts) / Math.max(1e-6, Math.min(...parts))
  }
  const lfo = `.lfo({ rate: 1, shape: 'square', depth: 1 })`
  await strudel.hold(`${RINGS}\nmaster(x => x.level(1)${lfo})`)
  await listen(swing).toBeGreaterThan(2)
  await strudel.evaluate(`${RINGS}\nmaster(x => x.level(1))`)
  await listen(swing).toBeLessThan(1.1)
  await strudel.evaluate(`${RINGS}\nmaster(x => x.lpf(1000)${lfo.replace('depth: 1', 'depth: 1.8')})`)
  await listen(swing).toBeGreaterThan(2)
})

test('sends the buttons of a loop on the whole mix back by themselves', async ({ strudel }) => {
  await strudel.evaluate(
    `setcps(1)\na: note("c7*4").s("sine").clip(.5)\nmaster(x => x.looper(1).looptime(1).looprounds(1)` +
      `.looprecord(knob('rec', 0, 0, 1, 1)).loopclear(knob('clear', 0, 0, 1, 1)))`,
  )
  await strudel.expectAudible('a')
  const mode = strudel.dock().locator('> div').last()
  const [rec, clear] = [0, 1]
  let layer = 0
  for (const i of [rec, rec, clear]) {
    const value = strudel.dock().locator('[data-r=val]').nth(i)
    await strudel.dock().locator('[data-r=button]').nth(i).click()
    await expect(value).toHaveText('on')
    if (i === rec) await expect(mode).toContainText(`layer ${++layer} of master`)
    await expect(value).toHaveText('off')
  }
})

test('undoes a layer of a loop on the whole mix, and cuts it, with 0', async ({ strudel }) => {
  const mode = strudel.dock().locator('> div').last()
  await strudel.evaluate(
    `setcps(1)\na: note("c7").s("sine").clip(.5).gain("<.8 .0001!63>")\n` +
      `master(x => x.looper(1).looptime(1).loopreel("mix"))`,
  )
  await strudel.expectAudible('a')
  await strudel.waitForCycle(1.6, 2.5, 64)
  await strudel.alt('KeyL', 'Shift', 'Digit0')
  await expect(mode).toContainText('mix: 2 splices')
  expect(await loudness(strudel, 1200)).toBeGreaterThan(0.05)
  await strudel.alt('KeyL', 'Digit0')
  await expect(mode).toContainText('master: last layer undone')
  await listen(() => loudness(strudel, 1200)).toBeLessThan(0.001)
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

test('repeats the first beat, and stops as a tape does, for as long as a fill lasts', async ({ strudel }) => {
  const { keyboard } = strudel.page
  const hold = async (check: () => Promise<void>) => {
    await keyboard.down('Alt')
    await keyboard.down('KeyF')
    await check()
    await keyboard.up('KeyF')
    await keyboard.up('Alt')
  }
  const beat = 'setcps(1)\na: s("sine*4").note("c7").gain("1 0 0 0").release(.01)'
  const quietest = async () => Math.min(...(await loudnesses(strudel, 1500, 200)))
  await strudel.evaluate(`${beat}\nmaster(x => x.fill(x => x.stutter(8)))`)
  await strudel.expectAudible('a')
  expect(await quietest()).toBeLessThan(0.0001)
  await hold(() => listen(quietest).toBeGreaterThan(0.05))
  await listen(quietest).toBeLessThan(0.0001)
  await strudel.reload() // the note only starts in the first cycle
  await strudel.hold(`setcps(1)\n${RINGS}\nmaster(x => x.fill(x => x.tapestop(1)))`)
  const open = await loudness(strudel)
  await hold(() => listen(() => loudness(strudel, 1200)).toBeLessThan(0.0001))
  await listen(() => loudness(strudel)).toBeGreaterThan(open * 0.9)
})

test('catches the attack of the beat it starts on, also in the first fill', async ({ strudel }) => {
  const { page } = strudel
  const beat = 's("sine*4").note("c7").attack(0).decay(.02).sustain(0).release(.001)'
  await strudel.evaluate(`setcps(1)\na: ${beat}\nmaster(x => x.fill(x => x.stutter(16)))`)
  await page.waitForTimeout(1500)
  await strudel.alt('KeyC')
  await page.waitForTimeout(500)
  await page.keyboard.down('Alt')
  await page.keyboard.down('KeyF')
  await page.waitForTimeout(2200)
  await page.keyboard.up('KeyF')
  await page.keyboard.up('Alt')
  const downloading = page.waitForEvent('download')
  await strudel.alt('KeyC')
  const { rate, samples } = await readWav(await downloading)
  const hits: { at: number; peak: number }[] = []
  for (let i = 0; i < samples.length / 2; i++) {
    const [x, last, at] = [Math.abs(samples[i * 2]), hits.at(-1), i / rate]
    if (last && at - last.at < 0.04) last.peak = Math.max(last.peak, x)
    else if (x > 0.01) hits.push({ at, peak: x })
  }
  const first = hits.findIndex(({ at }, i) => hits[i + 1]?.at - at < 0.1)
  const repeats = hits.slice(first, first + 12)
  expect(repeats).toHaveLength(12)
  repeats.forEach(({ at, peak }, i) => {
    expect(Math.abs(at - repeats[0].at - i / 16)).toBeLessThan(0.001)
    expect(peak / repeats[0].peak).toBeGreaterThan(0.95)
  })
})

test('has every effect, and none of them stops in a silence', async ({ strudel }) => {
  const all =
    'x.gain(1).lpf(9000).hpf(100).bpf(2000).coarse(2).crush(12).distort("1:1:hard").compressor("-20:4").postgain(1)' +
    '.djf(.5).glow(0).peaks(0).brine(0).sway(.2).looper(0).haze(0).shimmer(0).wow(.2).flutter(.2).tapespeed(1).wear(.2).dropout(.2).hiss(0).stutter(0).tapestop(0).level(1).limit(0)'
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

test('goes on after a sound that broke, as from a filter of Strudel that moves too fast', async ({ strudel }) => {
  await strudel.hold(
    `setcps(1)\na: note("a4").s("sine").slow(64).haze(.2).brine(.2)\nmaster(x => x.lpf(5000).haze(.1))`,
  )
  const before = await loudness(strudel)
  await strudel.page.evaluate(() => {
    const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
    const buffer = new AudioBuffer({ length: 1, sampleRate: audioContext.sampleRate })
    buffer.getChannelData(0)[0] = NaN
    const source = new AudioBufferSourceNode(audioContext, { buffer })
    Object.values<{ summingNode: AudioNode }>(nodes).forEach(({ summingNode }) => source.connect(summingNode))
    source.start()
  })
  await strudel.expectAudible('a')
  await listen(() => loudness(strudel)).toBeGreaterThan(before / 2)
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
