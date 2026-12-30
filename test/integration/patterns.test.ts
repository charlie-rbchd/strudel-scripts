import { readFileSync } from 'node:fs'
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

test('open takes the notes of any scale of Strudel', async ({ strudel }) => {
  const play = (scale: string, count: number) =>
    strudel.page.evaluate(
      ([scale, count]) => {
        const g = globalThis as any
        const line = g.n(g.mini('0 1 2 3 4 5 6 7')).scale(g.mini(scale))
        const show = (pat: any) =>
          pat
            .queryArc(0, 1)
            .map((hap: any) => hap.value.note)
            .join(' ')
        return count ? show(line.open(count)) : show(line)
      },
      [scale, count] as const,
    )
  expect(await play('C:minor', 3)).toBe('C3 Eb3 Eb3 G3 G3 G3 C4 C4')
  expect(await play('F#4:major', 2)).toBe('F#4 F#4 C#5 C#5 C#5 C#5 F#5 F#5')
  expect(await play('C:major:blues', 2)).toBe('C3 C3 C3 G3 G3 G3 C4 C4')
  for (const scale of ['C:minor', 'Bb2:minor:pentatonic', 'E:chromatic', 'Cb4:bebop:major'])
    expect(await play(scale, 12)).toBe(await play(scale, 0))
  await strudel.evaluate('a: n("0 .. 7").scale("C:minor").open(3).s("sine")')
  await strudel.expectAudible('a')
  expect(strudel.problems).toEqual([])
})

test('the examples of the manual play', async ({ strudel }) => {
  const manual = readFileSync(new URL('../../MANUAL.md', import.meta.url), 'utf8')
  const [, part] = /\n## Patterns\n([^]*?)\n## /.exec(manual)!
  const examples = [...part.matchAll(/```js\n([^]*?)```/g)].map(([, code]) => code)
  expect(examples).toHaveLength(4)
  await strudel.evaluate(examples.join('\n'))
  for (const track of ['guitar', 'harp', 'drift', 'hold', 'back', 'bloom', 'tide', 'steps', 'swarm', 'accents'])
    await strudel.expectAudible(track)
})
