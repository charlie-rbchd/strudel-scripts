import type { Input } from '.'

// Settings that survive a page reload
const KEY = 'live-input'
type Prefs = Pick<Input, 'on' | 'boost' | 'gate' | 'device' | 'takeLen'>

const read = (key: string): Record<string, unknown> => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? {}
  } catch (e) {
    return {}
  }
}

export function loadPrefs(): Prefs {
  const old = read('mixer-prefs') // where they were up to 1.1, as part of the mixer
  const { on = old.mic, boost = old.micBoost, gate, device, takeLen } = read(KEY)
  return {
    on: on === true,
    boost: typeof boost === 'number' ? boost : 0,
    gate: typeof gate === 'number' ? gate : undefined,
    device: typeof device === 'string' ? device : undefined,
    takeLen: typeof takeLen === 'number' ? takeLen : undefined,
  }
}

export function savePrefs({ on, boost, gate, device, takeLen }: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ on, boost, gate, device, takeLen }))
  } catch (e) {}
}
