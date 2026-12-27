import type { State } from './state'
import type { Mixer, Mode } from './types'
import type { MixStore } from './mix-store'
import type { Mutes } from './mutes'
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
  scenes,
  morph,
  prefs,
  quantize,
}: {
  M: State
  mixer: Mixer
  store: MixStore
  mutes: Mutes
  scenes: Scenes
  morph: Morphs
  prefs: Prefs
  quantize: Quantize
}) {
  const prepared = () => M.mode === 'prepared'
  // whether changes wait: for alt to be released, or for a boundary
  const queueing = () => prepared() || (M.mode === 'immediate' && quantize.active())
  // the queue is complete: apply it, or let it wait for its boundary
  const launch = () => {
    if (store.queueChangesNothing()) store.cancel()
    else if (M.staged!.over) morph.launch()
    else if (!quantize.active()) store.apply()
    else if (M.staged!.at === null) store.landOn(quantize.next())
  }

  // let go of everything that only lasts while its key is down
  const releaseAll = () => {
    mutes.releaseAll()
    scenes.releaseAll()
  }

  Object.assign(mixer, {
    commit: () => (M.staged?.over ? morph.launch() : store.apply()), // applies whatever is queued, now
    revert: () => store.now(() => store.queueRevert()),
    restore: () => store.now(() => store.queueRestore()),
    prepareRevert: () => store.queueRevert(),
    prepareRestore: () => store.queueRestore(),
    setMode(mode: Mode) {
      if (mode === M.mode) return
      if (M.mode === 'prepared') launch() // leaving prepared applies anything queued
      if (M.mode === 'momentary') releaseAll() // and leaving momentary lets go of every hold
      M.mode = mode
      prefs.save()
    },
    cycleMode() {
      const modes: Mode[] = ['immediate', 'prepared', 'momentary']
      mixer.setMode(modes[(modes.indexOf(M.mode) + 1) % modes.length])
    },
  } satisfies Partial<Mixer>)

  return { prepared, queueing, launch, releaseAll }
}

export type Session = ReturnType<typeof createSession>
