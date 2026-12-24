import type { State } from './state'

// Prefs: settings that survive a page reload
export function createPrefs(M: State) {
  const PREFS_KEY = 'mixer-prefs'
  const save = () => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          mode: M.mode,
          fillQuant: M.fillQuant,
          fillSteps: M.fillSteps,
          shotLen: M.shotLen,
          hidden: M.hidden,
        }),
      )
    } catch (e) {}
  }
  if (!M.prefsLoaded) {
    M.prefsLoaded = true
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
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
