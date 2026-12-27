import { pitch, test } from './microphone'
import { expect, type Strudel, listen } from './strudel'

const at = (strudel: Strudel, hz: number, message = '') =>
  listen(async () => Math.abs((await pitch(strudel)) - hz), { message }).toBeLessThan(1)

test.describe('with the microphone', () => {
  test.use({ permissions: ['microphone'] })
  test.beforeEach(({ strudel }) => strudel.mixer(() => liveInput.start()))

  test('makes any sound follow the voice', async ({ strudel }) => {
    for (const [sound, hz] of [
      ['s("sawtooth").note("a3")', 220],
      ['s("supersaw").unison(1).note("e4")', 329.63],
      ['s("sawtooth").note("a3").lpf(2000).room(.2)', 220],
    ] as const) {
      await strudel.evaluate(`a: ${sound}.vocoder(16)`)
      await strudel.expectAudible('a')
      await at(strudel, hz, sound)
    }
    await strudel.mixer(() => liveInput.setGate(0))
    await strudel.expectSilent('a')
    await strudel.mixer(() => liveInput.setGate(-100))
    await strudel.expectAudible('a')
  })

  test('lets go of the voice after each note', async ({ strudel, page }) => {
    // as many as are connected to the input, and not disconnected yet
    await strudel.page.evaluate(() => {
      const { gain } = globalThis.__liveInput!
      const g = globalThis as any
      g.connected = new Set()
      const [connect, disconnect] = [gain!.connect.bind(gain) as any, gain!.disconnect.bind(gain) as any]
      gain!.connect = (node: any, ...rest: any[]) => (g.connected.add(node), connect(node, ...rest))
      ;(gain as any).disconnect = (node: any) => (g.connected.delete(node), disconnect(node))
    })
    await strudel.evaluate('a: s("sawtooth*8").vocoder(16)')
    await strudel.expectAudible('a')
    await strudel.page.waitForTimeout(2500)
    const connected = await strudel.page.evaluate(() => (globalThis as any).connected.size as number)
    expect(connected).toBeGreaterThan(0)
    expect(connected).toBeLessThan(8)
    // also when the page is busy, or when the voice goes first. An error on the page fails the test.
    const devtools = await page.context().newCDPSession(page)
    await devtools.send('Emulation.setCPUThrottlingRate', { rate: 6 })
    await page.waitForTimeout(2000)
    await strudel.mixer(() => liveInput.stop())
    await page.waitForTimeout(1000)
  })
})

test('takes the voice from a bus, without the microphone', async ({ strudel }) => {
  const voice = 'v: s("sawtooth*4").note("c3").pan(1).bus(1).dry(0)\n'
  await strudel.evaluate(voice + 'a: s("sawtooth").note("a3").vocoder(16).vocoderbus(1)')
  await strudel.expectAudible('a')
  await at(strudel, 220)
  await strudel.evaluate('a: s("sawtooth").note("a3").vocoder(16).vocoderbus(2)')
  await strudel.expectSilent('a')
  await strudel.evaluate('a: s("sawtooth").note("a3").vocoder(16)') // the live input is off
  await strudel.expectSilent('a')
  await strudel.evaluate('a: s("sawtooth").note("a3")')
  await strudel.expectAudible('a')
})
