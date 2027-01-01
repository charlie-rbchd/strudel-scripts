import { DELETE, ENTER, type Hint, inCycles, SHIFT } from '../shared/hint'
import type { FeatureContext } from '../feature'
import { atStart, type ChainStep, type Place, type State } from './state'
import type { Mixer } from './types'
import type { Mixes } from './mixes'
import type { MixStore } from './mix-store'
import type { Morphs } from './morph'
import type { Quantize } from './quantize'
import { deselectFader, hasFader } from './fader'
import { heardNow, scheduler } from '../shared/strudel'

export const MOST_STEPS = 8 // what fits in the dock
export const LONGEST = 64 // cycles
const EARLY = 0.5 // seconds before a step that the next scene is known, which is more than Strudel plans ahead
const LENGTH = 8 // cycles that a scene lasts, until you change it
const GLIDE = 4 // cycles, when morphs are by hand

// What the steps become, and the ones that they were
type Draft = (ChainStep & { of?: ChainStep })[]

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
    M.place = atStart()
  }
  const isIn = ({ index, now }: Place) => !!now && M.steps[index] === now
  const isEmpty = ({ scene }: ChainStep) => !M.scenes[scene]
  // one whose scene was cleared has no turn, for as long as it is empty
  const nextStep = () => {
    const { to, now, index } = M.place
    if (to && !isEmpty(to)) return to
    if (M.chain?.isResuming && isIn(M.place) && !isEmpty(now!)) return now!
    const inOrder = M.steps.map((_, i) => M.steps[(index + 1 + i) % M.steps.length])
    return inOrder.find((step) => !isEmpty(step)) ?? inOrder[0]
  }
  // a step that was paused only has what was left of it, in whole cycles to stay on the beat
  const turnOf = (step: ChainStep) =>
    M.chain?.isResuming && !M.place.to && step === M.place.now ? Math.max(1, Math.round(M.place.left)) : step.cycles
  const take = (step: ChainStep) => {
    M.place = { index: M.steps.indexOf(step), now: step, left: turnOf(step), to: null }
  }

  // from where it was paused
  const start = () => {
    if (M.steps.every(isEmpty)) return
    deselectFader(M)
    store.cancelMix()
    morph.stop()
    M.chain = { at: null, isResuming: true }
    if (!scheduler()) return wait()
    M.chain.at = boundary()
    advance()
  }
  // to a step of your choice, which gets its whole turn. While it is paused, that is for when it goes on.
  const go = (step: ChainStep) => {
    const { chain } = M
    if (isEmpty(step)) return
    M.place.to = step
    if (!chain) return
    store.cancelMix()
    if (chain.at === null) return wait()
    turnBack()
    Object.assign(chain, { at: boundary(), isResuming: false })
  }
  const boundary = () => (quantize.active() ? quantize.next() : Math.ceil(quantize.decided()))
  // it was on its way to a step that isn't next anymore
  const turnBack = () => {
    if (!M.morph || M.morph.landed) return
    store.glide(quantize.decided())
    store.endMorph()
  }
  // nothing plays: be in the scene already, for when it starts
  const wait = () => {
    const step = nextStep()
    const isNew = !!M.place.to || !isIn(M.place) || M.scene !== step.scene
    take(step)
    M.chain = { at: null, isResuming: false }
    if (isNew) enter(step, 0, 0)
  }
  // While it plays, it goes on with the new steps. What you hear stays until its turn is over, also without a step for it.
  const change = (to: Draft) => {
    if (!to.length) {
      mixer.pauseChain()
      M.steps = []
      return rewind()
    }
    const before = M.steps.length ? nextStep() : null
    const { place, steps: old } = M
    const wasGlide = before?.glide
    const length = place.now?.cycles ?? 0
    const steps = to.map(({ of, ...step }) => (of ? Object.assign(of, step) : step)) // the same ones, to know where it is
    M.steps = steps
    // the last one until where it was that is still there
    const last = old
      .slice(0, place.index + 1)
      .filter((step) => steps.includes(step))
      .at(-1)
    place.index = steps.indexOf((place.now && steps.includes(place.now) ? place.now : last)!)
    if (place.to && !steps.includes(place.to)) place.to = null
    // the turn that it is in changes as well, unless it is about to go elsewhere
    const longer = place.to ? 0 : (place.now?.cycles ?? 0) - length
    if (longer) place.left = Math.max(1, place.left + longer)
    const { chain } = M
    if (!chain) return
    if (chain.at === null && !isIn(M.place)) return wait()
    if (chain.at !== null && !chain.isResuming && longer) {
      const at = chain.at + longer
      chain.at = at > quantize.decided() ? at : boundary()
    }
    if (nextStep() !== before || before?.glide !== wasGlide || longer) turnBack()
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
    if (store.isLeaving() && M.staged!.at !== null && M.staged!.at <= at) return // that lands before the next step
    const step = nextStep()
    const decided = quantize.decided()
    // The same scene again only makes it longer, and leaves what you changed in it. So does going on with it.
    const isNew = !!place.to || (isResuming && now ? M.scene : now?.scene) !== step.scene
    const isComing = !!M.morph && !M.morph.landed
    const glide = step.glide && !isResuming && !place.to ? Math.min(now?.cycles ?? 0, M.morphLen || GLIDE) : 0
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

  const toDraft = (): Draft => M.steps.map((step) => ({ ...step, of: step }))
  // one level of undo, for everything that you changed while the key was down
  let last: { at: number; bank: string | null; steps: Draft } | null = null
  const edit = (to: Draft) => {
    last = { at: performance.now(), bank: M.bankId, steps: toDraft() }
    change(to)
  }
  // While the key is still down, that is what you changed since then, if anything
  const undo = () => {
    const before = draft && isChanged ? null : last
    if (!before && !(draft && isChanged)) return null
    const run = () => {
      if (before) {
        last = null
        change(before.steps)
      }
      if (!draft) return
      // stay on the one that is selected, or else the closest one before it
      const left = (isSelected ? draft.slice(0, cursor + 1) : []).map(({ of }) => M.steps.indexOf(of!))
      const index = left.filter((i) => i >= 0).at(-1)
      arm.down()
      if (index !== undefined) arm.select(index)
    }
    return before ? { at: before.at, run: before.bank === M.bankId ? run : null } : { at: performance.now(), run }
  }

  // --- while its key is down

  let draft: Draft | null = null
  let cycles = LENGTH // of the scenes that you add next
  let isChanged = false
  let cursor = -1 // the scene in the draft after which you add, and that you take out
  let isSelected = false // or the cursor is after it, for the next one
  let isMoved = false
  const lengthOf = (cycles: number) => Math.min(LONGEST, Math.max(1, Math.round(cycles) || LENGTH))
  const reset = () => {
    draft = null
    isChanged = isSelected = isMoved = false
  }
  const apply = () => {
    if (!draft || !isChanged) return
    edit(draft)
    draft = toDraft()
    isChanged = false
  }
  const arm = {
    down() {
      reset()
      draft = toDraft()
      cursor = draft.length - 1
      cycles = draft.at(-1)?.cycles ?? LENGTH
    },
    add(scene: number, glide: boolean) {
      if (!draft || !M.scenes[scene] || draft.length >= MOST_STEPS) return
      draft.splice(++cursor, 0, { scene, glide, cycles })
      isChanged = true
      isSelected = false
    },
    takeOut() {
      if (!draft || cursor < 0) return
      draft.splice(cursor--, 1)
      isChanged = true
      if (cursor < 0) isSelected = false
      if (isSelected) cycles = draft[cursor].cycles
    },
    select(index: number) {
      if (!draft?.length) return
      isSelected = isMoved = true
      cursor = index
      cycles = draft[index].cycles // also for what you add after it
    },
    // First from the one that plays, and around. After the last one comes the place for the next one, if there is room.
    move(by: number) {
      if (!draft?.length) return
      const { to, now } = M.place
      const size = draft.length
      const from = isSelected ? cursor : isMoved || isChanged ? -1 : draft.findIndex(({ of }) => of === (to ?? now))
      const index = from >= 0 ? from + by : by < 0 ? cursor : (cursor + 1) % size
      if (draft[index]) return arm.select(index)
      if (size === MOST_STEPS) return arm.select(index < 0 ? size - 1 : 0)
      isSelected = false
      isMoved = true
      cursor = size - 1
      cycles = draft[cursor].cycles
    },
    // of the one that is selected, or else of the next one
    changeLength(by: number) {
      cycles = lengthOf(Math.max(1, cycles * by))
      if (!draft || !isSelected || draft[cursor].cycles === cycles) return
      draft[cursor].cycles = cycles
      isChanged = true
    },
    // whether the knobs move to it
    toggleGlide() {
      if (!draft || !isSelected) return
      draft[cursor].glide = !draft[cursor].glide
      isChanged = true
    },
    // play from the one that is selected, or from where it was paused
    play() {
      apply()
      const step = isSelected ? M.steps[cursor] : null
      if (M.chain && step) go(step)
      if (M.chain) return
      if (step) go(step)
      start()
    },
    pause() {
      apply()
      mixer.pauseChain()
    },
    up() {
      apply()
      reset()
    },
    reset,
    hint(): Hint {
      if (M.steps.length && !draft?.length) return { title: 'RELEASE to clear the chain', keys: [['1-9', 'add']] }
      const play: [string, string] = [ENTER, 'play']
      const change: [string, string][] = [
        ['- =', inCycles(cycles)],
        [SHIFT, 'glide'],
      ]
      const takeOut: [string, string] = [DELETE, 'take out']
      if (draft && isSelected) return { title: `SCENE ${draft[cursor].scene}`, keys: [play, ...change, takeOut] }
      if (!draft?.length) return { title: 'NEXT', keys: [['1-9', 'add'], ...change] }
      return {
        title: 'NEXT',
        keys: [['1-9', 'add'], M.chain ? ['.', 'pause'] : play, ...change, ['[ ]', 'select'], takeOut],
      }
    },
  }

  Object.assign(mixer, {
    playChain(steps) {
      const all = steps?.map((step) => (typeof step === 'number' ? { scene: step } : step))
      const known = all?.filter(({ scene }) => M.scenes[scene]).slice(0, MOST_STEPS)
      if (known?.length) {
        mixer.pauseChain()
        rewind()
        last = null
        M.steps = known.map(({ scene, glide = false, cycles = LENGTH }) => ({ scene, glide, cycles: lengthOf(cycles) }))
      }
      start()
    },
    pauseChain() {
      if (M.chain) morph.stop()
    },
  } satisfies Partial<Mixer>)

  // what the dock shows, unless the fader is there
  // While another key took over, it is as if this one isn't down
  const view = (isActive: boolean) => {
    const shown = isActive ? draft : null
    if (!shown && (!M.steps.length || hasFader(M))) return null
    const steps = shown ?? M.steps
    const { now, left, to } = M.place
    return {
      steps,
      now: shown ? shown.find(({ of }) => of && of === now) : now,
      target: shown ? shown.find(({ of }) => of && of === to) : to,
      selected: isSelected ? shown?.[cursor] : null,
      isEmpty,
      done: now ? 1 - left / now.cycles : 0,
      cursor: shown && (isSelected || shown.length < MOST_STEPS) ? { after: cursor, cycles } : null,
      isOn: !!M.chain || !!shown,
    }
  }
  // a click on one of them
  const pick = (index: number) => {
    if (draft) arm.select(index)
    else if (M.steps[index]) go(M.steps[index])
  }
  const toggle = () => (M.chain ? arm.pause() : arm.play())
  return { arm, view, pick, toggle, undo }
}

export type Chain = ReturnType<typeof createChain>
