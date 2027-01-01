import type { State } from './state'
import type { Mix } from './types'
import { heardNow, scheduler } from '../shared/strudel'

// The fader between two scenes: a morph that is moved by hand. While the clock moves one, it shows how far that is, and
// moving it takes over from the clock (see mix-store.ts, which changes it).

export const FADER = ' fader' // what M.selected is when the keys move it. No knob is called that.

// a chain shows its own
export const hasFader = (M: State) => !!M.fader || (!!M.morph && !M.chain)
export const isFaderSelected = (M: State) => M.selected === FADER && hasFader(M)
export function selectFader(M: State) {
  if (M.selected === FADER) return
  M.lastKnob = M.selected
  M.selected = FADER
}
// back to the knob, such as for a morph by the clock
export function deselectFader(M: State) {
  if (M.selected === FADER) M.selected = M.lastKnob
}

// the scenes on both ends, and where it is between them
export function faderView(M: State) {
  const { fader, morph } = M
  if (fader) return { left: fader.active.scene, right: fader.scene, pos: fader.pos }
  if (!morph || !hasFader(M)) return null
  const s = scheduler()
  const pos = s ? Math.min(1, Math.max(0, (heardNow(s) - morph.begin) / (morph.end - morph.begin))) : 0
  return { left: M.prev?.active.scene ?? M.scene, right: morph.scene, pos }
}

// between two scenes: the end where it wasn't last, as its mutes and solos are still to come
export function faderGoal(M: State): { scene: number; mix: Mix; from: Mix } | null {
  const { fader } = M
  if (!fader || fader.pos === 0 || fader.pos === 1) return null
  return fader.at === 0
    ? { scene: fader.scene, mix: fader.to, from: fader.from }
    : { scene: fader.active.scene, mix: fader.from, from: fader.to }
}
