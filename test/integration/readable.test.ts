import type { Page } from '@playwright/test'
import { expect, type Strudel, test } from './strudel'

// The text of the overlay that can't be read in some theme of Strudel, with its contrast
const unreadable = (page: Page) =>
  page.evaluate(async () => {
    const g = globalThis as any
    type Color = number[] // red, green, blue and alpha
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const parse = (css: string): Color => {
      canvas.clearRect(0, 0, 1, 1)
      canvas.fillStyle = css
      canvas.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data
      return [r, g, b, a / 255]
    }
    const over = (top: Color, under: Color, amount = top[3]) =>
      [0, 1, 2].map((i) => top[i] * amount + under[i] * (1 - amount)).concat(1)
    const luminance = (color: Color) => {
      const [r, g, b] = color.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const overlay = document.querySelector('#mixer-overlay')!
    // what a text and its background look like in the end, with every color and opacity it is in
    const seen = (el: Element, pane: Color) => {
      const chain = [el]
      while (chain[0] !== overlay) chain.unshift(chain[0].parentElement!)
      const paint = (i: number, under: Color): Color[] => {
        if (i === chain.length) return [over(parse(getComputedStyle(el).color), under), under]
        const { backgroundColor, opacity } = getComputedStyle(chain[i])
        return paint(i + 1, over(parse(backgroundColor), under)).map((color) => over(color, under, +opacity))
      }
      return paint(0, pane)
    }
    // the overlay follows the theme every 30 frames, which takes shorter with short frames
    globalThis.requestAnimationFrame = (draw) => window.setTimeout(() => draw(performance.now()), 0)

    const found = new Set<string>()
    let count = 0
    for (const theme of Object.keys(g.themes)) {
      g.strudelMirror.changeSetting('theme', theme)
      const { background } = g.settings[theme]
      const pane = over(parse(background), [0, 0, 0])
      const css = `rgb(${pane.slice(0, 3).map(Math.round).join(' ')})`
      const start = performance.now()
      const texts = document.createTreeWalker(overlay, NodeFilter.SHOW_TEXT)
      for (let frame = 0; frame < 40; frame++) await new Promise((resolve) => setTimeout(resolve, 0))
      while ((overlay as HTMLElement).style.getPropertyValue('--mx-bg') !== css) {
        if (performance.now() > start + 3000) throw new Error(`the overlay doesn't follow ${theme}`)
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      while (texts.nextNode()) {
        const text = texts.currentNode.textContent!.trim()
        const el = texts.currentNode.parentElement!
        if (!text || !el.getClientRects().length) continue
        const [dark, light] = seen(el, pane)
          .map(luminance)
          .sort((a, b) => a - b)
        const contrast = (light + 0.05) / (dark + 0.05)
        count++
        if (contrast < 4.5) found.add(`${theme}: ${text} ${contrast.toFixed(1)}`)
      }
    }
    return { themes: Object.keys(g.themes).length, count, found: [...found] }
  })

const STATES: Record<string, (strudel: Strudel) => Promise<unknown>> = {
  'tracks that are on and muted': (strudel) => strudel.mixer((m) => m.mute('b')),
  'a solo and a fill that waits': async (strudel) => {
    await strudel.mixer((m) => m.solo('a'))
    await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
    await strudel.page.keyboard.down('Alt')
    await strudel.page.keyboard.down('KeyF')
    await expect(strudel.overlay()).toContainText('… fill')
  },
  'the help and the settings of a key': async (strudel) => {
    await strudel.page.keyboard.down('Alt')
    await strudel.page.keyboard.press('KeyB')
    await strudel.page.keyboard.down('Slash')
    await expect(strudel.overlay()).toContainText('hold to show this help')
  },
}
for (const [state, prepare] of Object.entries(STATES)) {
  test(`every theme can be read, with ${state}`, async ({ strudel }) => {
    await strudel.evaluate(`
      const cut = knob('a.cut', .5)
      knobLink('a.cut', 0, 10)
      knob('b.res', .5)
      a: note("c3").s("sine").gain(cut).fill(note("d3"))
      b: note("c3").s("sine").gain(knob('level', .1))
      c: note("c3").s("sine").gain(.1)
      master(x => x.fill(x => x.hpf(800)))`)
    await strudel.mixer((m) => {
      m.storeScene(2)
      m.set('a.cut', 0.8)
    })
    await prepare(strudel)
    const { themes, count, found } = await unreadable(strudel.page)
    expect(themes).toBeGreaterThan(30)
    expect(count).toBeGreaterThan(themes * 10)
    expect(found).toEqual([])
  })
}
