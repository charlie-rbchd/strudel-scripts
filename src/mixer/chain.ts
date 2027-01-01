import type { FeatureContext } from '../feature'
import type { ChainStep, Place, State } from './state'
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
  const rewind = () => {
    M.place = { index: -1, now: null, left: 0 }
  }
  const isIn = ({ index, now }: Place) => !!now && M.steps[index] === now
  const nextStep = () =>
    M.chain?.isResuming && isIn(M.place) ? M.place.now! : M.steps[(M.place.index + 1) % M.steps.length]
  // a step that was paused only has what was left of it, in whole cycles to stay on the beat
  const turnOf = (step: ChainStep) =>
    M.chain?.isResuming && step === M.place.now ? Math.max(1, Math.round(M.place.left)) : step.cycles
  const take = (step: ChainStep) => {
    M.place = { index: M.steps.indexOf(step), now: step, left: turnOf(step) }
  }

  // from where it was paused
  const start = () => {
    if (!M.steps.some(({ scene }) => M.scenes[scene])) return
    deselectFader(M)
    morph.stop()
    M.chain = { at: null, isResuming: true }
    if (!scheduler()) return wait()
    M.chain.at = quantize.active() ? quantize.next() : Math.ceil(quantize.decided())
    advance()
  }
  // nothing plays: be in the scene already, for when it starts
  const wait = () => {
    const step = nextStep()
    const isNew = !isIn(M.place) || M.scene !== step.scene
    take(step)
    M.chain = { at: null, isResuming: false }
    if (isNew) enter(step, 0, 0)
  }
  // While it plays, it goes on with the new steps. What you hear stays until its turn is over, also without a step for it.
  const change = (steps: ChainStep[]) => {
    if (!steps.length) {
      mixer.stopChain()
      M.steps = steps
      return rewind()
    }
    const before = M.steps.length ? nextStep() : null
    const same = steps.findIndex((step, i) => step !== M.steps[i])
    M.steps = steps
    // the step that it was in is gone: go on with what came in its place
    if (!isIn(M.place)) M.place.index = Math.min(M.place.index, (same < 0 ? steps.length : same) - 1)
    const { chain } = M
    if (!chain) return
    if (chain.at === null && !isIn(M.place)) return wait()
    if (!M.morph || M.morph.landed || nextStep() === before) return
    store.glide(quantize.decided())
    store.endMorph() // it was on its way to the old one
  }

  let isRunning = false // the music
  const advance = () => {
    const { chain, place } = M
    const s = scheduler()
    if (!s) {
      if (isRunning) rewind() // it starts over with the music
      if (isRunning && chain) wait()
      isRunning = false
      return
    }
    isRunning = true
    if (!chain) return
    chain.at ??= Math.max(0, Math.floor(heardNow(s))) + place.left // it starts a bit before 0
    const { at, isResuming } = chain
    const { now } = place
    if (now && !isResuming) place.left = Math.min(now.cycles, Math.max(0, at - heardNow(s)))
    const step = nextStep()
    const decided = quantize.decided()
    // The same scene again only makes it longer, and leaves what you changed in it. So does going on with it.
    const isNew = (isResuming && now ? M.scene : now?.scene) !== step.scene
    const isComing = !!M.morph && !M.morph.landed
    const glide = step.glide && !isResuming ? Math.min(now?.cycles ?? 0, M.morphLen || GLIDE) : 0
    if (decided > at && !isComing) {
      // a revert took it away, or this is late
      if (isNew && M.scene !== step.scene && M.scenes[step.scene]) return enter(step, at, at)
      take(step)
      Object.assign(chain, { at: at + M.place.left, isResuming: false })
    } else if (isNew && !isComing && decided > at - glide - EARLY * s.cps)
      enter(step, glide ? Math.max(at - glide, decided) : at, at)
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
      const tap = isTap && M.steps.length ? `release to ${M.chain ? 'pause' : 'play'} · ` : ''
      return `<b>NEXT</b> ${tap}press 1-9 · shift to glide · - = how long the next one lasts`
    },
  }

  Object.assign(mixer, {
    playChain(steps) {
      const all = steps?.map((step) => (typeof step === 'number' ? { scene: step } : step))
      const known = all?.filter(({ scene }) => M.scenes[scene]).slice(0, MOST_STEPS)
      if (known?.length) {
        mixer.stopChain()
        rewind()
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
    if (!draft && (!M.steps.length || hasFader(M))) return null
    const steps = draft ?? M.steps
    const { index, now, left } = M.place
    return {
      steps,
      index: now && steps[index] === now ? index : null,
      done: now ? 1 - left / now.cycles : 0,
      next: draft && draft.length < MOST_STEPS ? cycles : null,
      isOn: !!M.chain || !!draft,
    }
  }
  return { arm, view }
}

export type Chain = ReturnType<typeof createChain>
