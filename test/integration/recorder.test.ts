import type { Download } from '@playwright/test'
import { readWav } from './files'
import { expect, type Strudel, test } from './strudel'

const mode = (strudel: Strudel) => strudel.dock().locator('> div').last()
// until it has recorded for some seconds. Not until the mode line shows that second, which could be missed.
const hasRecorded = (strudel: Strudel, seconds: number) =>
  expect
    .poll(async () => +(/rec 0:(\d\d)/.exec((await mode(strudel).textContent())!)?.[1] ?? 0), {
      timeout: 15_000,
      intervals: [100],
    })
    .toBeGreaterThanOrEqual(seconds)

test('records what you hear, as one file', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.mixer((m) => m.setLaunchQuant(8)) // which it doesn't wait for
  await strudel.alt('KeyC')
  await hasRecorded(strudel, 1)
  await strudel.mixer((m) => m.setLaunchQuant(0))
  await strudel.alt('Digit1')
  await strudel.expectSilent('a')
  await page.waitForTimeout(1000)
  // it goes on with a new output, and with other code
  await page.evaluate(() => (globalThis as any).getSuperdoughAudioController().reset())
  await strudel.evaluate('late: s("triangle*8")')
  await strudel.expectAudible('late')
  await page.waitForTimeout(1000)
  const downloading = page.waitForEvent('download')
  await strudel.alt('KeyC')
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/^recording-\d{4}-\d\d-\d\d\.wav$/)
  await expect(mode(strudel)).toContainText('recording saved')

  const { seconds, loud } = await readWav(download)
  expect(seconds).toBeGreaterThan(3)
  expect(loud(0, 0.8)).toBeGreaterThan(0.01)
  // muted for a while, in the middle
  const tenths = Array.from({ length: Math.floor(seconds * 10) }, (_, i) =>
    loud(i / 10, (i + 1) / 10) < 0.001 ? '-' : 'x',
  )
  expect(tenths.join('')).toMatch(/x-{8,}x/)
  expect(loud(seconds - 0.5, seconds)).toBeGreaterThan(0.01)
})

test('records each track as well, which add up to the mix', async ({ strudel }) => {
  const { page } = strudel
  const saved: Download[] = []
  page.on('download', (download) => saved.push(download))
  const b = 'b: s("sawtooth*8").room(.3).delay(.3).lpf(knob("b.lpf", 900, 100, 5000))'
  await strudel.evaluate(
    `a: s("sine*8")\n${b}\nc: s("sine*8").gain(0)\nd: s("sine*4").orbit(9)\ne: s("sine*3").orbit(9)`,
  )
  await strudel.expectAudible('b')
  await strudel.alt('Shift', 'KeyC')
  await expect(mode(strudel)).toContainText('rec tracks 0:0')
  await page.waitForTimeout(1000)
  await strudel.alt('Digit1')
  await strudel.expectSilent('a')
  await page.waitForTimeout(700)
  await strudel.evaluate(`a: s("sine*8")\n${b}\nlate: s("triangle*8")`)
  await strudel.expectAudible('late')
  await page.waitForTimeout(700)
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('recording saved, and 4 tracks')
  await expect.poll(() => saved.length).toBe(5)
  await page.waitForTimeout(500)

  const names = saved.map((download) =>
    download
      .suggestedFilename()
      .replace(/^recording-[\d-]+|\.wav$/g, '')
      .trim(),
  )
  expect(names.slice().sort()).toEqual(['', 'a', 'b', 'd + e', 'late']) // c was silent
  const files = Object.fromEntries(await Promise.all(saved.map(async (x, i) => [names[i], await readWav(x)] as const)))
  const { '': mix, a, late, ...others } = files
  const end = mix.seconds
  for (const one of Object.values(files)) expect(one.samples.length).toBe(mix.samples.length)
  expect(a.loud(0, 0.8)).toBeGreaterThan(0.01)
  expect(a.loud(end - 0.5, end)).toBeLessThan(0.001) // muted
  expect(late.loud(0, 1)).toBe(0)
  expect(late.loud(end - 0.5, end)).toBeGreaterThan(0.01)
  const tracks = [a, late, ...Object.values(others)]
  const off = mix.samples.reduce(
    (most, x, i) => Math.max(most, Math.abs(x - tracks.reduce((sum, { samples }) => sum + samples[i], 0))),
    0,
  )
  expect(off).toBeLessThan(1e-4)
})

test('keeps a recording that was cut short by a reload', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.alt('KeyC')
  await hasRecorded(strudel, 5)
  const parts = () =>
    page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open('mixer-recording', 1)
        request.onsuccess = () => resolve(request.result)
      })
      const request = db.transaction('parts').objectStore('parts').count()
      await new Promise((resolve) => (request.onsuccess = resolve))
      db.close()
      return request.result
    })
  expect(await parts()).toBeGreaterThanOrEqual(2)
  await strudel.reload()
  await expect(mode(strudel)).toContainText(/rec 0:0[4-9] cut short/)
  const downloading = page.waitForEvent('download')
  await strudel.alt('KeyC')
  const { seconds, loud } = await readWav(await downloading)
  expect(seconds).toBeGreaterThan(3.9)
  expect(loud(0, 1)).toBeGreaterThan(0.01)
  expect(loud(3, 3.9)).toBeGreaterThan(0.01)
  await expect(mode(strudel)).not.toContainText('cut short')
  // it was saved, so it doesn't come back
  await strudel.reload()
  await expect.poll(parts).toBe(0)
  await expect(mode(strudel)).not.toContainText('rec ')
})

test('saves a recording when the prebake is evaluated again', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.alt('KeyC')
  await hasRecorded(strudel, 3)
  const downloading = page.waitForEvent('download')
  await strudel.evaluatePrebake()
  expect((await readWav(await downloading)).seconds).toBeGreaterThan(3)
  await page.waitForTimeout(300)
  await expect(mode(strudel)).not.toContainText('rec ')
})

test('deletes a recording instead of saving it, which can be undone', async ({ strudel }) => {
  const { page } = strudel
  const saved: string[] = []
  page.on('download', (download) => saved.push(download.suggestedFilename()))
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.alt('KeyC')
  await hasRecorded(strudel, 3)
  await page.keyboard.down('Alt')
  await page.keyboard.down('KeyC')
  await expect(mode(strudel)).toContainText('RELEASE to save')
  await page.waitForTimeout(3000) // which isn't recorded
  expect(saved).toEqual([])
  await page.keyboard.press('Delete')
  await page.keyboard.up('KeyC')
  await page.keyboard.up('Alt')
  await expect(mode(strudel)).toContainText('recording deleted')
  expect(saved).toEqual([])
  const downloading = page.waitForEvent('download')
  await strudel.alt('KeyZ')
  const { seconds } = await readWav(await downloading)
  expect(seconds).toBeGreaterThan(3)
  expect(seconds).toBeLessThan(5.8)
  // one that was cut short can go too, and doesn't come back
  await strudel.alt('KeyC')
  await hasRecorded(strudel, 3)
  await strudel.reload()
  await expect(mode(strudel)).toContainText('cut short')
  await strudel.alt('KeyC', 'Backspace')
  await expect(mode(strudel)).not.toContainText('cut short')
  await strudel.reload()
  await page.waitForTimeout(500)
  await expect(mode(strudel)).not.toContainText('rec ')
  expect(saved).toHaveLength(1)
})

test('a tap that stops a recording leaves time to delete it, until you let go of alt', async ({ strudel }) => {
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  const { keyboard } = strudel.page
  await keyboard.down('Alt')
  await keyboard.press('KeyC')
  await expect(mode(strudel)).toContainText('rec 0:0')
  await strudel.page.waitForTimeout(500)
  await keyboard.press('KeyC')
  await expect(mode(strudel)).toContainText('RELEASE to save')
  await keyboard.press('Delete')
  await expect(mode(strudel)).toContainText('recording deleted')
  await keyboard.press('KeyC') // it starts again at once
  await expect(mode(strudel)).toContainText('rec 0:0')
  await strudel.page.waitForTimeout(500)
  await keyboard.press('KeyC')
  await expect(mode(strudel)).toContainText('RELEASE to save')
  const downloading = strudel.page.waitForEvent('download')
  await keyboard.up('Alt')
  await downloading
})
