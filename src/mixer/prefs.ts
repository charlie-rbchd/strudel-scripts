import type { State } from './state'

// the fields of the state that survive a page reload: to save another one, add it here
const SAVED = ['mode', 'launchQuant', 'fillQuant', 'fillSteps', 'shotLen', 'hidden', 'mic', 'micBoost'] as const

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
      const stored: Partial<Stored> & { prepared?: boolean } = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
      // `prepared` is how older versions stored the mode
      if (typeof stored.prepared === 'boolean') stored.mode ??= stored.prepared ? 'prepared' : 'immediate'
      // whatever is missing, or isn't what it should be, keeps its default
      const valid = Object.entries(pick(stored)).filter(([k, v]) => typeof v === typeof M[k as keyof Stored])
      Object.assign(M, Object.fromEntries(valid))
    } catch (e) {}
  }
  return { save }
}

export type Prefs = ReturnType<typeof createPrefs>
