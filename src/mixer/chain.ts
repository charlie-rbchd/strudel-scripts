import type { FeatureContext } from '../feature'
import type { ChainStep, Playing, State } from './state'
import type { Mixer } from './types'
import type { Mixes } from './mixes'
import type { MixStore } from './mix-store'
import type { Morphs } from './morph'
import type { Quantize } from './quantize'
import { deselectFader, hasFader } from './fader'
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
  const start = () => {
    if (!M.steps.some(({ scene }) => M.scenes[scene])) return
    deselectFader(M)
    morph.stop()
    if (!scheduler()) return wait()
    const at = quantize.active() ? quantize.next() : Math.ceil(quantize.decided())
    M.chain = { index: -1, now: null, at }
    advance()
  }
  // nothing plays: be in the first scene, for when it starts
  const wait = () => {
    M.chain = { index: 0, now: M.steps[0], at: null }
    enter(M.steps[0], 0, 0)
  }
  const nextOf = ({ index }: Playing) => M.steps[(index + 1) % M.steps.length]
  // While it plays, it goes on with the new steps. What you hear stays until its turn is over, also without a step for it.
  const change = (steps: ChainStep[]) => {
    const { chain } = M
    if (!steps.length) mixer.stopChain()
    const before = chain && nextOf(chain)
    M.steps = steps
    if (!chain || !steps.length) return
    if (chain.at === null && steps[0] !== chain.now) return wait()
    chain.index = Math.min(chain.index, steps.length - 1)
    if (!M.morph || M.morph.landed || nextOf(chain) === before) return
    store.glide(quantize.decided())
    store.endMorph() // it was on its way to the old one
  }

  const advance = () => {
    const { chain } = M
    if (!chain) return
    const { now } = chain
    const s = scheduler()
    if (!s) {
      if (chain.at !== null) wait() // it stopped, and starts over with the music
      return
    }
    const length = now?.cycles ?? 0 // of the one that plays
    chain.at ??= Math.max(0, Math.floor(heardNow(s))) + length // it starts a bit before 0
    const step = nextOf(chain)
    const decided = quantize.decided()
    // the same scene again only makes it longer, and leaves what you changed in it
    const isNew = now?.scene !== step.scene
    const isComing = !!M.morph && !M.morph.landed
    const glide = step.glide ? Math.min(length, M.morphLen || GLIDE) : 0
    if (decided > chain.at && !isComing) {
      // a revert took it away, or this is late
      if (isNew && M.scene !== step.scene && M.scenes[step.scene]) enter(step, chain.at, chain.at)
      else Object.assign(chain, { index: M.steps.indexOf(step), now: step, at: chain.at + step.cycles })
    } else if (isNew && !isComing && decided > chain.at - glide - EARLY * s.cps)
      enter(step, glide ? Math.max(chain.at - glide, decided) : chain.at, chain.at)
  }
  const timer = setInterval(advance, 15)
  rt.onCleanup(() => clearInterval(timer))

  // --- while its key is down

  let draft: ChainStep[] | null = null // what the steps become
  let cycles = LENGTH // of the scenes that you add next
  let isChanged = false
  let isTap = false // no other key since
  const lengthOf = (cycles: number) => Math.min(64, Math.max(1, Math.round(cycles) || LENGTH))
  const reset = () => {
    draft = null
    isChanged = isTap = false
  }
  const arm = {
    down() {
      reset()
      draft = [...M.steps]
      isTap = true
      cycles = draft.at(-1)?.cycles ?? LENGTH
    },
    add(scene: number, glide: boolean) {
      isTap = false
      if (!draft || !M.scenes[scene] || draft.length >= MOST_STEPS) return
      draft.push({ scene, glide, cycles })
      isChanged = true
    },
    takeBack() {
      isTap = false
      if (draft?.pop()) isChanged = true
    },
    changeLength(by: number) {
      isTap = false
      cycles = lengthOf(Math.max(1, cycles * by))
    },
    up() {
      if (draft && isChanged) change(draft)
      else if (isTap && M.chain) mixer.stopChain()
      else if (isTap) start()
      reset()
    },
    reset,
    stray() {
      isTap = false
    },
    hint() {
      if (M.steps.length && !draft?.length) return '<b>RELEASE to clear the chain</b> · or press 1-9'
      const tap = isTap && M.steps.length ? `release to ${M.chain ? 'stop' : 'play'} · ` : ''
      return `<b>NEXT</b> ${tap}press 1-9 · shift to glide · - = how long the next one lasts`
    },
  }

  Object.assign(mixer, {
    playChain(steps) {
      const all = steps?.map((step) => (typeof step === 'number' ? { scene: step } : step))
      const known = all?.filter(({ scene }) => M.scenes[scene]).slice(0, MOST_STEPS)
      if (known?.length) {
        mixer.stopChain()
        M.steps = known.map(({ scene, glide = false, cycles = LENGTH }) => ({ scene, glide, cycles: lengthOf(cycles) }))
      }
      start()
    },
    stopChain() {
      if (M.chain) morph.stop()
    },
  } satisfies Partial<Mixer>)

  // what the dock shows, unless the fader is there
  const view = () => {
    const { chain } = M
    if (!draft && (!M.steps.length || hasFader(M))) return null
    const steps = draft ?? M.steps
    const s = scheduler()
    const { now = null, at = null } = chain ?? {}
    const done = s && now && at !== null ? 1 - (at - heardNow(s)) / now.cycles : 0
    return {
      steps,
      index: chain && steps[chain.index] === now ? chain.index : null,
      done: Math.min(1, Math.max(0, done)),
      next: draft && draft.length < MOST_STEPS ? cycles : null,
      isOn: !!chain || !!draft,
    }
  }
  return { arm, view }
}

export type Chain = ReturnType<typeof createChain>
