import { readFileSync } from 'node:fs'
import { test as base, expect, type Page } from '@playwright/test'

const PREBAKE = readFileSync(new URL('../../prebake.strudel', import.meta.url), 'utf8')

// These worklets of Strudel end at 0 until they are told when to. If the browser is busy just then, they stop
// before they begin, and the note is silent. Tests shouldn't fail on that, so here they wait from the start.
const waitForTimes = () => {
  const SOUNDS = ['pulse-oscillator', 'byte-beat-processor', 'goabd-freq-env-processor']
  const NAMES = [...SOUNDS, 'lfo-processor', 'envelope-processor']
  const LATER = 1e9
  globalThis.AudioWorkletNode = new Proxy(AudioWorkletNode, {
    construct(target, [context, name, options], newTarget) {
      const parameterData = { begin: LATER, end: LATER, ...options?.parameterData }
      const args = [context, name, NAMES.includes(name) ? { ...options, parameterData } : options]
      return Reflect.construct(target, args, newTarget)
    },
  })
}

// A local Strudel with the built prebake in its settings, the way a user has it.
export class Strudel {
  readonly problems: string[] = [] // warnings and errors of the page

  constructor(readonly page: Page) {
    page.on('pageerror', (err) => this.problems.push(err.message))
    page.on('console', (msg) => {
      if (msg.text().endsWith('dependencies: activePattern')) return // a new browser has no pattern yet
      if (
        /mixer|prebake|cleanup|live input|vim clipboard/.test(msg.text()) &&
        ['warning', 'error'].includes(msg.type())
      )
        this.problems.push(msg.text())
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
    await this.page.addInitScript(waitForTimes)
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
    }, code)
    await this.page.waitForTimeout(150) // the mixer settles 100 ms after an evaluation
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

  // the loudest an orbit gets over a while, measured after the mixer's gates
  peak = (orbit: number, ms = 600) =>
    this.page.evaluate(
      async ([orbit, ms]) => {
        const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
        const output = nodes[orbit]?.output
        if (!output) return 0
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
  async expectAudible(track: string, timeout = 5000) {
    await expect.poll(async () => this.peak(await this.orbitOf(track), 200), { timeout }).toBeGreaterThan(AUDIBLE)
  }
  async expectSilent(track: string) {
    await expect.poll(async () => this.peak(await this.orbitOf(track), 200)).toBeLessThan(SILENT)
  }

  overlay = () => this.page.locator('#mixer-overlay')
  cells = () => this.overlay().locator('> div:nth-child(3) > div > div')
}

export const AUDIBLE = 0.01
export const SILENT = 0.0001

export const test = base.extend<{ settings: Record<string, string>; prebake: string; strudel: Strudel }>({
  settings: [{}, { option: true }], // Strudel settings that differ from the defaults
  prebake: [PREBAKE, { option: true }],
  strudel: async ({ page, settings, prebake }, use) => {
    const strudel = new Strudel(page)
    await page.addInitScript((settings) => {
      for (const [name, value] of Object.entries(settings)) localStorage.setItem('strudel-settings' + name, value)
    }, settings)
    await strudel.open(prebake)
    await use(strudel)
    expect(strudel.problems).toEqual([])
  },
})
export { expect }
