import type { State } from './state'
import { MODES, VIEWS } from './types'

// the fields of the state that survive a page reload: to save another one, add it here
const SAVED = ['mode', 'launchQuant', 'morphLen', 'fillQuant', 'fillSteps', 'view'] as const

type Stored = Pick<State, (typeof SAVED)[number]>

// Prefs: settings that survive a page reload
export function createPrefs(M: State) {
  const PREFS_KEY = 'mixer-prefs'
  const pick = (from: Partial<Stored>) => Object.fromEntries(SAVED.map((k) => [k, from[k]])) as Partial<Stored>
  const save = () => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(pick(M)))
    } catch (e) {}
  }
  if (!M.prefsLoaded) {
    M.prefsLoaded = true
    try {
      const stored: Partial<Stored> = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
      // whatever is missing, or isn't what it should be, keeps its default
      const valid = Object.entries(pick(stored)).filter(([k, v]) => typeof v === typeof M[k as keyof Stored])
      Object.assign(M, Object.fromEntries(valid))
    } catch (e) {}
  }
  if (!MODES.includes(M.mode)) M.mode = 'immediate' // older versions had another one
  if (!VIEWS.includes(M.view)) M.view = 'full'
  return { save }
}

export type Prefs = ReturnType<typeof createPrefs>
