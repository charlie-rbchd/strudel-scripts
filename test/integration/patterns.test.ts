import { expect, test } from './strudel'

test('strum starts the notes of a chord one after the other, in seconds', async ({ strudel }) => {
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    g.starts = []
    g.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...args)
        if (args[1].startsWith('resonator')) g.starts.push(args[2]!.processorOptions.start)
      }
    }
  })
  await strudel.evaluate('a: note("[c3,e3,g3]*2").strum("<.2 -.2>*2").s("string").cps(.5)')
  await strudel.page.waitForFunction(() => (globalThis as any).starts.length > 8)
  const starts: number[] = await strudel.page.evaluate(() =>
    (globalThis as any).starts.sort((a: number, b: number) => a - b),
  )
  const apart = starts.slice(1, 9).map((time, i) => time - starts[i])
  for (const gap of apart) expect(Math.min(Math.abs(gap - 0.1), Math.abs(gap - 0.8))).toBeLessThan(0.01)
  await strudel.expectAudible('a')
  expect(strudel.problems).toEqual([])
})
