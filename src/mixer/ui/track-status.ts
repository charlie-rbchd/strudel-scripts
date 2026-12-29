import type { State } from '../state'
import { morphOf } from '../morph'
import type { Mutes } from '../mutes'

// the digit that addresses a track: 1-9, then T1-T9
export const trackLabel = (i: number) => (i < 9 ? String(i + 1) : i < 18 ? `T${i - 8}` : '·')

// what the overlay shows of a track: what it is, what it is about to be, and whether it differs from the scene
export function trackStatus(M: State, mutes: Mutes, track: string) {
  const target = M.staged ?? morphOf(M)?.to ?? M.live
  const heard = mutes.status(track, M.live)
  const queued = mutes.status(track, target)
  const dirty =
    target.muted.has(track) !== M.saved.muted.has(track) || target.soloed.has(track) !== M.saved.soloed.has(track)
  return { heard, queued, pending: heard !== queued, dirty }
}
