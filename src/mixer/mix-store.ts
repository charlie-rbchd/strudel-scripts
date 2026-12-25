import type { Staged, State } from './state'
import type { Mix } from './types'
import type { Mixes } from './mixes'

export type MuteState = Pick<Mix, 'muted' | 'soloed'>

// Mix store: what you hear (live), what is saved, what is queued (staged), and what was there
// before the last revert, restore or recall (prev). Everyone can read these, only this file
// changes them, so that they stay consistent with each other.
export function createMixStore({ M, mixes }: { M: State; mixes: Mixes }) {
  const { empty, clone, fromSnap } = mixes

  // --- changes that apply now

  // Also to what is queued, so that applying it later doesn't undo them
  const edit = (change: (s: MuteState) => void) => [M.live, M.staged].forEach((s) => s && change(s))
  // the code itself asks for these, so they are not a difference from what is saved either
  const declare = (change: (s: MuteState) => void) => [M.live, M.saved, M.staged].forEach((s) => s && change(s))
  const setParam = (name: string, value: number) => {
    M.live.params[name] = value
    if (M.staged?.params) M.staged.params[name] = value // a drag during a queued revert wins
  }
  const dropParam = (name: string) => {
    for (const s of [M.live, M.saved, M.staged]) delete s?.params?.[name]
  }

  // --- a track that goes by another key, in everything that is stored

  interface Stored {
    muted: Set<string> | string[]
    soloed: Set<string> | string[]
    params: Record<string, number> | null
  }
  const everything = (): Stored[] => {
    const undo = M.sceneUndo?.bank === M.bankId ? Object.values(M.sceneUndo.scenes) : []
    return [M.live, M.saved, M.prev, M.staged, ...Object.values(M.scenes), ...undo].filter((s) => s !== null)
  }
  const has = (keys: Set<string> | string[], k: string) => [...keys].includes(k)
  const paramsOf = (s: Stored, key: string) => Object.keys(s.params ?? {}).filter((n) => n.startsWith(key + '.'))

  const mentions = (key: string) => everything().some((s) => has(s.muted, key) || has(s.soloed, key))
  const copyTrack = (from: string, to: string, knobs: boolean) =>
    everything().forEach((s) => {
      for (const keys of [s.muted, s.soloed]) {
        if (!has(keys, from)) continue
        if (Array.isArray(keys)) keys.push(to)
        else keys.add(to)
      }
      if (knobs) paramsOf(s, from).forEach((n) => (s.params![to + n.slice(from.length)] ??= s.params![n]))
    })
  const dropTrack = (key: string, knobs: boolean) =>
    everything().forEach((s) => {
      for (const keys of [s.muted, s.soloed]) {
        if (!Array.isArray(keys)) keys.delete(key)
        else if (keys.includes(key)) keys.splice(keys.indexOf(key), 1)
      }
      // not the knobs that another track still uses
      if (knobs)
        paramsOf(s, key)
          .filter((n) => !M.knobs[n])
          .forEach((n) => delete s.params![n])
    })

  // --- the queue

  const queue = (change: (s: Staged) => void) => {
    M.staged ??= { ...clone(M.live), params: null, restore: false, scene: null, at: null }
    if (M.mode === 'prepared') M.staged.at = null // more changes: they all wait for alt again
    change(M.staged)
  }
  const queueMix = (mix: Mix, from: Partial<Pick<Staged, 'scene' | 'restore'>> = {}) =>
    queue((s) => Object.assign(s, clone(mix), { scene: null, restore: false }, from))
  // these do nothing when there is nothing to go to
  const queueRevert = () => queueMix(M.saved)
  const queueRestore = () => {
    if (M.prev) queueMix(M.prev, { restore: true })
  }
  const queueScene = (n: number) => {
    if (M.scenes[n]) queueMix(fromSnap(M.scenes[n]), { scene: n })
  }

  const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((k) => b.has(k))
  const queueChangesNothing = () => {
    const s = M.staged
    return !s || (!s.params && !s.scene && same(s.muted, M.live.muted) && same(s.soloed, M.live.soloed))
  }
  // the cycle on which the queue lands
  const landOn = (cycle: number) => {
    if (M.staged) M.staged.at = cycle
  }
  const cancel = () => {
    M.staged = null
  }
  const apply = () => {
    const s = M.staged
    if (!s) return
    M.staged = null
    if (s.params) M.prev = clone(M.live) // a revert, restore or recall can be undone
    M.live = { muted: s.muted, soloed: s.soloed, params: s.params ?? M.live.params }
    if (s.scene) {
      // the scene itself is the baseline, not the live state with extra toggles on top
      M.scene = s.scene
      M.saved = M.scenes[s.scene] ? fromSnap(M.scenes[s.scene]) : clone(M.live)
    }
  }
  // queue something and apply it at once, instead of what was queued before
  const now = (queueIt: () => void) => {
    const before = M.staged
    M.staged = null
    queueIt()
    if (M.staged) apply()
    else M.staged = before // there was nothing to go to
  }

  // --- what is saved

  const save = () => {
    M.saved = clone(M.live)
  }
  const setSaved = (mix: Mix) => {
    M.saved = mix
  }
  // another pattern was opened: nothing but what you hear carries over
  const forget = () => {
    M.saved = empty()
    M.prev = M.staged = null
  }

  return {
    edit,
    declare,
    setParam,
    dropParam,
    mentions,
    copyTrack,
    dropTrack,
    queue,
    queueRevert,
    queueRestore,
    queueScene,
    queueChangesNothing,
    landOn,
    cancel,
    apply,
    now,
    save,
    setSaved,
    forget,
  }
}

export type MixStore = ReturnType<typeof createMixStore>
