import { readWav } from './files'
import { pitch, test, toneWav } from './microphone'
import { expect, listen, type Strudel } from './strudel'

test.use({ permissions: ['microphone'] })

const mode = (strudel: Strudel) => strudel.dock().locator('> div').last()
const isAt = (strudel: Strudel, hz: number, message: string) =>
  listen(async () => Math.abs((await pitch(strudel)) - hz), { message }).toBeLessThan(1)
const record = async (strudel: Strudel, n = 1) => {
  await strudel.page.evaluate((n) => liveInput.recordTake(n, 1), n)
  await strudel.evaluate(`setcps(1)\na: s("take${n}")`)
  await strudel.expectAudible('a')
}

test('records a take with the keyboard, and keeps it after a reload', async ({ strudel }) => {
  await strudel.evaluate('setcps(1)\na: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.alt('KeyV', 'Minus') // half of 4 cycles. This also starts the microphone.
  await strudel.alt('KeyV', 'Digit1')
  await expect(mode(strudel)).toContainText(/take 1( in|:)/)
  await expect(mode(strudel)).toContainText(/take 1: \d\.\d left/)
  await expect(mode(strudel)).toContainText('s("take1") is ready')
  for (let i = 0; i < 2; i++) {
    await strudel.evaluate('setcps(.5)\na: s("take1")')
    await strudel.expectAudible('a')
    await isAt(strudel, 440, 'as it was sung')
    expect(await strudel.page.evaluate(() => liveInput.takes())).toEqual([1])
    await strudel.reload()
  }
})

test('lands where it was sung', async ({ strudel }) => {
  await strudel.evaluate('setcps(1)\na: s("~ sawtooth").decay(.1).sustain(0)')
  await strudel.expectAudible('a')
  await strudel.page.evaluate(async () => {
    await liveInput.start()
    const { source, gateNode, gain } = globalThis.__liveInput!
    source!.disconnect(gateNode!)
    // someone who sings along with what they hear
    const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
    const orbit = (globalThis as any).mixer.diag().orbitOf.a
    const late = audioContext.outputLatency + (liveInput.status().latency ?? 0)
    nodes[orbit].output.connect(new DelayNode(audioContext, { delayTime: late })).connect(gain!)
    await liveInput.recordTake(3, 1)
  })
  const downloading = strudel.page.waitForEvent('download')
  await strudel.alt('KeyV', 'KeyE')
  const download = await downloading
  expect(download.suggestedFilename()).toBe('take3.wav')
  const take = await readWav(download, 1)
  expect(take.seconds).toBeCloseTo(1, 3)
  const first = take.samples.findIndex((x) => Math.abs(x) > 0.005) / take.rate
  expect(Math.abs(first - 0.5)).toBeLessThan(0.015)
})

test('records what is soloed, in time and in stereo, without the microphone', async ({ strudel }) => {
  const master = 'master(x => x.gain(.1))' // isn't on the take, as it would be there twice
  await strudel.evaluate(
    `setcps(1)\na: s("~ square").note("a4").pan(0).decay(.1).sustain(0)\nb: s("sine").note("a6")\n${master}`,
  )
  await strudel.expectAudible('a')
  await strudel.alt('KeyV', 'Minus')
  await strudel.alt('KeyV', 'Minus') // one cycle
  await strudel.alt('Shift+Digit1')
  await strudel.alt('KeyV', 'Digit2')
  await expect(mode(strudel)).toContainText(/take 2 of a( in|:)/)
  await expect(mode(strudel)).toContainText('s("take2") is ready')
  expect(await strudel.page.evaluate(() => liveInput.status().running)).toBe(false)
  const downloading = strudel.page.waitForEvent('download')
  await strudel.alt('KeyV', 'KeyE')
  const take = await readWav(await downloading)
  expect(take.seconds).toBeCloseTo(1, 3)
  const [left, right] = [0, 1].map((side) => take.samples.filter((_, i) => i % 2 === side))
  const peak = (x: Float32Array) => x.reduce((most, v) => Math.max(most, Math.abs(v)), 0)
  expect(peak(left)).toBeGreaterThan(0.05)
  expect(peak(right)).toBeLessThan(0.001) // and nothing of the other track
  const first = left.findIndex((x) => Math.abs(x) > 0.01) / take.rate
  expect(Math.abs(first - 0.5)).toBeLessThan(0.005)
  await strudel.evaluate('setcps(1)\na: s("take2")')
  await strudel.expectAudible('a')
})

test('plays a take as a sample, with the pitch correction behind it', async ({ strudel }) => {
  await record(strudel)
  for (const [effect, hz] of [
    ['', 440],
    ['.speed(.5)', 220],
    ['.tunescale("C:minor:pentatonic")', 466.16],
    ['.note("c3")', 523.25], // where the voice goes, instead of how fast it plays
    ['.note("c3").chop(2)', 523.25],
    ['.tunetranspose(-5)', 329.63],
  ] as const) {
    await strudel.evaluate('setcps(1)\na: s("take1")' + effect)
    await isAt(strudel, hz, effect)
  }
})

test('follows a knob while a take plays', async ({ strudel }) => {
  await strudel.page.evaluate(() => liveInput.recordTake(1, 4)) // eight seconds
  await strudel.hold(`setcps(.1)\na: s("take1").tunetranspose(knob('t', 0, -12, 12))`)
  await isAt(strudel, 440, 'before')
  await strudel.mixer((m) => m.set('t', -5))
  await isAt(strudel, 329.63, 'after')
})

test('brings back the take it replaced', async ({ strudel }) => {
  await record(strudel)
  await strudel.page.evaluate(async () => {
    const { gain, source, gateNode } = globalThis.__liveInput!
    source!.disconnect(gateNode!)
    const tone = new OscillatorNode(gain!.context, { frequency: 300 })
    tone.connect(new GainNode(gain!.context, { gain: 0.3 })).connect(gain!)
    tone.start()
    await liveInput.recordTake(1, 1)
  })
  await isAt(strudel, 300, 'the new one')
  await strudel.alt('KeyZ')
  await isAt(strudel, 440, 'the one before')
})

test('cancels a take', async ({ strudel }) => {
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.alt('KeyV', 'Digit2')
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText(/take 2.*mic.*rec 0/s)
  await strudel.alt('KeyV', 'Digit2')
  await expect(mode(strudel)).toContainText('take 2 canceled')
  await strudel.alt('KeyC', 'Delete')
  await strudel.page.waitForTimeout(300)
  expect(await strudel.page.evaluate(() => liveInput.takes())).toEqual([])
})

test('imports audio files as takes, and exports them', async ({ strudel }) => {
  const choosing = strudel.page.waitForEvent('filechooser')
  await strudel.alt('KeyV', 'KeyI')
  const file = (name: string) => ({ name, mimeType: 'audio/wav', buffer: toneWav() })
  await (await choosing).setFiles([file('Take4.wav'), file('hum.wav')])
  await expect.poll(() => strudel.page.evaluate(() => liveInput.takes())).toEqual([1, 4])
  const names: string[] = []
  strudel.page.on('download', (download) => names.push(download.suggestedFilename()))
  await strudel.alt('KeyV', 'KeyE')
  await expect.poll(() => names.sort()).toEqual(['take1.wav', 'take4.wav'])
  await strudel.evaluate('setcps(1)\na: s("take4").note("c3")') // without the microphone
  await isAt(strudel, 523.25, 'corrected')
})

test('clears takes, and brings them back', async ({ strudel }) => {
  const takes = () => strudel.page.evaluate(() => liveInput.takes())
  const isThere = () => strudel.page.evaluate(() => !!getSound!('take2'))
  const choosing = strudel.page.waitForEvent('filechooser')
  await strudel.alt('KeyV', 'KeyI')
  const files = ['take1.wav', 'take2.wav', 'take3.wav'].map((name) => ({
    name,
    mimeType: 'audio/wav',
    buffer: toneWav(),
  }))
  await (await choosing).setFiles(files)
  await expect.poll(takes).toEqual([1, 2, 3])
  await strudel.alt('KeyV', 'Delete', 'Digit2')
  await expect(mode(strudel)).toContainText('take 2 cleared')
  expect(await takes()).toEqual([1, 3])
  expect(await isThere()).toBe(false)
  await strudel.reload()
  await expect.poll(takes).toEqual([1, 3])
  await strudel.alt('KeyV', 'Delete', 'Backspace')
  await expect.poll(takes).toEqual([])
  await strudel.alt('KeyZ')
  await expect.poll(takes).toEqual([1, 3])
  // the latest change first, of the takes or the scenes
  const scenes = () => strudel.page.evaluate(() => Object.keys(globalThis.__mixerState.scenes).length)
  await strudel.mixer((m) => m.storeScene(1))
  await strudel.alt('KeyV', 'Delete', 'Digit1')
  await expect.poll(takes).toEqual([3])
  await strudel.alt('KeyZ')
  await expect.poll(takes).toEqual([1, 3])
  expect(await scenes()).toBe(1)
  // once more does nothing, rather than going back to an older change
  await strudel.alt('KeyZ')
  expect(await scenes()).toBe(1)
  expect(await takes()).toEqual([1, 3])
  await strudel.mixer((m) => m.storeScene(2))
  await strudel.alt('KeyZ')
  expect(await scenes()).toBe(1)
})
