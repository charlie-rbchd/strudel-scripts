import type { State } from './state'
import { MODES, type Mixer, type Mode } from './types'
import type { MixStore } from './mix-store'
import type { Mutes } from './mutes'
import type { Buttons } from './buttons'
import type { All } from './all'
import type { Prefs } from './prefs'
import type { Quantize } from './quantize'
import type { Morphs } from './morph'
import type { Scenes } from './scenes'

// Session: modes, and when queued changes are launched
export function createSession({
  M,
  mixer,
  store,
  mutes,
  buttons,
  all,
  scenes,
  morph,
  prefs,
  quantize,
}: {
  M: State
  mixer: Mixer
  store: MixStore
  mutes: Mutes
  buttons: Buttons
  all: All
  scenes: Scenes
  morph: Morphs
  prefs: Prefs
  quantize: Quantize
}) {
  // whether changes wait: for alt to be released, or for a boundary
  const queueing = () => M.preparing || (M.mode === 'immediate' && quantize.active())
  // the queue is complete: apply it, or let it wait for its boundary
  const launch = () => {
    if (store.queueChangesNothing()) store.cancel()
    else if (M.staged!.over !== null) morph.launch()
    else if (!quantize.active()) store.apply()
    else if (M.staged!.at === null) store.landOn(quantize.next())
  }

  // let go of everything that only lasts while its key is down
  const releaseAll = () => {
    mutes.releaseAll()
    buttons.releaseAll()
    all.release()
    scenes.releaseAll()
  }

  Object.assign(mixer, {
    commit: () => (M.staged && M.staged.over !== null ? morph.launch() : store.apply()), // applies whatever is queued, now
    revert: () => store.now(() => store.queueRevert()),
    restore: () => store.now(() => store.queueRestore()),
    prepareRevert: () => store.queueRevert(),
    prepareRestore: () => store.queueRestore(),
    setMode(mode: Mode) {
      if (mode === M.mode || !MODES.includes(mode)) return
      releaseAll()
      M.mode = mode
      prefs.save()
    },
    cycleMode() {
      mixer.setMode(MODES[(MODES.indexOf(M.mode) + 1) % MODES.length])
    },
  } satisfies Partial<Mixer>)

  return { queueing, launch, releaseAll }
}

export type Session = ReturnType<typeof createSession>
