import type { Input } from '.'

// Settings that survive a page reload
const KEY = 'live-input'
type Prefs = Pick<Input, 'on' | 'boost' | 'device'>

const read = (key: string): Record<string, unknown> => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? {}
  } catch (e) {
    return {}
  }
}

export function loadPrefs(): Prefs {
  const old = read('mixer-prefs') // where they were up to 1.1, as part of the mixer
  const { on = old.mic, boost = old.micBoost, device } = read(KEY)
  return {
    on: on === true,
    boost: typeof boost === 'number' ? boost : 0,
    device: typeof device === 'string' ? device : undefined,
  }
}

export function savePrefs({ on, boost, device }: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ on, boost, device }))
  } catch (e) {}
}
