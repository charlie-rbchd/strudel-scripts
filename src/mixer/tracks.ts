import type { State } from './state'
import type { Mixer } from './types'
import type { Mutes } from './mutes'
import type { Gating } from './audio'
import type { Fills } from './fills'
import type { Evaluation } from './evaluation'

// Tracks: every $: / name: block becomes a gated track
export function createTracks({
  M,
  mixer,
  mutes,
  audio,
  fills,
  evaluation,
}: {
  M: State
  mixer: Mixer
  mutes: Mutes
  audio: Gating
  fills: Fills
  evaluation: Evaluation
}) {
  const { isMuted, flip } = mutes
  const DUCK_KEYS = ['duckorbit', 'duckattack', 'duckdepth']
  let anon = 0
  evaluation.onStart(() => {
    anon = 0
    M.tracks.length = 0
  })

  Object.defineProperty(mixer, 'tracks', { get: () => M.tracks, enumerable: true, configurable: true })

  // a track's pattern, in order: fills, orbit tag, then mute handling
  const gate = (pat, key) =>
    audio
      .tag(
        pat
          .filterHaps((h) => fills.pass(key, h))
          .withHap((h) => fills.locks(key, h))
          .withValue(fills.strip),
        key,
      )
      .withHap((h) => {
        const v = h.value
        if (!v || typeof v !== 'object') return h
        if (!isMuted(key, M.live)) return h
        const rest = { ...v }
        // a muted ducker keeps playing but stops ducking
        if (v.duckorbit !== undefined) DUCK_KEYS.forEach((d) => delete rest[d])
        // no gates yet: let the event through silently so the orbit gets created
        if (!audio.covered(key)) rest.gain = 0
        return h.withValue(() => rest)
      })

  // '_name' / 'name_' -> muted, 'S$' -> solo ('S' only counts when followed by $,
  // so a track called Snare: isn't mistaken for a solo)
  const parseId = (id) => {
    if (typeof id !== 'string') return { name: id, mark: null }
    if (id.startsWith('_')) return { name: id.slice(1), mark: 'mute' }
    if (id.endsWith('_')) return { name: id.slice(0, -1), mark: 'mute' }
    if (id.startsWith('S$')) return { name: id.slice(1), mark: 'solo' }
    return { name: id, mark: null }
  }

  // the code's marker only takes effect when it changes (or first appears),
  // so alt toggles aren't overwritten on every re-evaluation
  const applyMark = (key, mark) => {
    if ((M.marks[key] ?? null) === mark) return
    M.marks[key] = mark
    for (const s of [M.live, M.saved]) {
      flip(s.muted, key, mark === 'mute')
      flip(s.soloed, key, mark === 'solo')
    }
  }

  const wrap = (orig) =>
    function (this: Pattern, id) {
      const { name, mark } = parseId(id)
      const anonymous = name === undefined || name === '' || name === '$'
      const key = anonymous ? '$' + anon++ : String(name)
      audio.forget(key) // rebuilt as its events are queried
      fills.declare(key)
      if (!M.tracks.includes(key)) M.tracks.push(key)
      applyMark(key, mark)
      return orig.call(gate(this, key), anonymous ? '$' : name) // stripped id, so the repl doesn't silence it
    }

  evaluation.hookP(wrap)
}
