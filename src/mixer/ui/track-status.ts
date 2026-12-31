import type { State } from '../state'
import { carry } from '../mix-store'
import { faderGoal } from '../fader'
import { morphOf } from '../morph'
import type { Mutes } from '../mutes'

// the digit that addresses a track: 1-9, then X1-X9
export const trackLabel = (i: number) => (i < 9 ? String(i + 1) : i < 18 ? `X${i - 8}` : '·')

// what you hear, with the mutes and solos of the end that the fader is on its way to
function afterFader(M: State) {
  const goal = faderGoal(M)
  if (!goal) return null
  const mix = { muted: new Set(M.live.muted), soloed: new Set(M.live.soloed) }
  carry(goal.from, goal.mix, mix)
  return mix
}

// what the dock shows of a track: what it is, what it is about to be, and whether it differs from the scene
export function trackStatus(M: State, mutes: Mutes, track: string) {
  const target = M.staged ?? morphOf(M)?.to ?? afterFader(M) ?? M.live
  const heard = mutes.status(track, M.live)
  const queued = mutes.status(track, target)
  const dirty =
    target.muted.has(track) !== M.saved.muted.has(track) || target.soloed.has(track) !== M.saved.soloed.has(track)
  return { heard, queued, pending: heard !== queued, dirty }
}
