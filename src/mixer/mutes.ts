import type { Hold, State } from './state'
import type { Mix, Mixer, TrackRef } from './types'
import type { Evaluation } from './evaluation'

export type Status = 'on' | 'mute' | 'solo' | 'off'
type MuteState = Pick<Mix, 'muted' | 'soloed'>

// Mutes: mute / solo state, momentary holds, and the mute API
export function createMutes({ M, mixer, evaluation }: { M: State; mixer: Mixer; evaluation: Evaluation }) {
  const resolve = (x: TrackRef): string | undefined => (typeof x === 'number' ? M.tracks[x - 1] : x)
  const flip = (set: Set<string>, k: string, on = !set.has(k)) => {
    if (on) set.add(k)
    else set.delete(k)
  }
  // A solo only counts while its track exists, so deleting a soloed track doesn't silence the rest.
  // M.tracks is rebuilt during an evaluation, so the tracks of the last finished one count too.
  let settled = M.tracks.length ? new Set(M.tracks) : null
  evaluation.onSettled(() => {
    if (M.tracks.length) settled = new Set(M.tracks) // empty: evaluation threw or declared nothing
  })
  const exists = (k: string) => !settled || settled.has(k) || M.tracks.includes(k)

  // holds override the lasting state: 'mute' / 'open' per track, and 'solo' replaces the solo set
  const isMuted = (name: string, s: MuteState): boolean => {
    const h = M.hold[name]
    if (h === 'mute') return true
    if (h === 'open') return false
    let solos = new Set([...s.soloed].filter(exists))
    for (const k in M.hold) {
      if (M.hold[k] === 'solo') {
        solos = new Set(Object.keys(M.hold).filter((x) => M.hold[x] === 'solo'))
        break
      }
    }
    return solos.size > 0 ? !solos.has(name) : s.muted.has(name)
  }
  // what a track is doing under a given mix: 'on' | 'mute' | 'solo' | 'off' (silenced by someone else's solo)
  const status = (k: string, s: MuteState): Status =>
    M.hold[k] === 'mute'
      ? 'mute'
      : M.hold[k] === 'open'
        ? 'on'
        : M.hold[k] === 'solo'
          ? 'solo'
          : isMuted(k, s)
            ? s.muted.has(k)
              ? 'mute'
              : 'off'
            : s.soloed.has(k)
              ? 'solo'
              : 'on'

  // momentary holds: a track is forced muted / open / soloed while its key is down
  const holds = new Map<string, string[]>() // key code -> track keys it holds
  let chordForce: Hold | null = null // direction of the current chord, set by its first press
  const listeners: (() => void)[] = []
  const notify = () => listeners.forEach((fn) => fn())

  const hold = (code: string, keys: string[], force?: Hold) => {
    const s = M.live
    const mine: string[] = []
    keys.forEach((k) => {
      if (M.hold[k]) return // already held by another key
      const dir = force ?? chordForce ?? (isMuted(k, s) ? 'open' : 'mute')
      if (!force && chordForce === null) chordForce = dir
      M.hold[k] = dir
      mine.push(k)
    })
    if (mine.length) holds.set(code, mine)
    notify() // apply now, don't wait for any timer
  }
  const release = (code: string) => {
    holds.get(code)?.forEach((k) => delete M.hold[k])
    holds.delete(code)
    if (!holds.size) chordForce = null // chord is over, the next press picks a new direction
    notify()
  }
  const releaseAll = () => [...holds.keys()].forEach(release)

  const edit = (kind: 'muted' | 'soloed', x: TrackRef, on?: boolean) => {
    const k = resolve(x)
    if (k) flip(M.live[kind], k, on)
  }
  Object.assign(mixer, {
    mute: (x) => edit('muted', x, true),
    unmute: (x) => edit('muted', x, false),
    toggleMute: (x) => edit('muted', x),
    muteAll() {
      M.live.soloed.clear()
      M.tracks.forEach((k) => M.live.muted.add(k))
    },
    unmuteAll: () => M.live.muted.clear(),
    solo: (x) => edit('soloed', x, true),
    unsolo: (x) => edit('soloed', x, false),
    toggleSolo: (x) => edit('soloed', x),
    unsoloAll: () => M.live.soloed.clear(),
  } satisfies Partial<Mixer>)

  return {
    resolve,
    flip,
    isMuted,
    status,
    hold,
    release,
    releaseAll,
    onChange: (fn: () => void) => listeners.push(fn), // called whenever a hold starts or ends
  }
}

export type Mutes = ReturnType<typeof createMutes>
