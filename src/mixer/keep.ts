import type { FeatureContext } from '../feature'
import { atStart, type ChainStep, type State } from './state'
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
  isPlaying?: boolean // the chain
}

// Keep: what you hear is stored for each pattern, so that it is there again after a page reload
// Scenes stay as they are. In the middle of a morph, the knobs are kept where they are, as if it was stopped.
// A chain starts over, as it does when the music stops. If it wasn't paused, that is once the music plays.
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
    isPlaying: !!M.chain,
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
    M.place = atStart()
    if (!mix) return false
    M.scene = mix.scene
    M.marks = { ...mix.marks }
    store.replace(fromSnap(mix.live), fromSnap(mix.saved))
    const [first] = M.steps
    if (first && mix.isPlaying) {
      const snap = M.scenes[first.scene]
      if (snap) {
        M.scene = first.scene
        store.replace(fromSnap(snap), fromSnap(snap))
      }
      M.place = { index: 0, now: first, left: first.cycles, to: null }
      M.chain = { at: null, isResuming: false }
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
