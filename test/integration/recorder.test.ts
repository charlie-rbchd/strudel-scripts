import { execFileSync } from 'node:child_process'
import type { Download } from '@playwright/test'
import { expect, type Strudel, test } from './strudel'

// the files of a recording, by name, as interleaved samples
async function unpack(download: Download) {
  const path = await download.path()
  const unzip = (...args: string[]) => execFileSync('unzip', args, { maxBuffer: 1e9 })
  unzip('-tq', path) // fails when a checksum is wrong
  const names = unzip('-Z1', path).toString().trim().split('\n').sort()
  return names.map((name) => {
    const wav = unzip('-p', path, name)
    const rate = wav.readUInt32LE(24)
    const samples = new Float32Array(new Uint8Array(wav.subarray(56)).buffer)
    const loud = (from: number, to: number) =>
      samples.subarray(from * rate * 2, to * rate * 2).reduce((most, x) => Math.max(most, Math.abs(x)), 0)
    return { name, seconds: samples.length / 2 / rate, samples, loud }
  })
}
const mode = (strudel: Strudel) => strudel.overlay().locator('> div').last()

test('records what you hear, as a file for each track', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('a: s("sine*8")\nb: s("sawtooth*8")\nc: s("sine*8").gain(0)')
  await strudel.expectAudible('a')
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('REC 0:01')
  await strudel.alt('Digit1')
  await page.waitForTimeout(500)
  await strudel.evaluate('a: s("sine*8")\nb: s("sawtooth*8")\nlate: s("triangle*8")')
  await page.waitForTimeout(700)
  const downloading = page.waitForEvent('download')
  await strudel.alt('KeyC')
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/^recording-\d{4}-\d\d-\d\d\.zip$/)
  await expect(mode(strudel)).toContainText('recording saved')

  const files = await unpack(download)
  expect(files.map((f) => f.name)).toEqual(['a.wav', 'b.wav', 'late.wav', 'mix.wav']) // c was silent
  const [a, b, late, mix] = files
  expect(new Set(files.map((f) => f.samples.length)).size).toBe(1)
  const end = a.seconds
  expect(a.loud(0, 0.8)).toBeGreaterThan(0.01)
  expect(a.loud(end - 0.5, end)).toBeLessThan(0.001) // muted
  expect(b.loud(end - 0.5, end)).toBeGreaterThan(0.01)
  expect(late.loud(0, 1)).toBe(0)
  expect(late.loud(end - 0.5, end)).toBeGreaterThan(0.01)
  // sample for sample, the tracks together are the mix
  const off = mix.samples.reduce(
    (most, x, i) => Math.max(most, Math.abs(x - a.samples[i] - b.samples[i] - late.samples[i])),
    0,
  )
  expect(off).toBeLessThan(1e-4)
})

test('starts and ends on the launch boundary', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('setcps(1)\na: s("sawtooth ~").decay(.1).sustain(0)')
  await strudel.expectAudible('a')
  await strudel.mixer((m) => m.setLaunchQuant(2))
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('REC waits')
  await expect(mode(strudel)).toContainText('REC 0:00')
  const downloading = page.waitForEvent('download')
  await strudel.alt('KeyC')
  const [a] = await unpack(await downloading)
  expect(a.seconds % 2).toBeCloseTo(0, 3)
  const first = a.samples.findIndex((x) => Math.abs(x) > 0.001) / 2 / (a.samples.length / 2 / a.seconds)
  expect(first).toBeLessThan(0.01) // the note on the beat
})

test('is canceled when it stops before it starts', async ({ strudel }) => {
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.mixer((m) => m.setLaunchQuant(8))
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('REC waits')
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('recording canceled')
})
