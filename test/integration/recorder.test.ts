import { readWav } from './files'
import { expect, type Strudel, test } from './strudel'

const mode = (strudel: Strudel) => strudel.overlay().locator('> div').last()

test('records what you hear, as one file', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('REC 0:01')
  await strudel.alt('Digit1')
  await page.waitForTimeout(1000)
  // it goes on with a new output, and with other code
  await page.evaluate(() => (globalThis as any).getSuperdoughAudioController().reset())
  await strudel.evaluate('late: s("triangle*8")')
  await page.waitForTimeout(1000)
  const downloading = page.waitForEvent('download')
  await strudel.alt('KeyC')
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/^recording-\d{4}-\d\d-\d\d\.wav$/)
  await expect(mode(strudel)).toContainText('recording saved')

  const { seconds, loud } = await readWav(download)
  expect(seconds).toBeGreaterThan(3)
  expect(loud(0, 0.8)).toBeGreaterThan(0.01)
  expect(loud(1.6, 1.9)).toBeLessThan(0.001) // muted
  expect(loud(seconds - 0.5, seconds)).toBeGreaterThan(0.01)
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
  const { seconds, samples, rate } = await readWav(await downloading)
  expect(seconds % 2).toBeCloseTo(0, 3)
  expect(samples.findIndex((x) => Math.abs(x) > 0.001) / 2 / rate).toBeLessThan(0.01) // the note on the beat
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

test('keeps a recording that was cut short by a reload', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('REC 0:05', { timeout: 10_000 })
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
  expect(await parts()).toBe(2)
  await strudel.reload()
  await expect(mode(strudel)).toContainText(/REC 0:04 was cut short/)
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
  await expect(mode(strudel)).not.toContainText('REC')
})

test('saves a recording when the prebake is evaluated again', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('REC 0:03')
  const downloading = page.waitForEvent('download')
  await strudel.evaluatePrebake()
  expect((await readWav(await downloading)).seconds).toBeGreaterThan(3)
  await page.waitForTimeout(300)
  await expect(mode(strudel)).not.toContainText('REC')
})
