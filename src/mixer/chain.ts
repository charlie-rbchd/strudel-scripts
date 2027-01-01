import type { FeatureContext } from '../feature'
import type { ChainStep, State } from './state'
import type { Mixer } from './types'
import type { Mixes } from './mixes'
import type { MixStore } from './mix-store'
import type { Morphs } from './morph'
import type { Quantize } from './quantize'
import { deselectFader } from './fader'
import { heardNow, scheduler } from '../shared/strudel'

const MOST_STEPS = 8 // what fits in the dock
const EARLY = 0.5 // seconds before a step that the next scene is known, which is more than Strudel plans ahead
const LENGTH = 8 // cycles that a scene lasts, until you change it
const GLIDE = 4 // cycles, when morphs are by hand

// Chain: scenes that follow each other by themselves, and go around
// Each step is a morph that ends where the step begins. One that doesn't glide has no length. Anything else that goes to
// a scene ends the chain (see mix-store.ts).
export function createChain({
  rt,
  M,
  mixer,
  mixes,
  store,
  morph,
  quantize,
}: {
  rt: FeatureContext
  M: State
  mixer: Mixer
  mixes: Mixes
  store: MixStore
  morph: Morphs
  quantize: Quantize
}) {
  const enter = ({ scene }: ChainStep, begin: number, end: number) => {
    if (M.scenes[scene]) store.step({ scene, restore: null, to: mixes.fromSnap(M.scenes[scene]), begin, end })
  }
  const start = (steps: ChainStep[]) => {
    deselectFader(M)
    morph.stop()
    if (!scheduler()) return wait(steps)
    const at = quantize.active() ? quantize.next() : Math.ceil(quantize.decided())
    M.chain = { steps, index: -1, at }
    advance()
  }
  // nothing plays: be in the first scene, for when it starts
  const wait = (steps: ChainStep[]) => {
    M.chain = { steps, index: 0, at: null }
    enter(steps[0], 0, 0)
  }

  const advance = () => {
    const { chain } = M
    if (!chain) return
    const { steps, index } = chain
    const s = scheduler()
    if (!s) {
      if (chain.at !== null) wait(steps) // it stopped, and starts over with the music
      return
    }
    const length = steps[index]?.cycles ?? 0 // of the one that plays
    chain.at ??= Math.max(0, Math.floor(heardNow(s))) + length // it starts a bit before 0
    const next = (index + 1) % steps.length
    const step = steps[next]
    const decided = quantize.decided()
    // the same scene again only makes it longer, and leaves what you changed in it
    const isNew = index < 0 || steps[index].scene !== step.scene
    const isComing = !!M.morph && !M.morph.landed
    const glide = step.glide ? Math.min(length, M.morphLen || GLIDE) : 0
    if (decided > chain.at && !isComing) {
      // a revert took it away, or this is late
      if (isNew && M.scene !== step.scene && M.scenes[step.scene]) enter(step, chain.at, chain.at)
      else Object.assign(chain, { index: next, at: chain.at + step.cycles })
    } else if (isNew && !isComing && decided > chain.at - glide - EARLY * s.cps)
      enter(step, glide ? Math.max(chain.at - glide, decided) : chain.at, chain.at)
  }
  const timer = setInterval(advance, 15)
  rt.onCleanup(() => clearInterval(timer))

  // --- while its key is down

  let draft: ChainStep[] | null = null
  let cycles = LENGTH // of the scene that you add next, which lasts as long as the one before it
  let isEnding = false // Delete was pressed once
  const lengthOf = (cycles: number) => Math.min(64, Math.max(1, Math.round(cycles) || LENGTH))
  const reset = () => {
    draft = null
    cycles = LENGTH
    isEnding = false
  }
  const arm = {
    down() {
      reset()
      draft = []
    },
    add(scene: number, glide: boolean) {
      isEnding = false
      if (draft && M.scenes[scene] && draft.length < MOST_STEPS) draft.push({ scene, glide, cycles })
    },
    // takes the last scene back, or with none, ends the chain that plays when you press it twice
    remove() {
      if (draft?.pop()) return
      if (isEnding) mixer.stopChain()
      isEnding = !isEnding && !!M.chain
    },
    changeLength(by: number) {
      isEnding = false
      cycles = lengthOf(Math.max(1, cycles * by))
      const last = draft?.at(-1)
      if (last) last.cycles = cycles
    },
    up() {
      if (draft?.length) mixer.playChain(draft)
      reset()
    },
    reset,
    hint() {
      if (isEnding) return '<b>CLEAR</b> delete again: the chain'
      const last = draft?.at(-1)
      return `<b>NEXT</b> press 1-9 · shift to glide · - = how long ${last ? last.scene : 'it'} lasts`
    },
  }

  Object.assign(mixer, {
    playChain(steps) {
      const all = steps.map((step) => (typeof step === 'number' ? { scene: step } : step))
      const known = all.filter(({ scene }) => M.scenes[scene]).slice(0, MOST_STEPS)
      if (!known.length) return
      start(known.map(({ scene, glide = false, cycles = LENGTH }) => ({ scene, glide, cycles: lengthOf(cycles) })))
    },
    stopChain() {
      if (M.chain) morph.stop()
    },
  } satisfies Partial<Mixer>)

  // what the dock shows: the one that you make, or the one that plays
  const view = () => {
    const { chain } = M
    if (draft && (draft.length || !chain))
      return { steps: draft, index: null, done: 0, next: draft.length < MOST_STEPS ? cycles : null }
    if (!chain) return null
    const { steps, index, at } = chain
    const s = scheduler()
    const length = steps[index]?.cycles
    const done = s && at !== null && length ? 1 - (at - heardNow(s)) / length : 0
    return { steps, index, done: Math.min(1, Math.max(0, done)), next: null }
  }
  // the next other scene, and how long until that is heard
  const remaining = () => {
    const { chain } = M
    const s = scheduler()
    if (!s || !chain || chain.at === null) return null
    const { steps, index } = chain
    let { at } = chain
    for (let i = 1; i <= steps.length; i++) {
      const { scene, cycles } = steps[(index + i) % steps.length]
      if (scene !== steps[index]?.scene) return { scene, cycles: Math.max(0, at - heardNow(s)) }
      at += cycles
    }
    return null // it is the only one
  }
  return { arm, view, remaining }
}

export type Chain = ReturnType<typeof createChain>
