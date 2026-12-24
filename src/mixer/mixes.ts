import type { Mix, Snapshot } from './types'

// Mixes: the data type behind live / saved / prev / scenes
// A mix is { muted: Set, soloed: Set, params: {} }. A snapshot is the same with arrays,
// so it can go into localStorage.
export function createMixes() {
  const empty = (): Mix => ({ muted: new Set(), soloed: new Set(), params: {} })
  const clone = (s: Mix): Mix => ({ muted: new Set(s.muted), soloed: new Set(s.soloed), params: { ...s.params } })
  const toSnap = (s: Mix): Snapshot => ({ muted: [...s.muted], soloed: [...s.soloed], params: { ...s.params } })
  const fromSnap = (sn: Snapshot): Mix => ({
    muted: new Set(sn.muted),
    soloed: new Set(sn.soloed),
    params: { ...sn.params },
  })
  return { empty, clone, toSnap, fromSnap }
}

export type Mixes = ReturnType<typeof createMixes>
