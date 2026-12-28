import { expect, test } from './strudel'

// after Strudel is open, whose tests block the internet
test.beforeEach(({ strudel }) =>
  strudel.page.route('https://unpkg.com/hydra-synth', (route) =>
    route.fulfill({
      path: 'node_modules/hydra-synth/dist/hydra-synth.js',
      contentType: 'application/javascript',
      headers: { 'access-control-allow-origin': '*' },
    }),
  ),
)

test('hydra fills the window after it is resized', async ({ strudel }) => {
  const { page } = strudel
  // what hydra draws into, which then goes on its canvas
  const drawn = () =>
    page.evaluate(() => {
      const { width, height } = (globalThis as any).o0.getCurrent()
      return { width, height }
    })
  await strudel.evaluate('await initHydra()\ngradient().out()\na: s("sine")')
  expect(await drawn()).toEqual(page.viewportSize())
  for (const size of [
    { width: 700, height: 900 },
    { width: 1500, height: 600 },
  ]) {
    await page.setViewportSize(size)
    await expect.poll(drawn).toEqual(size)
    expect(await page.evaluate(() => document.querySelector<HTMLCanvasElement>('#hydra-canvas')!.width)).toBe(
      size.width,
    )
  }
})

test('my own prebake keeps hydra when the audio stops, until it is stopped again', async ({ strudel }) => {
  const { page } = strudel
  const canvas = page.locator('#hydra-canvas')
  const stop = () => page.locator('.cm-content').press('Control+.')
  const time = () => page.evaluate(() => (globalThis as any).time as number) // of hydra, NaN once `speed` isn't a number
  const HYDRA = 'await initHydra()\nosc(3).out()\na: s("sine")'

  await strudel.evaluate(HYDRA)
  await strudel.expectAudible('a')
  await stop()
  await strudel.expectSilent('a')
  await expect(canvas).toHaveCount(1)
  const stopped = await time()
  await expect.poll(time).toBeGreaterThan(stopped)
  await stop()
  await expect(canvas).toHaveCount(0)

  await strudel.evaluate(HYDRA)
  await stop()
  await strudel.evaluate('a: s("sine")') // without hydra, so the next stop is the last one
  await expect(canvas).toHaveCount(1)
  await stop()
  await expect(canvas).toHaveCount(0)
})
