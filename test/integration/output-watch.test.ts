import { expect, test } from './strudel'

test('the output is opened again when the audio runs at half speed', async ({ strudel }) => {
  await strudel.evaluate('a: note("c3 e3").s("sine").clip(1).gain(knob("k", 0.8, 0, 1))')
  await strudel.expectAudible('a')
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    const ctx = g.getSuperdoughAudioController().audioContext
    const { get } = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime')!
    const start = get!.call(ctx)
    // a computer that slept, as far as the page can tell, until the output is back
    Object.defineProperty(ctx, 'currentTime', {
      configurable: true,
      get: () => start + (get!.call(ctx) - start) / 2,
    })
    g.sinks = []
    ctx.setSinkId = async (sink: unknown) => {
      g.sinks.push(sink)
      await (AudioContext.prototype as any).setSinkId.call(ctx, sink).catch((err: Error) => {
        // there is no output to go back to on a machine without one, such as a CI runner. It plays on without.
        if (sink !== '' || err.name !== 'NotFoundError') throw err
      })
      if (sink === '') delete ctx.currentTime
    }
  })
  const sinks = () => strudel.page.evaluate(() => (globalThis as any).sinks)
  await expect.poll(sinks, { timeout: 10_000 }).toEqual([{ type: 'none' }, ''])
  await strudel.expectAudible('a')
  await expect.poll(() => strudel.mixer((m) => m.diag().speed), { timeout: 10_000 }).toBeCloseTo(1, 1)
  expect(await sinks()).toHaveLength(2)
})
