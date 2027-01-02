import { readFileSync } from 'node:fs'
import { test as base, expect, type Page } from '@playwright/test'

const PREBAKE = readFileSync(new URL('../../prebake.strudel', import.meta.url), 'utf8')

// what the browser and Strudel tell about things that aren't ours
const HARMLESS = /Service Worker|fallback to silence|outside nominal range|GL Driver Message \(OpenGL, Performance/

// A local Strudel with the built prebake in its settings, the way a user has it.
export class Strudel {
  // Warnings and errors of the page, such as for code that doesn't work: then the code from before goes on playing, which
  // could be enough for a test to pass.
  readonly problems: string[] = []

  constructor(readonly page: Page) {
    page.on('pageerror', (err) => this.problems.push(err.message))
    page.on('console', (msg) => {
      if (['warning', 'error'].includes(msg.type()) && !HARMLESS.test(msg.text())) this.problems.push(msg.text())
    })
  }

  async open(prebake = PREBAKE) {
    // no internet: Strudel gets empty sample lists, and the tests only use synths
    await this.page.route(
      (url) => url.hostname !== 'localhost',
      (route) => (route.request().url().endsWith('.json') ? route.fulfill({ json: {} }) : route.abort()),
    )
    // the files people load by URL are the ones that were just built
    await this.page.route('https://cdn.jsdelivr.net/gh/*/strudel-scripts@*/dist/*.js', (route) =>
      route.fulfill({
        path: 'dist/' + new URL(route.request().url()).pathname.split('/').pop(),
        contentType: 'application/javascript; charset=utf-8',
        headers: { 'access-control-allow-origin': '*' },
      }),
    )
    await this.page.addInitScript((code) => localStorage.setItem('strudel-settingsprebakeScript', code), prebake)
    await this.load()
  }
  async reload() {
    await this.page.reload()
    await this.ready()
  }
  private async load() {
    await this.page.goto('/')
    await this.ready()
  }
  private async ready() {
    await this.page.waitForFunction(
      () => ('mixer' in globalThis || 'liveInput' in globalThis) && 'strudelMirror' in globalThis,
    )
    await this.page.locator('.cm-content').click() // Strudel starts its audio on the first click
  }

  // type a pattern and evaluate it, waiting until the mixer knows its tracks
  async evaluate(code: string) {
    await this.page.evaluate(async (code) => {
      const editor = (globalThis as any).strudelMirror
      editor.setCode(code)
      await editor.evaluate()
      // the mixer settles 100 ms after an evaluation. Timed on the page, which can be slower than the test.
      await new Promise((resolve) => setTimeout(resolve, 150))
    }, code)
  }
  // Evaluate notes that ring for many cycles, and wait until they are heard. Strudel drops a note that it gets to too
  // late, as on a busy computer, and these don't come back soon. So then start over, on a new page since the others
  // go on ringing.
  async hold(
    code: string,
    { tracks = ['a'], prepare = async () => {} }: { tracks?: string[]; prepare?: () => Promise<unknown> } = {},
  ) {
    for (let tries = 3; ; tries--) {
      await prepare()
      await this.evaluate(code)
      try {
        for (const track of tracks) await this.expectAudible(track, 4000)
        return
      } catch (err) {
        if (tries === 1) throw err
        await this.reload()
      }
    }
  }
  // wait until playback is between two points of a loop of some cycles
  waitForCycle = (from: number, to: number, loop: number) =>
    this.page.waitForFunction(
      ([from, to, loop]) => {
        const now = (globalThis as any).strudelMirror.repl.scheduler.now() % loop
        return now >= from && now < to
      },
      [from, to, loop],
    )
  code = () => this.page.evaluate(() => (globalThis as any).strudelMirror.code as string)
  evaluatePrebake = () => this.page.evaluate((code) => (0, eval)(code), PREBAKE.replace(/^\/\/ mini-(off|on)$/gm, ''))

  // alt + keys, all held together, in order
  async alt(...keys: string[]) {
    await this.page.keyboard.press(['Alt', ...keys].join('+'))
  }

  mixer = <T>(fn: (m: typeof mixer) => T) =>
    this.page.evaluate(`(${fn.toString()})(globalThis.mixer)`) as Promise<Awaited<T>>
  orbitOf = (track: string) =>
    this.page.evaluate((track) => (globalThis as any).mixer.diag().orbitOf[track] as number, track)

  // The loudest an orbit gets over a while, measured after the mixer's gates. Without the orbit, that is neither audible
  // nor silent.
  peak = (orbit: number, ms = 600) =>
    this.page.evaluate(
      async ([orbit, ms]) => {
        const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
        const output = nodes[orbit]?.output
        if (!output) return NaN
        const analyser: AnalyserNode = audioContext.createAnalyser()
        output.connect(analyser)
        const samples = new Float32Array(analyser.fftSize)
        let peak = 0
        for (const end = performance.now() + ms; performance.now() < end;) {
          await new Promise((resolve) => setTimeout(resolve, 20))
          analyser.getFloatTimeDomainData(samples)
          for (const x of samples) peak = Math.max(peak, Math.abs(x))
        }
        output.disconnect(analyser)
        return peak
      },
      [orbit, ms],
    )
  // poll, because a note takes a moment to be scheduled, and a gate to close
  async expectAudible(track: string, timeout?: number) {
    await listen(async () => this.peak(await this.orbitOf(track), 200), { timeout }).toBeGreaterThan(AUDIBLE)
  }
  async expectSilent(track: string) {
    await listen(async () => this.peak(await this.orbitOf(track), 200)).toBeLessThan(SILENT)
  }

  dock = () => this.page.locator('#mixer-dock')
  cells = () => this.dock().locator('[data-r=track]')
}

// Measure a sound until it is as expected. With short breaks: expect.poll() waits longer and longer, up to a second, so
// it can miss a short note every time, or only ever hear where a note starts.
export const listen = <T>(measure: () => Promise<T>, options: { message?: string; timeout?: number } = {}) =>
  expect.poll(measure, { ...options, intervals: [50] })

export const AUDIBLE = 0.01
export const SILENT = 0.0001

export const test = base.extend<{ settings: Record<string, string>; prebake: string; strudel: Strudel }>({
  settings: [{}, { option: true }], // Strudel settings that differ from the defaults
  prebake: [PREBAKE, { option: true }],
  strudel: async ({ page, settings, prebake }, use) => {
    const strudel = new Strudel(page)
    if (process.env.SLOW) {
      // to find flaky tests: how many times slower the page is, as on a CI runner
      const devtools = await page.context().newCDPSession(page)
      await devtools.send('Emulation.setCPUThrottlingRate', { rate: +process.env.SLOW })
    }
    if (process.env.RATE)
      // the sample rate of the audio, as it differs between computers: 44100 on a CI runner, 48000 on a Mac
      await page.addInitScript((sampleRate) => {
        globalThis.AudioContext = class extends AudioContext {
          constructor(options?: AudioContextOptions) {
            super({ ...options, sampleRate })
          }
        }
      }, +process.env.RATE)
    await page.addInitScript((settings) => {
      for (const [name, value] of Object.entries(settings)) localStorage.setItem('strudel-settings' + name, value)
    }, settings)
    await strudel.open(prebake)
    await use(strudel)
    expect(strudel.problems).toEqual([])
  },
})
export { expect }
