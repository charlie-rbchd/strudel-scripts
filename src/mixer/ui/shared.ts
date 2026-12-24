import type { Status } from '../mutes'

// A part of the overlay. It owns its element, and render() brings that element up to date with the
// mixer state. Components never touch each other's DOM.
export interface Component<Props = void> {
  el: HTMLElement
  render(props: Props): void
}

// Helpers and styling shared by the overlay components
export function createUi() {
  const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESC[c])
  const box = (css: string) => {
    const n = document.createElement('div')
    n.style.cssText = css
    return n
  }
  // both only touch the DOM when the content changed
  const setText = (el: HTMLElement, text: string) => {
    if (el.textContent !== text) el.textContent = text
  }
  const htmlSetter = (el: HTMLElement) => {
    let last = ''
    return (html: string) => {
      if (html === last) return
      el.innerHTML = html
      last = html
    }
  }
  // the elements marked data-r='name' inside el, by name
  const refs = <Name extends string>(el: HTMLElement, ...names: Name[]) =>
    Object.fromEntries(names.map((name) => [name, el.querySelector('[data-r=' + name + ']')])) as Record<
      Name,
      HTMLElement
    >

  const mix = (hue: string, pct: number) => 'color-mix(in srgb, ' + hue + ' ' + pct + '%, var(--mx-bg))'
  const CHANGED = '#e0b030' // amber: differs from the active scene
  const STATUS: Record<Status, { bg: string; fg: string }> = {
    on: { bg: mix('#2ecc71', 45), fg: 'var(--mx-fg)' },
    mute: { bg: mix('#e74c3c', 45), fg: 'var(--mx-fg)' },
    solo: { bg: mix('#f1c40f', 70), fg: 'var(--mx-bg)' }, // dark text on the bright yellow
    off: { bg: mix('var(--mx-fg)', 12), fg: 'var(--mx-dim)' },
  }

  return { esc, box, setText, htmlSetter, refs, mix, CHANGED, STATUS }
}

export type Ui = ReturnType<typeof createUi>
