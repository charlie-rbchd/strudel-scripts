import type { FeatureContext } from '../feature'
import type { Active, Morph, State } from './state'
import type { KnobSpec, Mix, Mixer } from './types'
import type { Mixes } from './mixes'
import type { MixStore } from './mix-store'
import type { Prefs } from './prefs'
import type { Quantize } from './quantize'
import { heardAt, heardNow, scheduler } from '../shared/strudel'
import { snapTo } from './knobs'
import { deselectFader, selectFader } from './fader'
import { posIn, valIn } from '../shared/range'

// the morph that is heard: that of a held scene covers any other
export const morphOf = (M: State) => (M.held ? M.held.morph : M.morph)

// the value of a knob on its way between two others
export const between = (spec: KnobSpec, from: number, to: number, done: number) =>
  done === 0
    ? from
    : done === 1
      ? to
      : snapTo(spec, valIn(spec, posIn(spec, from) + done * (posIn(spec, to) - posIn(spec, from))))

// a mix as it is at some point of a morph: the knobs are on their way, and the rest changes at the end
export function glideAt({ from, to, begin, end, landed }: Morph, specs: State['knobs'], mix: Mix, cycle: number): Mix {
  if (cycle < begin) return mix
  const done = end > begin ? Math.min(1, (cycle - begin) / (end - begin)) : 1 // one of a chain can be a jump
  const params = { ...mix.params }
  for (const [name, start] of Object.entries(from)) {
    const spec = specs[name]
    if (!spec) continue
    params[name] = between(spec, start, to.params[name] ?? spec.def, done)
  }
  return { ...(done === 1 && !landed ? to : mix), params }
}

// Morph: go to a scene over a number of cycles
// Events read the knobs for their own time (see quantize.ts). What you see, and notes that ring, follow the
// time that is heard. The scheduler is ahead of that, so a morph ends in two steps: the mutes and solos once
// the scheduler has passed the end, with the audio time at which to change them, and the knobs once it is heard.
export function createMorph({
  rt,
  M,
  mixer,
  mixes,
  store,
  prefs,
  quantize,
}: {
  rt: FeatureContext
  M: State
  mixer: Mixer
  mixes: Mixes
  store: MixStore
  prefs: Prefs
  quantize: Quantize
}) {
  // the knobs stay where the notes that are already planned have them, or the fader
  const stop = () => {
    if (scheduler()) store.glide(quantize.decided())
    M.morph = M.fader = M.chain = null
    if (M.held) M.held.morph = null
  }

  const start = (scene: number, to: Mix, cycles: number, { asked = false, restore = null as Active | null } = {}) => {
    if (!cycles) {
      stop()
      store.fade({ scene, restore, to })
      return selectFader(M)
    }
    cycles = Math.max(1, cycles)
    deselectFader(M)
    const now = quantize.decided()
    const before = M.morph && !M.morph.landed ? (M.morph.since ?? M.morph.begin) : now
    const replaces = before < now // one that is under way
    stop() // the one before it
    const boundary = quantize.active() ? quantize.next() : null
    // One that is under way turns to the new scene at once, so that the knobs don't stop until the boundary. The time
    // it took so far counts, so that the end stays where it is.
    const begin = replaces ? now : (boundary ?? now)
    const since = replaces ? before : begin
    // without a boundary, it has to be on a cycle
    let end = boundary === null ? Math.round(since + cycles) : since + cycles
    if (end <= now) end = boundary ?? Math.floor(now) + 1 // the length was made shorter than that
    store.morph({ scene, asked, restore, to, begin, since, end })
  }
  // nothing plays: go there at once
  const canStart = (cycles: number) => !cycles || !!scheduler()
  // For as long as a key is held. It starts at once, as everything in momentary mode.
  const enter = (scene: number) => {
    if (!scheduler() || !M.morphLen) return store.enter(scene)
    const begin = quantize.decided()
    store.glide(begin)
    store.enter(scene, { begin, end: Math.round(begin + M.morphLen) })
  }
  // the scene that was queued to morph to, with what was changed since
  const launch = () => {
    const { scene, restore, muted, soloed, params, presses, over } = M.staged!
    const to = { muted, soloed, params: { ...params, ...presses } }
    if (canStart(over!)) start(restore?.scene ?? scene ?? M.scene, to, over!, { asked: !!scene, restore })
    else store.apply()
  }

  const advance = () => {
    const morphs = [M.morph, M.held?.morph].filter((g) => !!g)
    if (!morphs.length) return
    const s = scheduler()
    for (const g of morphs) {
      if (g.landed || (s && quantize.decided() <= g.end)) continue
      store.arrive(g)
      quantize.landed(s ? heardAt(s, g.end) : 0)
    }
    const now = s ? heardNow(s) : Infinity // stopped: at once
    store.glide(now)
    if (M.morph && now >= M.morph.end) M.morph = null
    if (M.held?.morph && now >= M.held.morph.end) M.held.morph = null
  }
  const timer = setInterval(advance, 15)
  rt.onCleanup(() => clearInterval(timer))

  // where it goes, and how long until that is heard
  const remaining = () => {
    const s = scheduler()
    const g = morphOf(M)
    if (M.chain && g === M.morph) return null // the chain shows that
    return g && s ? { scene: g.scene, restore: !!g.restore, cycles: Math.max(0, g.end - heardNow(s)) } : null
  }

  Object.assign(mixer, {
    morphScene(n, cycles = M.morphLen) {
      if (!M.scenes[n]) return
      if (canStart(cycles)) start(n, mixes.fromSnap(M.scenes[n]), cycles, { asked: true })
      else mixer.recallScene(n)
    },
    morphBack(cycles = M.morphLen) {
      if (canStart(cycles)) start(M.scene, mixes.clone(M.saved), cycles)
      else mixer.revert()
    },
    morphRestore(cycles = M.morphLen) {
      const { prev } = M
      if (!prev) return
      if (canStart(cycles)) start(prev.active.scene, mixes.clone(prev), cycles, { restore: prev.active })
      else mixer.restore()
    },
    setMorphLen(cycles) {
      M.morphLen = Math.min(64, Math.max(0, Math.round(cycles) || 0))
      prefs.save()
    },
  } satisfies Partial<Mixer>)

  return { enter, launch, stop, remaining }
}

export type Morphs = ReturnType<typeof createMorph>
