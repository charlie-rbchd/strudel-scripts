import type { Page } from '@playwright/test'
import { expect, listen, test } from './strudel'

// remember the nodes of our synths, and which of them have ended
const watch = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as any
    g.nodes = []
    g.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...args)
        if (!/^(dco|resonator)/.test(args[1])) return
        g.nodes.push(this)
        const { postMessage } = this.port
        this.port.postMessage = (...message: any[]) => {
          ;(this as any).ended = true
          postMessage.apply(this.port, message as any)
        }
      }
    }
  })
const ringing = (page: Page) => page.evaluate(() => (globalThis as any).nodes.filter((n: any) => !n.ended).length)

for (const sound of ['dco', 'string'])
  test(`a note of ${sound} slides from the one before it`, async ({ strudel }) => {
    await watch(strudel.page)
    await strudel.evaluate(`a: note("<c3 c4>").s("${sound}").glide(1).damping(1).cps(1)`)
    await strudel.page.waitForFunction(() => (globalThis as any).nodes.length > 1)
    const seen = await strudel.page.evaluate(async () => {
      const node = (globalThis as any).nodes[1]
      const values: number[] = []
      for (let i = 0; i < 80; i++) {
        values.push(Math.abs(node.parameters.get('glide').value))
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      return values
    })
    expect(Math.max(...seen)).toBeGreaterThan(50)
    expect(seen.at(-1)).toBeLessThan(Math.max(...seen))
  })

test('plucked and struck notes ring until they are over, or for as long as clip says', async ({ strudel }) => {
  await watch(strudel.page)
  const sounds = ['modal', 'string', 'sympathetic']
  await strudel.evaluate(sounds.map((s) => `${s}: note("c3 ~!7").slow(8).s("${s}").damping(.7)`).join('\n'))
  await Promise.all(sounds.map((track) => strudel.expectAudible(track)))
  await strudel.page.waitForTimeout(600) // the notes are held for half a second
  for (const track of sounds) expect(await strudel.peak(await strudel.orbitOf(track), 200)).toBeGreaterThan(0.001)
  expect(await ringing(strudel.page)).toBe(3)
  await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
  await listen(() => ringing(strudel.page), { timeout: 20_000 }).toBeLessThanOrEqual(1) // sympathetic rings longer
  await strudel.evaluate('a: note("c4 ~!31").slow(4).s("string").damping(1).clip(1)')
  await strudel.expectAudible('a')
  await strudel.expectSilent('a')
})

test('the oldest notes make place when too many ring', async ({ strudel }) => {
  await watch(strudel.page)
  await strudel.evaluate('a: note("c3*16").s("sympathetic").damping(1)')
  await strudel.page.waitForFunction(() => (globalThis as any).nodes.length > 30)
  expect(await ringing(strudel.page)).toBeLessThan(14) // 4, those that are planned, and those that just faded
})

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
