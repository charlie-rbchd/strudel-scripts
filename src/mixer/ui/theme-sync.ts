import { blend, type Color, readable } from './contrast'

const HUES = { on: ['#2ecc71', 0.45], mute: ['#e74c3c', 0.45], solo: ['#f1c40f', 0.7] } as const
const CHANGED = '#e0b030' // amber: differs from the active scene
const ALERT = '#e74c3c'

// Theme sync, makes the colors of the overlay from the editor's theme, as --mx-* variables on el.
// Themes choose their colors for code on their background, so some can't be read on the overlay without a change.
export function createThemeSync(el: HTMLElement) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently: true })
  // any color of CSS, on top of another one if it is see-through
  const parse = (css: string, under: Color = [0, 0, 0]): Color => {
    if (!context) return under
    for (const color of [`rgb(${under.join(' ')})`, css]) {
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
    }
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data
    return [r, g, b]
  }

  const readTheme = () => {
    const root = getComputedStyle(document.documentElement)
    const ed = document.querySelector('.cm-editor')
    const edStyle = ed && getComputedStyle(ed)
    const opaque = (c: string) => c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)'
    const pick = (v: string, fallback: string) => root.getPropertyValue(v).trim() || fallback
    return {
      bg: pick('--background', edStyle && opaque(edStyle.backgroundColor) ? edStyle.backgroundColor : '#222'),
      fg: pick('--foreground', edStyle?.color || '#ddd'),
      dim: pick('--gutterForeground', '#888'),
      font: getComputedStyle(document.querySelector('.cm-content') || ed || document.body).fontFamily || 'monospace',
    }
  }

  const colorsOf = (theme: { bg: string; fg: string; dim: string }) => {
    const bg = parse(theme.bg)
    const fg = readable(parse(theme.fg, bg), (c) => [bg, blend(c, bg, 0.12)])
    const plain = [bg, blend(fg, bg, 0.12)] // the pane, and the panels of knobs and help
    const stored = blend(fg, bg, 0.3) // a scene
    const colors: Record<string, Color> = {
      stored,
      'stored-text': readable(fg, () => [stored]),
      bg,
      fg,
      dim: readable(parse(theme.dim, bg), () => plain),
      changed: readable(parse(CHANGED), () => plain),
      alert: readable(parse(ALERT), () => plain),
    }
    for (const [status, [hue, amount]] of Object.entries(HUES)) {
      const back = blend(parse(hue), bg, amount)
      colors[status] = back
      colors[status + '-text'] = readable(fg, () => [back])
    }
    return colors
  }

  let last = ''
  return () => {
    const theme = readTheme()
    const sig = Object.values(theme).join('|')
    if (sig === last) return
    last = sig
    el.style.setProperty('--mx-font', theme.font)
    for (const [name, color] of Object.entries(colorsOf(theme)))
      el.style.setProperty('--mx-' + name, `rgb(${color.map(Math.round).join(' ')})`)
  }
}
