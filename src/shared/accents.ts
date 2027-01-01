// On some keyboards, a key starts an accent that waits for its letter, such as alt+N on a Mac, or [ in Canadian French.
// The editor gets that accent even when the event is prevented, unless it loses the focus for as long as the key is down.

export const isAccent = (e: KeyboardEvent) => e.key === 'Dead' || e.keyCode === 229

export function createFocusKeeper() {
  let unfocused: { el: HTMLElement; code: string } | null = null
  return {
    unfocus(code: string) {
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || el === document.body) return
      unfocused = { el, code }
      el.blur()
    },
    refocus() {
      if (unfocused && document.activeElement === document.body) unfocused.el.focus({ preventScroll: true })
      unfocused = null
    },
    isFor: (code: string) => unfocused?.code === code, // the key that took the focus away
    moveTo(code: string) {
      if (unfocused) unfocused.code = code
    },
  }
}
