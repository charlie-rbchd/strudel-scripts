import type { FeatureContext } from '../feature'
import type { ChainStep, State } from './state'
import type { Mixer } from './types'
import type { Mixes } from './mixes'
import type { MixStore } from './mix-store'
import type { Morphs } from './morph'
import type { Quantize } from './quantize'
import { deselectFader } from './fader'
import { heardNow, scheduler } from '../shared/strudel'
import { createPatternStore, NO_ID } from './pattern-store'

interface Stored {
  steps: ChainStep[]
  length: number
}

export const MOST_STEPS = 16
const EARLY = 0.5 // seconds before a step that the next scene is known, which is more than Strudel plans ahead
const LENGTH = 8 // cycles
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
  const chains = createPatternStore<Stored>('mixer-chains', 'the chain')
  chains.prune(M.bankId)
  let bank: string | null = null
  let stored: Stored = { steps: [], length: LENGTH }
  const current = () => {
    const id = M.bankId ?? NO_ID
    if (id !== bank) stored = chains.get(id) ?? { steps: [], length: LENGTH }
    bank = id
    return stored
  }
  const save = (change: Partial<Stored>) => {
    stored = { ...current(), ...change }
    chains.set(M.bankId ?? NO_ID, stored)
  }

  const enter = ({ scene }: ChainStep, begin: number, end: number) => {
    if (M.scenes[scene])
      store.step({ scene, asked: true, restore: null, to: mixes.fromSnap(M.scenes[scene]), begin, end })
  }
  const start = () => {
    const steps = current().steps.filter(({ scene }) => M.scenes[scene])
    if (!steps.length) return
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
    const { length } = current()
    chain.at ??= Math.max(0, Math.floor(heardNow(s))) + length // it starts a bit before 0
    const next = (index + 1) % steps.length
    const step = steps[next]
    const decided = quantize.decided()
    // the same scene again only makes it longer, and leaves what you changed in it
    const isNew = index < 0 || steps[index].scene !== step.scene
    const isComing = !!M.morph && !M.morph.landed
    const glide = index >= 0 && step.glide ? Math.min(length, M.morphLen || GLIDE) : 0
    if (decided > chain.at && !isComing) {
      // a revert took it away, or this is late
      if (isNew && M.scene !== step.scene && M.scenes[step.scene]) enter(step, chain.at, chain.at)
      else Object.assign(chain, { index: next, at: chain.at + length })
    } else if (isNew && !isComing && decided > chain.at - glide - EARLY * s.cps)
      enter(step, glide ? Math.max(chain.at - glide, decided) : chain.at, chain.at)
  }
  const timer = setInterval(advance, 15)
  rt.onCleanup(() => clearInterval(timer))

  // --- while its key is down

  let draft: ChainStep[] | null = null
  let isTouched = false // or it was only tapped
  const arm = {
    down() {
      draft = []
      isTouched = false
    },
    add(scene: number, glide: boolean) {
      isTouched = true
      if (draft && M.scenes[scene] && draft.length < MOST_STEPS) draft.push({ scene, glide })
    },
    takeBack() {
      isTouched = true
      draft?.pop()
    },
    changeLength(by: number) {
      isTouched = true
      mixer.setChainLen(current().length * by)
    },
    up() {
      const steps = draft ?? []
      draft = null
      if (steps.length) mixer.playChain(steps)
      else if (!isTouched && !M.chain) start()
    },
    reset() {
      draft = null
    },
  }

  Object.assign(mixer, {
    playChain(steps) {
      const all = steps?.map((step) => (typeof step === 'number' ? { scene: step, glide: false } : step))
      const known = all?.filter(({ scene }) => M.scenes[scene]).slice(0, MOST_STEPS)
      if (known?.length) save({ steps: known })
      start()
    },
    stopChain() {
      if (M.chain) morph.stop()
    },
    setChainLen(cycles) {
      const before = current().length
      const length = Math.min(64, Math.max(1, Math.round(cycles) || 1))
      if (length === before) return
      save({ length })
      const { chain } = M
      if (!chain || chain.at === null || chain.index < 0 || !scheduler()) return
      if (M.morph && !M.morph.landed) {
        store.glide(quantize.decided())
        store.endMorph() // it was on its way to the old one
      }
      const at = chain.at - before + length
      chain.at = at > quantize.decided() ? at : Math.floor(quantize.decided()) + 1
    },
  } satisfies Partial<Mixer>)

  // what the dock shows: the one that plays, or the one that you make
  const view = () => {
    const { steps, length } = current()
    if (draft) {
      const isNew = draft.length > 0 || isTouched // or a tap plays the last one
      return { steps: isNew ? draft : steps, index: null, done: 0, isNew }
    }
    const { chain } = M
    if (!chain) return null
    const s = scheduler()
    const left = s && chain.at !== null ? chain.at - heardNow(s) : length
    return { steps: chain.steps, index: chain.index, done: Math.min(1, Math.max(0, 1 - left / length)), isNew: false }
  }
  // the next other scene, and how long until that is heard
  const remaining = () => {
    const { chain } = M
    const s = scheduler()
    if (!s || !chain || chain.at === null) return null
    const { steps, index, at } = chain
    const following = steps.map((_, i) => steps[(index + 1 + i) % steps.length].scene)
    const skipped = index < 0 ? 0 : following.findIndex((scene) => scene !== steps[index].scene)
    if (skipped < 0) return null // it is the only one
    return { scene: following[skipped], cycles: Math.max(0, at + skipped * current().length - heardNow(s)) }
  }
  return { arm, view, remaining, length: () => current().length }
}

export type Chain = ReturnType<typeof createChain>
