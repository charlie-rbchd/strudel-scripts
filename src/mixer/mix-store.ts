import type { Morph, Staged, State } from './state'
import type { Mix } from './types'
import type { Mixes } from './mixes'
import { glideAt } from './morph'

export type MuteState = Pick<Mix, 'muted' | 'soloed'>

// Mix store: what you hear (live), what is saved, what is queued (staged), and what was there
// before the last revert, restore or recall (prev). Everyone can read these, only this file
// changes them, so that they stay consistent with each other.
export function createMixStore({ M, mixes }: { M: State; mixes: Mixes }) {
  const { empty, clone, fromSnap } = mixes

  // what stays when a held scene is let go
  const lasting = () => M.held?.base ?? M.live

  // --- changes that apply now

  // Also to what is queued or on its way, so that applying it later doesn't undo them
  const edit = (change: (s: MuteState) => void) =>
    [M.live, M.staged, M.held ? null : M.morph?.to].forEach((s) => s && change(s))
  // the code itself asks for these, so they are not a difference from what is saved either
  const declare = (change: (s: MuteState) => void) =>
    new Set([M.live, lasting(), M.saved, M.staged, M.morph?.to]).forEach((s) => s && change(s))
  const setParam = (name: string, value: number) => {
    M.live.params[name] = value
    if (M.staged?.params) M.staged.params[name] = value // a drag during a queued revert wins
    if (!M.morph || M.held) return
    delete M.morph.from[name] // and so does one during a morph
    M.morph.to.params[name] = value
  }
  const dropParam = (name: string) => {
    for (const s of [M.live, lasting(), M.saved, M.staged, M.morph?.to]) delete s?.params?.[name]
    delete M.morph?.from[name]
  }

  // --- a scene that lasts while its key is down. What changes in the meantime goes with it.

  const enter = (n: number) => {
    if (!M.scenes[n]) return
    M.held = { scene: n, base: lasting() }
    M.live = fromSnap(M.scenes[n])
  }
  const leave = () => {
    M.live = lasting()
    M.held = null
  }

  // --- the queue

  const queue = (change: (s: Staged) => void) => {
    M.staged ??= { ...clone(M.live), params: null, restore: false, scene: null, over: null, at: null }
    if (M.mode === 'prepared') M.staged.at = null // more changes: they all wait for alt again
    change(M.staged)
  }
  const queueMix = (mix: Mix, from: Partial<Pick<Staged, 'scene' | 'restore' | 'over'>> = {}) =>
    queue((s) => Object.assign(s, clone(mix), { scene: null, restore: false, over: null }, from))
  // these do nothing when there is nothing to go to
  const queueRevert = (over: number | null = null) => queueMix(M.saved, { over })
  const queueRestore = (over: number | null = null) => {
    if (M.prev) queueMix(M.prev, { restore: true, over })
  }
  const queueScene = (n: number, over: number | null = null) => {
    if (M.scenes[n]) queueMix(fromSnap(M.scenes[n]), { scene: n, over })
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
  // the mutes and solos that differ between two mixes, changed in a third
  const carry = (before: MuteState, after: MuteState, into: MuteState) => {
    for (const kind of ['muted', 'soloed'] as const) {
      for (const k of before[kind]) if (!after[kind].has(k)) into[kind].delete(k)
      for (const k of after[kind]) if (!before[kind].has(k)) into[kind].add(k)
    }
  }
  // the scene itself is the baseline, not the live state with extra toggles on top
  const settle = (scene: number) => {
    if (scene === M.scene && !M.scenes[scene]) return // it was never stored
    M.scene = scene
    M.saved = M.scenes[scene] ? fromSnap(M.scenes[scene]) : clone(lasting())
  }
  const apply = () => {
    const s = M.staged
    if (!s) return
    M.staged = null
    leave()
    if (s.params) {
      M.prev = clone(M.live) // a revert, restore or recall can be undone
      M.morph = null
    } else if (M.morph) carry(M.live, s, M.morph.to)
    M.live = { muted: s.muted, soloed: s.soloed, params: s.params ?? M.live.params }
    if (s.scene) settle(s.scene)
  }
  // queue something and apply it at once, instead of what was queued before
  const now = (queueIt: () => void) => {
    const before = M.staged
    M.staged = null
    queueIt()
    if (M.staged) apply()
    else M.staged = before // there was nothing to go to
  }

  // --- a morph

  const morph = (to: Omit<Morph, 'from' | 'landed'>) => {
    leave()
    if (M.staged?.params) M.staged = null // it was going somewhere else
    M.prev = clone(M.live)
    const value = (mix: Mix, name: string) => mix.params[name] ?? M.knobs[name].def
    const moves = Object.keys(M.knobs).filter((name) => value(M.live, name) !== value(to.to, name))
    M.morph = { ...to, from: Object.fromEntries(moves.map((n) => [n, value(M.live, n)])), landed: false }
  }
  // bring the knobs to where they are at a cycle
  const glide = (cycle: number) => {
    const mix = lasting()
    if (M.morph) mix.params = glideAt(M.morph, M.knobs, mix, cycle).params
  }
  // the end of it, for everything but the knobs
  const arrive = () => {
    const { to, scene } = M.morph!
    const mix = lasting()
    if (M.staged && !M.staged.params) carry(mix, to, M.staged)
    Object.assign(mix, { muted: new Set(to.muted), soloed: new Set(to.soloed) })
    if (scene !== null) settle(scene)
    M.morph!.landed = true
  }

  // --- what is saved

  const save = () => {
    M.saved = clone(lasting())
  }
  const setSaved = (mix: Mix) => {
    M.saved = mix
  }
  // another pattern was opened: nothing but what you hear carries over
  const forget = () => {
    leave()
    M.saved = empty()
    M.prev = M.staged = M.morph = null
  }

  return {
    edit,
    declare,
    setParam,
    dropParam,
    enter,
    leave,
    queue,
    queueRevert,
    queueRestore,
    queueScene,
    queueChangesNothing,
    landOn,
    cancel,
    apply,
    now,
    morph,
    glide,
    arrive,
    save,
    setSaved,
    forget,
  }
}

export type MixStore = ReturnType<typeof createMixStore>
