// Helpers and styling shared by the overlay components
// A component is a factory returning { el, render }: it owns its element, and render() brings
// that element up to date with the mixer state. Components never touch each other's DOM.
export function createUi() {
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ESC[c])
  const box = (css) => {
    const n = document.createElement('div')
    n.style.cssText = css
    return n
  }
  // both only touch the DOM when the content changed
  const setText = (el, text) => {
    if (el.textContent !== text) el.textContent = text
  }
  const htmlSetter = (el) => {
    let last = ''
    return (html) => {
      if (html === last) return
      el.innerHTML = html
      last = html
    }
  }
  // the elements marked data-r='name' inside el, by name
  const refs = (el) => Object.fromEntries([...el.querySelectorAll('[data-r]')].map((n) => [n.dataset.r, n]))

  const mix = (hue, pct) => 'color-mix(in srgb, ' + hue + ' ' + pct + '%, var(--mx-bg))'
  const CHANGED = '#e0b030' // amber: differs from the active scene
  const STATUS = {
    on: { bg: mix('#2ecc71', 45), fg: 'var(--mx-fg)' },
    mute: { bg: mix('#e74c3c', 45), fg: 'var(--mx-fg)' },
    solo: { bg: mix('#f1c40f', 70), fg: 'var(--mx-bg)' }, // dark text on the bright yellow
    off: { bg: mix('var(--mx-fg)', 12), fg: 'var(--mx-dim)' },
  }

  return { esc, box, setText, htmlSetter, refs, mix, CHANGED, STATUS }
}

export type Ui = ReturnType<typeof createUi>
