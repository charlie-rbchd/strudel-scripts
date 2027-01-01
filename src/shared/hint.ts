// What the mode line says: a name or a message, and then what each key does, with the most important first. Those that
// don't fit are left out, so each has to make sense by itself. The help panel has the long version.
export interface Hint {
  title?: string
  text?: string
  keys?: [key: string, does: string][]
}
// what just happened
export interface Message extends Hint {
  at: number // by performance.now()
}

export const SHIFT = '⇧'
export const DELETE = '⌫'
export const ENTER = '↩'
export const UNDO: [string, string] = ['alt+z', 'undo']

export const inCycles = (n: number) => `${n} cycle${n === 1 ? '' : 's'}`
export const clearHint = (what: string): Hint => ({
  title: 'CLEAR',
  keys: [
    ['1-9', 'one'],
    [DELETE, `all ${what}`],
  ],
})

const LASTS = 4000 // ms, unless another key is pressed
export function createMessages() {
  let last: Message | null = null
  return {
    say(text: string, ...keys: [string, string][]) {
      last = { text, keys, at: performance.now() }
    },
    latest: () => (last && performance.now() - last.at < LASTS ? last : null),
  }
}
