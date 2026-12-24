import { readFileSync } from 'node:fs'
import { test as base, expect, type Page } from '@playwright/test'

const PREBAKE = readFileSync(new URL('../../prebake.strudel', import.meta.url), 'utf8')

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

  async open() {
    // no internet: Strudel gets empty sample lists, and the tests only use synths
    await this.page.route(
      (url) => url.hostname !== 'localhost',
      (route) => (route.request().url().endsWith('.json') ? route.fulfill({ json: {} }) : route.abort()),
    )
    await this.page.addInitScript((code) => localStorage.setItem('strudel-settingsprebakeScript', code), PREBAKE)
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
    await this.page.waitForFunction(() => 'mixer' in globalThis && 'strudelMirror' in globalThis)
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

export const test = base.extend<{ settings: Record<string, string>; strudel: Strudel }>({
  settings: [{}, { option: true }], // Strudel settings that differ from the defaults
  strudel: async ({ page, settings }, use) => {
    const strudel = new Strudel(page)
    await page.addInitScript((settings) => {
      for (const [name, value] of Object.entries(settings)) localStorage.setItem('strudel-settings' + name, value)
    }, settings)
    await strudel.open()
    await use(strudel)
    expect(strudel.problems).toEqual([])
  },
})
export { expect }
