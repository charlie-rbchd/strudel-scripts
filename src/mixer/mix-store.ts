import type { Active, Morph, Staged, State } from './state'
import type { Mix } from './types'
import type { Mixes } from './mixes'
import { glideAt, morphOf } from './morph'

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
  const edit = (change: (s: MuteState) => void) => [M.live, M.staged, morphOf(M)?.to].forEach((s) => s && change(s))
  // the code itself asks for these, so they are not a difference from what is saved either
  const declare = (change: (s: MuteState) => void) =>
    new Set([M.live, lasting(), M.saved, M.staged, M.morph?.to, M.held?.morph?.to]).forEach((s) => s && change(s))
  const setParam = (name: string, value: number) => {
    M.live.params[name] = value
    if (M.staged?.params) M.staged.params[name] = value // a drag during a queued revert wins
    delete M.staged?.presses[name]
    const morph = morphOf(M)
    if (!morph) return
    delete morph.from[name] // and so does one during a morph
    morph.to.params[name] = value
  }
  const dropParam = (name: string) => {
    const morphs = [M.morph, M.held?.morph]
    for (const s of [M.live, lasting(), M.saved, M.staged, ...morphs.map((g) => g?.to)]) delete s?.params?.[name]
    morphs.forEach((g) => delete g?.from[name])
    delete M.staged?.presses[name]
  }

  // --- a scene that lasts while its key is down. What changes in the meantime goes with it.

  // at once, or by a morph
  const enter = (n: number, span?: Pick<Morph, 'begin' | 'end'>) => {
    if (!M.scenes[n]) return
    const to = fromSnap(M.scenes[n])
    const base = lasting()
    M.live = span ? clone(M.live) : to
    M.held = { scene: n, base, morph: span ? glideFrom(M.live, { scene: n, restore: null, to, ...span }) : null }
  }
  const leave = () => {
    M.live = lasting()
    M.held = null
  }

  // --- the queue

  const queue = (change: (s: Staged) => void) => {
    M.staged ??= { ...clone(M.live), params: null, presses: {}, restore: null, scene: null, over: null, at: null }
    if (M.preparing) M.staged.at = null // more changes: they all wait for alt again
    change(M.staged)
  }
  const queueMix = (mix: Mix, from: Partial<Pick<Staged, 'scene' | 'restore' | 'over'>> = {}) =>
    queue((s) => Object.assign(s, clone(mix), { presses: {}, scene: null, restore: null, over: null }, from))
  // these do nothing when there is nothing to go to
  const queueRevert = (over: number | null = null) => queueMix(M.saved, { over })
  const queueRestore = (over: number | null = null) => {
    if (M.prev) queueMix(M.prev, { restore: M.prev.active, over })
  }
  const queueScene = (n: number, over: number | null = null) => {
    if (M.scenes[n]) queueMix(fromSnap(M.scenes[n]), { scene: n, over })
  }

  const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((k) => b.has(k))
  const queueChangesNothing = () => {
    const s = M.staged
    const isPressed = ([name, value]: [string, number]) => (M.live.params[name] ?? M.knobs[name]?.def) !== value
    if (s && Object.entries(s.presses).some(isPressed)) return false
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
  const settle = (scene: number, before?: Active | null) => {
    if (scene === M.scene && !M.scenes[scene]) return // it was never stored
    M.scene = scene
    M.saved = M.scenes[scene] ? fromSnap(M.scenes[scene]) : clone(before?.saved ?? lasting())
  }
  // a revert, restore, recall or morph can be undone, and that includes which scene was active
  const keepPrevious = () => {
    M.prev = { ...clone(M.live), active: { scene: M.scene, saved: clone(M.saved) } }
  }
  const apply = () => {
    const s = M.staged
    if (!s) return
    M.staged = null
    leave()
    if (s.params) {
      keepPrevious()
      M.morph = null
    } else if (M.morph) carry(M.live, s, M.morph.to)
    M.live = { muted: s.muted, soloed: s.soloed, params: { ...(s.params ?? M.live.params) } }
    Object.entries(s.presses).forEach(([name, value]) => setParam(name, value))
    const scene = s.restore?.scene ?? s.scene
    if (scene) settle(scene, s.restore)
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

  // There can be two: one that lasts, and one of a held scene, which covers it
  const glideFrom = (mix: Mix, to: Omit<Morph, 'from' | 'landed'>): Morph => {
    const value = (mix: Mix, name: string) => mix.params[name] ?? M.knobs[name].def
    const moves = Object.keys(M.knobs).filter((name) => value(mix, name) !== value(to.to, name))
    return { ...to, from: Object.fromEntries(moves.map((n) => [n, value(mix, n)])), landed: false }
  }
  const morph = (to: Omit<Morph, 'from' | 'landed'>) => {
    leave()
    if (M.staged?.params) M.staged = null // it was going somewhere else
    keepPrevious()
    M.morph = glideFrom(M.live, to)
  }
  // bring the knobs to where they are at a cycle
  const glide = (cycle: number) => {
    const move = (g: Morph, mix: Mix) => (mix.params = glideAt(g, M.knobs, mix, cycle).params)
    if (M.morph) move(M.morph, lasting())
    if (M.held?.morph) move(M.held.morph, M.live)
  }
  // the end of one, for everything but the knobs
  const arrive = (g: Morph) => {
    const lasts = g === M.morph
    const mix = lasts ? lasting() : M.live
    if (lasts && M.staged && !M.staged.params) carry(mix, g.to, M.staged)
    Object.assign(mix, { muted: new Set(g.to.muted), soloed: new Set(g.to.soloed) })
    if (lasts) settle(g.scene, g.restore)
    g.landed = true
  }

  // --- what is saved

  const save = () => {
    M.saved = clone(lasting())
  }
  const setSaved = (mix: Mix) => {
    M.saved = mix
  }
  const replace = (live: Mix, saved: Mix) => {
    M.live = live
    M.saved = saved
  }
  // another pattern was opened: nothing but what you hear carries over
  const forget = () => {
    leave()
    M.saved = empty()
    M.prev = M.staged = M.morph = null
  }

  return {
    lasting,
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
    replace,
    forget,
  }
}

export type MixStore = ReturnType<typeof createMixStore>
