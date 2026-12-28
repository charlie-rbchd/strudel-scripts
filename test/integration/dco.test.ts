import { readFileSync } from 'node:fs'
import { readWav } from './files'
import { expect, listen, type Strudel, test } from './strudel'

// a second of what plays, once it does: the amplitude at each multiple of a frequency
const harmonics = async (strudel: Strudel, hz: number) => {
  await strudel.alt('KeyC')
  await strudel.page.waitForTimeout(1600)
  const downloading = strudel.page.waitForEvent('download')
  await strudel.alt('KeyC')
  const { rate, samples } = await readWav(await downloading)
  return [1, 2, 3, 4].map((n) => {
    let [re, im] = [0, 0]
    for (let i = 0; i < rate; i++) {
      const window = 1 - Math.cos((2 * Math.PI * i) / rate)
      re += window * samples[i * 2] * Math.cos((2 * Math.PI * n * hz * i) / rate)
      im += window * samples[i * 2] * Math.sin((2 * Math.PI * n * hz * i) / rate)
    }
    return (2 * Math.hypot(re, im)) / rate
  })
}
const C3 = 130.813

test('plays a ramp as loud as a sawtooth', async ({ strudel }) => {
  await strudel.hold('a: note("c3").s("dco").slow(64)')
  const dco = await harmonics(strudel, C3)
  await strudel.reload()
  await strudel.hold('a: note("c3").s("sawtooth").slow(64)')
  const sawtooth = await harmonics(strudel, C3)
  dco.forEach((level, i) => expect(level / sawtooth[i]).toBeCloseTo(1, 1))
})

test('mixes its waves while a note rings, with the sub an octave lower', async ({ strudel }) => {
  const knobs = ".dcoramp(knob('ramp', 1, 0, 1)).dcopulse(knob('pulse', 0, 0, 1)).dcosub(knob('sub', 0, 0, 1)).pw(0)"
  await strudel.hold(`a: note("c3").s("dco")${knobs}.slow(64)`)
  const [none, first, , second] = await harmonics(strudel, C3 / 2)
  expect(first).toBeGreaterThan(0.01)
  expect(second / first).toBeCloseTo(0.5, 1)
  expect(none / first).toBeLessThan(0.01)
  const set = async (values: Record<string, number>) => {
    await strudel.page.evaluate((v) => Object.entries(v).forEach((x) => (globalThis as any).mixer.set(...x)), values)
    await strudel.page.waitForTimeout(200)
  }
  await set({ ramp: 0, sub: 1 })
  const sub = await harmonics(strudel, C3 / 2)
  expect(sub[0] / first).toBeCloseTo(2, 1)
  expect(sub[1] / first).toBeLessThan(0.01)
  await set({ sub: 0, pulse: 1 })
  const pulse = await harmonics(strudel, C3 / 2)
  expect(pulse[1] / first).toBeCloseTo(2, 1)
  expect(pulse[3] / first).toBeLessThan(0.01)
})

test.describe('without the mixer', () => {
  const LINES = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').split('\n')
  // this one has nothing to wait for by name, so take a feature that has
  test.use({ prebake: LINES.filter((line) => /^await import.*(synths|live-input)\.js/.test(line)).join('\n') })

  test('plays by itself, with everything that moves it, and ends with its notes', async ({ strudel }) => {
    const errors: string[] = []
    strudel.page.on(
      'console',
      (msg) => /error|failed|Could not/i.test(msg.type() + msg.text()) && errors.push(msg.text()),
    )
    const running = () =>
      strudel.page.evaluate(() => (globalThis as any).nodes.filter((node: any) => !node.ended).length)
    await strudel.page.evaluate(() => {
      const g = globalThis as any
      g.nodes = []
      g.AudioWorkletNode = class extends AudioWorkletNode {
        constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
          super(...args)
          if (!args[1].startsWith('dco')) return
          g.nodes.push(this)
          const { postMessage } = this.port
          this.port.postMessage = (...message: any[]) => {
            ;(this as any).ended = true
            postMessage.apply(this.port, message as any)
          }
        }
      }
    })
    await strudel.evaluate(
      'a: note("c3*8").s("dco").orbit(2).dcopulse(.5).dcosub(.5).pw(.2).pwrate(3).pwsweep(.3).warp(.4).warpenv(.3)' +
        '.warpattack(.1).warprate(2).vib(5).fm(2).penv(12).pattack(.1).release(.1).lfo({ c: "warp", r: 3, da: .2 })',
    )
    await listen(() => strudel.peak(2)).toBeGreaterThan(0.01)
    await strudel.page.waitForTimeout(1500)
    await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
    await listen(running).toBe(0)
    expect(await strudel.page.evaluate(() => (globalThis as any).nodes.length)).toBeGreaterThan(5)
    expect(errors).toEqual([])
  })
})
