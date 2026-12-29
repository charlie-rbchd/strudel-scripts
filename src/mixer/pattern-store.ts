import * as strudel from '../shared/strudel'

// What patterns that have no id yet share
export const NO_ID = 'default'

// Something for each pattern in localStorage, by the id that Strudel gives it
export function createPatternStore<T>(key: string, what: string) {
  const read = (): Record<string, T> => {
    try {
      return JSON.parse(localStorage.getItem(key) || '{}') || {}
    } catch (e) {
      return {}
    }
  }
  const write = (all: Record<string, T>) => {
    try {
      localStorage.setItem(key, JSON.stringify(all))
    } catch (e) {
      console.warn(`mixer: could not save ${what}`, e)
    }
  }
  return {
    get: (id: string): T | undefined => read()[id],
    set: (id: string, value: T) => write({ ...read(), [id]: value }),
    // forget the patterns that were deleted in the repl
    prune(current: string | null) {
      const patterns = strudel.userPatternIds()
      if (!patterns.length) return
      const all = read()
      const left = Object.entries(all).filter(([id]) => id === NO_ID || id === current || patterns.includes(id))
      if (left.length < Object.keys(all).length) write(Object.fromEntries(left))
    },
  }
}
