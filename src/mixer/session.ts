import type { Staged, State } from './state'
import type { Mixer, Mode } from './types'
import type { Mixes } from './mixes'
import type { Mutes } from './mutes'
import type { Prefs } from './prefs'
import type { Quantize } from './quantize'

// Session: modes, staged changes, save / revert / restore
export function createSession({
  M,
  mixer,
  mixes,
  mutes,
  prefs,
  quantize,
}: {
  M: State
  mixer: Mixer
  mixes: Mixes
  mutes: Mutes
  prefs: Prefs
  quantize: Quantize
}) {
  const { clone, fromSnap } = mixes
  const prepared = () => M.mode === 'prepared'
  // whether changes wait: for alt to be released, or for a boundary
  const queueing = () => prepared() || (M.mode === 'immediate' && quantize.active())
  const stage = () => {
    M.staged ??= {
      muted: new Set(M.live.muted),
      soloed: new Set(M.live.soloed),
      params: null, // set when a revert, restore or scene recall is queued
      save: false, // set when a save is queued
      restore: false, // set when a restore is queued
      scene: null, // set when a scene recall is queued
      at: null, // set when alt is released, or right away in immediate mode
    }
    if (prepared()) M.staged.at = null // more changes: they all wait for alt again
    return M.staged
  }

  const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((k) => b.has(k))
  const changesNothing = (s: Staged) =>
    !s.params && !s.save && !s.restore && !s.scene && same(s.muted, M.live.muted) && same(s.soloed, M.live.soloed)
  // the queue is complete: apply it, or let it wait for its boundary
  const launch = () => {
    const s = M.staged
    if (!s) return
    if (changesNothing(s)) M.staged = null
    else if (!quantize.active()) mixer.commit()
    else s.at ??= quantize.next()
  }

  Object.assign(mixer, {
    // applies whatever is queued, now
    commit() {
      const s = M.staged
      if (!s) return
      M.staged = null
      const before = clone(M.live)
      M.live.muted = s.muted
      M.live.soloed = s.soloed
      if (s.params) M.live.params = s.params
      if (s.params || s.restore) M.prev = before // a revert, restore or recall can be undone
      if (s.scene) {
        // the scene itself is the baseline, not the live state with extra toggles on top
        M.scene = s.scene
        M.saved = M.scenes[s.scene] ? fromSnap(M.scenes[s.scene]) : clone(M.live)
      }
      if (s.save) mixer.save() // saves into the (possibly just recalled) active scene
    },
    revert() {
      M.staged = null
      M.prev = clone(M.live)
      M.live = clone(M.saved)
    },
    restore() {
      if (!M.prev) return
      M.staged = null
      const before = clone(M.live)
      M.live = clone(M.prev)
      M.prev = before
    },
    // prepared-mode variants: queue the change until alt is released
    prepareSave() {
      stage().save = true
    },
    prepareRevert() {
      const s = stage()
      s.muted = new Set(M.saved.muted)
      s.soloed = new Set(M.saved.soloed)
      s.params = { ...M.saved.params }
      s.save = false // reverting cancels a queued save
      s.restore = false
      s.scene = null
    },
    prepareRestore() {
      if (!M.prev) return
      const s = stage()
      s.muted = new Set(M.prev.muted)
      s.soloed = new Set(M.prev.soloed)
      s.params = { ...M.prev.params }
      s.restore = true
      s.save = false
      s.scene = null
    },
    setMode(mode: Mode) {
      if (mode === M.mode) return
      if (M.mode === 'prepared') launch() // leaving prepared applies anything queued
      if (M.mode === 'momentary') mutes.releaseAll() // and leaving momentary lets go of every hold
      M.mode = mode
      prefs.save()
    },
    cycleMode() {
      const modes: Mode[] = ['immediate', 'prepared', 'momentary']
      mixer.setMode(modes[(modes.indexOf(M.mode) + 1) % modes.length])
    },
  } satisfies Partial<Mixer>)

  return { prepared, queueing, stage, launch }
}

export type Session = ReturnType<typeof createSession>
