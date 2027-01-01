import type { Picked, State } from './state'
import type { MixStore, MuteState } from './mix-store'
import type { Mutes } from './mutes'
import type { Buttons } from './buttons'
import type { Morphs } from './morph'
import type { Scenes } from './scenes'
import type { Session } from './session'
import type { Knobs } from './knobs'
import type { KnobKeys } from './knob-keys'
import type { All } from './all'
import { followingView, type Mixer } from './types'
import type { Fills } from './fills'
import type { Quantize } from './quantize'
import { faderView, isFaderSelected } from './fader'
import { clamp01 } from '../shared/range'

// Actions: what a key does, and what a pad would do
// These follow the mode and launch quantization, so a control only has to say what was pressed.
// What doesn't depend on those, such as saving, is on `mixer`. `source` identifies the key or
// pad, so that letting go of it ends what it holds.
export function createActions({
  M,
  mixer,
  store,
  mutes,
  buttons,
  scenes,
  morph,
  session,
  knobs,
  knobKeys,
  all,
  fills,
  quantize,
}: {
  M: State
  mixer: Mixer
  store: MixStore
  mutes: Mutes
  buttons: Buttons
  scenes: Scenes
  morph: Morphs
  session: Session
  knobs: Knobs
  knobKeys: KnobKeys
  all: All
  fills: Fills
  quantize: Quantize
}) {
  const { queueing, launch, releaseAll } = session
  const momentary = () => M.mode === 'momentary' && !M.preparing // what is prepared lasts

  // a change applies now, or is queued: until the gesture ends when it is prepared, until a boundary when quantized
  const change = (now: () => void, queue: () => void) => {
    quantize.land() // a change the scheduler has passed is no longer waiting
    if (!queueing()) return now()
    queue()
    if (!M.preparing) launch()
  }
  const edit = (fn: (s: MuteState) => void) =>
    change(
      () => store.edit(fn),
      () => store.queue(fn),
    )
  const switchTo = (name: string, value: number, source: string) => {
    if (momentary()) return buttons.springs(name) ? mixer.set(name, value) : buttons.hold(source, name, value)
    change(
      () => mixer.set(name, value),
      () => store.queue((s) => (s.presses[name] = value)),
    )
  }
  const press = (name: string, source: string) => {
    quantize.land()
    const { params, presses } = (!momentary() && M.staged) || { params: null, presses: {} }
    switchTo(name, buttons.other(name, { ...(params ?? M.live.params), ...presses }), source)
  }
  // the clock lets go of a morph as soon as it is moved by hand
  const moveFader = (pos: number) => {
    quantize.land()
    if (!M.fader) store.takeOver(pos)
    const land = store.moveFader(clamp01(pos))
    if (land)
      change(
        () => land(store.lasting()),
        () => store.queue(land),
      )
  }
  mixer.setFader = moveFader
  const goTo = (queue: () => void) => change(() => store.now(queue), queue)

  // what was picked applies: alt was released, or another key was pressed
  const settle = () => {
    const { launchQuant = M.launchQuant, fillGrid, view = M.view } = M.picked
    M.picked = {}
    if (launchQuant !== M.launchQuant) mixer.setLaunchQuant(launchQuant)
    if (fillGrid) mixer.setFillQuant(fillGrid[0], fillGrid[0] === 'step' ? fillGrid[1] : undefined)
    if (view !== M.view) mixer.setView(view)
  }

  // one menu at a time: picking in another one applies what was picked before
  const settleOthers = (menu: keyof Picked) => {
    if (Object.keys(M.picked).some((other) => other !== menu)) settle()
  }

  return {
    settle,
    // with the mouse: a menu opens at what is set, and a choice applies at once
    openMenu(menu: 'launchQuant' | 'fillGrid') {
      settleOthers(menu)
      M.picked = menu === 'fillGrid' ? { fillGrid: [M.fillQuant, M.fillSteps] } : { launchQuant: M.launchQuant }
    },
    choose(picked: Picked) {
      M.picked = picked
      settle()
    },
    pickLaunchQuant() {
      settleOthers('launchQuant')
      M.picked.launchQuant = quantize.following(M.picked.launchQuant ?? M.launchQuant)
    },
    pickFillGrid() {
      settleOthers('fillGrid')
      M.picked.fillGrid = fills.followingGrid(M.picked.fillGrid ?? [M.fillQuant, M.fillSteps])
    },
    pickView() {
      settleOthers('view')
      M.picked.view = followingView(M.picked.view ?? M.view)
    },

    // mute or solo track n, 1 = first
    track(n: number, kind: 'muted' | 'soloed', source: string) {
      const key = mutes.resolve(n)
      if (!key) return
      if (momentary()) mutes.hold(source, [key], kind === 'soloed' ? 'solo' : undefined)
      else edit((s) => mutes.flip(s[kind], key))
    },
    clear(kind: 'muted' | 'soloed') {
      if (!momentary()) edit((s) => s[kind].clear())
    },
    muteAll(source: string) {
      if (momentary()) mutes.hold(source, M.tracks, 'mute')
      else
        edit((s) => {
          s.soloed.clear()
          M.tracks.forEach((k) => s.muted.add(k))
        })
    },
    recallScene(n: number, source: string) {
      if (momentary()) scenes.hold(source, n)
      else goTo(() => store.queueScene(n))
    },
    // a morph has its own boundaries
    morphScene(n: number, source: string) {
      quantize.land()
      if (momentary() && M.morphLen)
        scenes.hold(source, n, morph.enter) // the fader stays
      else if (M.preparing) store.queueScene(n, M.morphLen)
      else mixer.morphScene(n)
    },
    morphBack() {
      quantize.land()
      if (M.preparing) store.queueRevert(M.morphLen)
      else mixer.morphBack()
    },
    revert: () => goTo(() => store.queueRevert()),
    morphRestore() {
      quantize.land()
      if (M.preparing) store.queueRestore(M.morphLen)
      else mixer.morphRestore()
    },
    restore: () => goTo(() => store.queueRestore()),
    cancel() {
      M.picked = {}
      quantize.land()
      store.cancel()
      if (!M.chain) morph.stop() // it is too easy to lose one
    },

    fill: { press: fills.press, release: fills.release, cancel: fills.cancel },

    press,
    // the knob that has this number. A button has nothing to turn, so that is pressed.
    pickKnob(n: number, source: string) {
      const name = knobKeys.knobAt(n)
      if (!name || !M.knobs[name]) return
      if (buttons.is(name)) press(name, source)
      else M.selected = name
    },
    moveFader,
    turnKnob(by: number, source: string) {
      if (isFaderSelected(M)) return moveFader(faderView(M)!.pos + by)
      const name = knobs.selected()
      if (!name) return
      if (buttons.is(name)) switchTo(name, knobs.fromPos(name, by > 0 ? 1 : 0), source)
      else if (all.isOn()) {
        const { min, max, step = 0 } = M.knobs[name]
        all.turn(name, Math.sign(by) * Math.max(Math.abs(by), step / (max - min)), momentary()) // at least a whole step
      } else mixer.nudgePos(name, by)
    },
    // by a drag of one of them
    turnAll: (name: string, by: number) => all.turn(name, by, momentary()),
    snapKnob(source: string) {
      if (isFaderSelected(M)) return moveFader(0)
      const name = knobs.selected()
      if (!name) return
      if (buttons.is(name)) switchTo(name, knobs.saved(name), source)
      else if (all.isOn()) all.snap(name, momentary())
      else mixer.set(name, knobs.saved(name))
    },

    // a key or pad was let go
    release(source: string) {
      mutes.release(source)
      buttons.release(source)
      scenes.release(source)
    },
    // what comes next in this gesture lands together at its end
    prepare() {
      releaseAll() // what is held would last
      M.preparing = true
    },
    // the end of a gesture, such as letting go of alt: prepared changes are complete
    finish() {
      M.preparing = false
      releaseAll()
      settle()
      launch()
    },
    // the gesture was interrupted: drop what it prepared, but what waits for a boundary still lands
    abandon() {
      M.preparing = false
      M.picked = {}
      releaseAll()
      if (M.staged?.at === null) store.cancel()
    },
  }
}

export type Actions = ReturnType<typeof createActions>
