import type { FeatureContext } from '../feature'
import type { ChainStep, State } from './state'
import type { Snapshot } from './types'
import type { Mixes } from './mixes'
import type { MixStore } from './mix-store'
import { createPatternStore, NO_ID } from './pattern-store'

interface Kept {
  scene: number
  live: Snapshot
  saved: Snapshot
  marks: State['marks'] // or the markers in the code would count as new, and undo what you did by hand
  chain?: ChainStep[]
  place?: { index: number; left: number; isPlaying: boolean } // of the chain
}

// Keep: what you hear is stored for each pattern, so that it is there again after a page reload
// Scenes stay as they are. In the middle of a morph, the knobs are kept where they are, as if it was stopped.
// A chain goes on from where it was, once the music plays. That is in whole cycles, to not store it all the time.
export function createKeep({ rt, M, mixes, store }: { rt: FeatureContext; M: State; mixes: Mixes; store: MixStore }) {
  const EVERY_MS = 500
  const kept = createPatternStore<Kept>('mixer-kept', 'what you hear')
  const { toSnap, fromSnap } = mixes

  const now = (): Kept => ({
    scene: M.scene,
    live: toSnap(store.lasting()),
    saved: toSnap(M.saved),
    marks: { ...M.marks },
    chain: M.steps,
    place: M.steps.length
      ? { index: M.place.index, left: Math.max(1, Math.round(M.place.left)), isPlaying: !!M.chain }
      : undefined,
  })
  let last = '' // what was stored, or what there was to start with
  const save = () => {
    if (M.bankId === null || M.bankId === NO_ID) return
    const mix = now()
    const text = JSON.stringify(mix)
    if (text === last) return
    last = text
    kept.set(M.bankId, mix)
  }
  // go to what was kept for the pattern that is open now, if anything
  const bringBack = () => {
    const mix = M.bankId !== null && M.bankId !== NO_ID ? kept.get(M.bankId) : undefined
    last = '' // whatever is heard is new to this pattern
    M.steps = mix?.chain ?? []
    M.place = { index: -1, now: null, left: 0 }
    if (!mix) return false
    M.scene = mix.scene
    M.marks = { ...mix.marks }
    store.replace(fromSnap(mix.live), fromSnap(mix.saved))
    if (mix.place) {
      const { index, left, isPlaying } = mix.place
      const now = M.steps[index] ?? null
      M.place = { index, now, left }
      if (isPlaying) M.chain = { at: null, isResuming: !now }
    }
    last = JSON.stringify(now())
    return true
  }
  // the pattern has nothing of its own yet: it starts as its code says
  const startOver = () => {
    M.marks = {}
    store.replace(mixes.empty(), M.saved)
    last = JSON.stringify(now())
  }

  const timer = setInterval(save, EVERY_MS)
  rt.listen('pagehide', save)
  rt.onCleanup(() => {
    clearInterval(timer)
    save()
  })

  return { save, bringBack, startOver, prune: kept.prune }
}

export type Keep = ReturnType<typeof createKeep>
