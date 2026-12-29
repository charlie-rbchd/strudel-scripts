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
        if (!/^(dco|complex|resonator)/.test(args[1])) return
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

for (const sound of ['dco', 'complex', 'string'])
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

test('a complex oscillator is a sine as loud as that of Strudel, and everything moves it', async ({ strudel }) => {
  const errors: string[] = []
  strudel.page.on(
    'console',
    (msg) => /error|failed|Could not/i.test(msg.type() + msg.text()) && errors.push(msg.text()),
  )
  await watch(strudel.page)
  await strudel.hold('a: note("c3").s("complex").slow(64)\nb: note("c3").s("sine").slow(64)')
  const [ours, theirs] = [
    await strudel.peak(await strudel.orbitOf('a')),
    await strudel.peak(await strudel.orbitOf('b')),
  ]
  expect(ours / theirs).toBeGreaterThan(0.6)
  expect(ours / theirs).toBeLessThan(1.6)
  await strudel.reload() // those notes go on for a long time
  await watch(strudel.page)
  await strudel.evaluate(
    'a: note("c3*8").s("complex").warp(.3).foldbias(.5).foldwidth(1).cross(.5).crossratio(2).crossback(.4).selfmod(.2).crossfold(.3).complexsub(.3)' +
      '.warpenv(.5).warpdecay(.1).warprate(2).vib(5).fm(2).penv(12).pattack(.1).release(.1).glide(.1)' +
      '.lfo({ c: "warp", r: 3, da: .2 })',
  )
  await strudel.expectAudible('a')
  await strudel.page.waitForTimeout(1500)
  await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
  await listen(() => ringing(strudel.page)).toBe(0)
  expect(errors).toEqual([])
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
