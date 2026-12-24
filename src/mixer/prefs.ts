import type { State } from './state'

type Stored = Pick<State, 'mode' | 'fillQuant' | 'fillSteps' | 'shotLen' | 'hidden'>

// Prefs: settings that survive a page reload
export function createPrefs(M: State) {
  const PREFS_KEY = 'mixer-prefs'
  const save = () => {
    const { mode, fillQuant, fillSteps, shotLen, hidden } = M
    const stored: Stored = { mode, fillQuant, fillSteps, shotLen, hidden }
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(stored))
    } catch (e) {}
  }
  if (!M.prefsLoaded) {
    M.prefsLoaded = true
    try {
      // `prepared` is how older versions stored the mode
      const p: Partial<Stored> & { prepared?: boolean } = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
      if (p.mode) M.mode = p.mode
      else if (typeof p.prepared === 'boolean') M.mode = p.prepared ? 'prepared' : 'immediate'
      if (p.fillQuant) M.fillQuant = p.fillQuant
      if (p.fillSteps) M.fillSteps = p.fillSteps
      if (p.shotLen) M.shotLen = p.shotLen
      if (typeof p.hidden === 'boolean') M.hidden = p.hidden
    } catch (e) {}
  }
  return { save }
}

export type Prefs = ReturnType<typeof createPrefs>
