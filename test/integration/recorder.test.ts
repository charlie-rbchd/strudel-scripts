import { readWav } from './files'
import { expect, type Strudel, test } from './strudel'

const mode = (strudel: Strudel) => strudel.overlay().locator('> div').last()

test('records what you hear, as one file', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.mixer((m) => m.setLaunchQuant(8)) // which it doesn't wait for
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('rec 0:01')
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

test('keeps a recording that was cut short by a reload', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('a: s("sine*8")')
  await strudel.expectAudible('a')
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('rec 0:05', { timeout: 10_000 })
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
  await expect(mode(strudel)).toContainText(/rec 0:04 was cut short/)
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
  await expect(mode(strudel)).toContainText('rec 0:03')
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
  await expect(mode(strudel)).toContainText('rec 0:03')
  await page.keyboard.down('Alt')
  await page.keyboard.down('KeyC')
  await expect(mode(strudel)).toContainText('RELEASE to save')
  await page.waitForTimeout(1500) // which isn't recorded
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
  expect(seconds).toBeLessThan(4.4)
  // one that was cut short can go too, and doesn't come back
  await strudel.alt('KeyC')
  await expect(mode(strudel)).toContainText('rec 0:03')
  await strudel.reload()
  await expect(mode(strudel)).toContainText('was cut short')
  await strudel.alt('KeyC', 'Backspace')
  await expect(mode(strudel)).not.toContainText('cut short')
  await strudel.reload()
  await page.waitForTimeout(500)
  await expect(mode(strudel)).not.toContainText('rec ')
  expect(saved).toHaveLength(1)
})
