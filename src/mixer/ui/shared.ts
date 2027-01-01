import type { Status } from '../mutes'
import type { State } from '../state'

// A part of the dock. It owns its element, and render() brings that element up to date with the
// mixer state. Components never touch each other's DOM.
export interface Component<Props = void> {
  el: HTMLElement
  render(props: Props): void
}

// what the dock shows: while you pick a view, already that one
export const viewOf = (M: State) => M.picked.view ?? M.view

// Helpers and styling shared by the dock components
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
    Object.fromEntries(names.map((name) => [name, el.querySelector(`[data-r=${name}]`)])) as Record<Name, HTMLElement>

  // a press with the mouse, which can hold something until it is let go
  const onPress = (el: HTMLElement, press: (e: PointerEvent) => void, release: () => void) => {
    let isDown = false
    const end = () => {
      if (isDown) release()
      isDown = false
    }
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      el.setPointerCapture(e.pointerId)
      isDown = true
      press(e)
    })
    el.addEventListener('pointermove', (e) => !(e.buttons & 1) && end()) // the release can go elsewhere
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
  }

  const mix = (hue: string, pct: number) => `color-mix(in srgb, ${hue} ${pct}%, var(--mx-bg))`
  // the colors come from theme-sync.ts
  const CHANGED = 'var(--mx-changed)'
  const STATUS: Record<Status, { bg: string; fg: string }> = {
    on: { bg: 'var(--mx-on)', fg: 'var(--mx-on-text)' },
    mute: { bg: 'var(--mx-mute)', fg: 'var(--mx-mute-text)' },
    solo: { bg: 'var(--mx-solo)', fg: 'var(--mx-solo-text)' },
    off: { bg: mix('var(--mx-fg)', 12), fg: 'var(--mx-dim)' },
  }

  // for text that is not in a panel, so that the code doesn't show through it
  const ON_CODE = 'background:var(--mx-bg); border-radius:4px;'

  return { esc, box, setText, htmlSetter, refs, onPress, mix, CHANGED, STATUS, ON_CODE }
}

export type Ui = ReturnType<typeof createUi>
