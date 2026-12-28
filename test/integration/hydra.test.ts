import { expect, test } from './strudel'

test('hydra fills the window after it is resized', async ({ strudel }) => {
  const { page } = strudel
  await page.route('https://unpkg.com/hydra-synth', (route) =>
    route.fulfill({
      path: 'node_modules/hydra-synth/dist/hydra-synth.js',
      contentType: 'application/javascript',
      headers: { 'access-control-allow-origin': '*' },
    }),
  )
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
