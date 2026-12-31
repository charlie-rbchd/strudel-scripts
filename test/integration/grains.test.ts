import { readWav } from './files'
import { expect, listen, type Strudel, test } from './strudel'

// the loudest the whole mix gets
const loudest = (strudel: Strudel, ms = 300) =>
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
interface Sound {
  samples: Float32Array
  rate: number // of the audio, which differs between computers
}
const leftOf = ({ samples, rate }: Sound): Sound => ({ samples: samples.filter((_, i) => i % 2 === 0), rate })
const record = async (strudel: Strudel, ms: number) => {
  await strudel.alt('KeyC')
  await strudel.page.waitForTimeout(ms)
  const downloading = strudel.page.waitForEvent('download')
  await strudel.alt('KeyC')
  return leftOf(await readWav(await downloading))
}
// how much there is of a frequency, in pieces, as grains can cancel each other out
const level = ({ samples, rate }: Sound, hz: number) => {
  const size = rate / 10
  let sum = 0
  for (let from = 0; from + size <= samples.length; from += size) {
    let [re, im] = [0, 0]
    for (let i = 0; i < size; i++) {
      re += samples[from + i] * Math.cos((2 * Math.PI * hz * i) / rate)
      im += samples[from + i] * Math.sin((2 * Math.PI * hz * i) / rate)
    }
    sum += (2 * Math.hypot(re, im)) / size
  }
  return sum / Math.floor(samples.length / size)
}
const RINGS = 'a: note("a4").s("sine").slow(64)'
const HIGHER = '.grains(1).graindensity(16).grainsize(.2).grainpitch(12)'

test('puts grains on a track, and leaves the others alone', async ({ strudel }) => {
  await strudel.hold(`setcps(1)\na: note("a3*2").s("sine")${HIGHER}\nb: note("a5").s("sine").slow(64)`, {
    tracks: ['a', 'b'],
  })
  await strudel.page.waitForTimeout(1500)
  const samples = await record(strudel, 2000)
  expect(level(samples, 440)).toBeGreaterThan(4 * level(samples, 220))
  expect(level(samples, 1760)).toBeLessThan(0.2 * level(samples, 880))
})

test('puts grains on the whole mix, and a knob brings them in', async ({ strudel }) => {
  await strudel.hold(`${RINGS}\nmaster(x => x${HIGHER.replace('(1)', "(knob('master.grains', 0, 0, 1))")})`)
  const before = await record(strudel, 1000)
  expect(level(before, 880)).toBeLessThan(0.01 * level(before, 440))
  await strudel.mixer((m) => m.set('master.grains', 1))
  await strudel.page.waitForTimeout(500)
  const after = await record(strudel, 1500)
  expect(level(after, 880)).toBeGreaterThan(4 * level(after, 440))
})

test('grains of a note that rings follow a knob, and the next notes turn them off', async ({ strudel }) => {
  await strudel.hold(`${RINGS}${HIGHER.replace('(1)', "(knob('a.grains', 0, 0, 1))")}`)
  const before = await record(strudel, 1000)
  expect(level(before, 880)).toBeLessThan(0.01 * level(before, 440))
  await strudel.mixer((m) => m.set('a.grains', 1))
  await strudel.page.waitForTimeout(500)
  const after = await record(strudel, 1500)
  expect(level(after, 880)).toBeGreaterThan(4 * level(after, 440))
  await strudel.evaluate('setcps(1)\na: note("a4*4").s("sine")')
  await strudel.page.waitForTimeout(2500)
  const off = await record(strudel, 1000)
  expect(level(off, 880)).toBeLessThan(0.05 * level(off, 440))
})

test('frozen grains go on after the notes, but not on a muted track, or once it stops', async ({ strudel }) => {
  const frozen = (gain: number, freeze: number) =>
    `setcps(1)\na: note("a4*4").s("sine").gain(${gain}).grains(1).graindelay(.25).grainfreeze(${freeze})`
  await strudel.evaluate(frozen(0.8, 0))
  await strudel.expectAudible('a')
  await strudel.page.waitForTimeout(1500)
  await strudel.evaluate(frozen(0.8, 1))
  await strudel.page.waitForTimeout(1000)
  await strudel.evaluate(frozen(0, 1))
  await strudel.page.waitForTimeout(2500)
  expect(await loudest(strudel)).toBeGreaterThan(0.02)
  await strudel.alt('Digit1')
  await listen(() => loudest(strudel)).toBeLessThan(0.0001)
  await strudel.alt('Digit1')
  await listen(() => loudest(strudel)).toBeGreaterThan(0.02)
  await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
  await listen(() => loudest(strudel)).toBeLessThan(0.0001)
})

test('grains that are frozen from the start wait for a sound, also after a stop', async ({ strudel }) => {
  const code = 'setcps(1)\na: note("a4*4").s("sine").grains(1).graindensity(8).graindelay(.25).grainfreeze(1)'
  for (let i = 0; i < 2; i++) {
    await strudel.evaluate(code)
    await strudel.expectAudible('a')
    await strudel.page.waitForTimeout(1500)
    expect(level(await record(strudel, 1000), 440)).toBeGreaterThan(0.02)
    await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
    await listen(() => loudest(strudel)).toBeLessThan(0.0001)
  }
})

test('frozen grains wear out as they play', async ({ strudel }) => {
  const code = (freeze: number) =>
    `setcps(1)\na: note("a7*4").s("sine").grains(1).graindelay(.25).grainfreeze(${freeze}).grainwear(1)`
  await strudel.evaluate(code(0))
  await strudel.expectAudible('a')
  await strudel.page.waitForTimeout(1500)
  await strudel.evaluate(code(1))
  await strudel.page.waitForTimeout(700)
  const fresh = await loudest(strudel)
  expect(fresh).toBeGreaterThan(0.02)
  await listen(() => loudest(strudel), { timeout: 20000 }).toBeLessThan(fresh * 0.3)
})

test('stays in place when the djf comes in after it', async ({ strudel }) => {
  await strudel.hold(`setcps(1)\na: note("a4*4").s("sine")${HIGHER}`)
  await strudel.evaluate(`setcps(1)\na: note("a4*4").s("sine").djf(.5)${HIGHER}`)
  await strudel.page.waitForTimeout(2500)
  const samples = await record(strudel, 1500)
  expect(level(samples, 880)).toBeGreaterThan(4 * level(samples, 440))
})

test('come in with a fill, with what was heard before it', async ({ strudel }) => {
  const { keyboard } = strudel.page
  await strudel.hold(`setcps(1)\na: note("a4*4").s("sine")${HIGHER.replace('(1)', '(0)')}.fill(x => x.grains(1))`)
  const before = await record(strudel, 1000)
  expect(level(before, 880)).toBeLessThan(0.05 * level(before, 440))
  await keyboard.down('Alt')
  await keyboard.down('KeyF')
  await strudel.page.waitForTimeout(2500)
  await keyboard.press('KeyC')
  await strudel.page.waitForTimeout(1500)
  const downloading = strudel.page.waitForEvent('download')
  await keyboard.press('KeyC')
  await keyboard.up('KeyF')
  await keyboard.up('Alt')
  const during = leftOf(await readWav(await downloading))
  expect(level(during, 880)).toBeGreaterThan(4 * level(during, 440))
})

const EACH = '.grains(1).graindensity(4).grainsize(.2)'
test('give each grain a value of its own, which a knob in it moves at once', async ({ strudel }) => {
  // the pitch of the grain at each beat, in semitones above the note
  const pitches = async (among: number[]) => {
    const sound = await record(strudel, 4000)
    const size = sound.rate / 10
    const heard: number[] = []
    for (let from = 0; from + size <= sound.samples.length; from += size / 2) {
      const piece = { samples: sound.samples.slice(from, from + size), rate: sound.rate }
      const levels = among.map((up) => level(piece, 440 * 2 ** (up / 12)))
      const most = Math.max(...levels)
      const up = among[levels.indexOf(most)]
      if (most > 0.05 && heard.at(-1) !== up) heard.push(up)
    }
    return heard
  }
  await strudel.hold(`setcps(1)\n${RINGS}${EACH}.grainpitch("0 7 12".add(knob('up', 0, 0, 5)).perGrain())`)
  await strudel.page.waitForTimeout(1000)
  const before = (await pitches([0, 5, 7, 12, 17])).join()
  expect(before).toContain('0,7,12,0,7,12')
  await strudel.mixer((m) => m.set('up', 5))
  await strudel.page.waitForTimeout(500)
  expect((await pitches([0, 5, 7, 12, 17])).join()).toContain('5,12,17,5,12,17')
})

test('give each grain of the whole mix a value of its own', async ({ strudel }) => {
  await strudel.hold(`setcps(1)\n${RINGS}\nmaster(x => x${EACH}.grainpitch("0 12".perGrain()))`)
  await strudel.page.waitForTimeout(1500)
  const sound = await record(strudel, 2000)
  expect(level(sound, 880)).toBeGreaterThan(0.3 * level(sound, 440))
  expect(level(sound, 440)).toBeGreaterThan(0.3 * level(sound, 880))
  await strudel.evaluate(`setcps(1)\n${RINGS}\nmaster(x => x${EACH}.grainpitch(12))`)
  await strudel.page.waitForTimeout(1500)
  const after = await record(strudel, 2000)
  expect(level(after, 440)).toBeLessThan(0.05 * level(after, 880))
})
