import type { Mark, State } from './state'
import type { Mixer } from './types'
import type { MixStore } from './mix-store'
import type { Mutes } from './mutes'
import type { Gating } from './audio'
import type { Fills } from './fills'
import type { Evaluation } from './evaluation'
import type { Quantize } from './quantize'
import type { LiveKnobs } from './live-knobs'
import { isControls } from './controls'

// Tracks: every $: / name: block becomes a gated track
export function createTracks({
  M,
  mixer,
  store,
  mutes,
  audio,
  fills,
  evaluation,
  quantize,
  liveKnobs,
}: {
  M: State
  mixer: Mixer
  store: MixStore
  mutes: Mutes
  audio: Gating
  fills: Fills
  evaluation: Evaluation
  quantize: Quantize
  liveKnobs: LiveKnobs
}) {
  const { isMuted, flip } = mutes
  const DUCK_KEYS = ['duckorbit', 'duckattack', 'duckdepth']
  let anon = 0
  evaluation.onStart(() => {
    anon = 0
    M.tracks.length = 0
  })
  let playing = [...M.tracks] // the tracks of the last evaluation that worked
  evaluation.onSettled(() => (playing = [...M.tracks]))
  evaluation.onFailed(() => M.tracks.splice(0, Infinity, ...playing))

  Object.defineProperty(mixer, 'tracks', { get: () => M.tracks, enumerable: true, configurable: true })

  // a track's pattern, in order: fills, orbit tag, mute handling, then live knobs
  const gate = (pat: Pattern, key: string) => liveKnobs.apply(muting(pat, key))
  const muting = (pat: Pattern, key: string) =>
    audio.tag(fills.apply(pat, key), key).withHap((h) => {
      const v = h.value
      if (!isControls(v)) return h
      if (!isMuted(key, quantize.mixAt())) return h
      const rest = { ...v }
      // a muted ducker keeps playing but stops ducking
      if (v.duckorbit !== undefined) DUCK_KEYS.forEach((d) => delete rest[d])
      // no gates yet: let the event through silently so the orbit gets created
      if (!audio.covered(key)) rest.gain = 0
      return h.withValue(() => rest)
    })

  // '_name' / 'name_' -> muted, 'S$' -> solo ('S' only counts when followed by $,
  // so a track called Snare: isn't mistaken for a solo)
  const parseId = (id: unknown): { name: unknown; mark: Mark } => {
    if (typeof id !== 'string') return { name: id, mark: null }
    if (id.startsWith('_')) return { name: id.slice(1), mark: 'mute' }
    if (id.endsWith('_')) return { name: id.slice(0, -1), mark: 'mute' }
    if (id.startsWith('S$')) return { name: id.slice(1), mark: 'solo' }
    return { name: id, mark: null }
  }

  // the code's marker only takes effect when it changes (or first appears),
  // so alt toggles aren't overwritten on every re-evaluation
  const applyMark = (key: string, mark: Mark) => {
    if ((M.marks[key] ?? null) === mark) return
    M.marks[key] = mark
    store.declare((s) => {
      flip(s.muted, key, mark === 'mute')
      flip(s.soloed, key, mark === 'solo')
    })
  }

  const wrap = (register: Strudel.Register): Strudel.Register =>
    function (id) {
      const { name, mark } = parseId(id)
      const anonymous = name === undefined || name === '' || name === '$'
      const key = anonymous ? '$' + anon++ : String(name)
      audio.forget(key) // rebuilt as its events are queried
      fills.declare(key)
      if (!M.tracks.includes(key)) M.tracks.push(key)
      applyMark(key, mark)
      return register.call(quantize.track(gate(this, key)), anonymous ? '$' : name) // stripped id, so the repl doesn't silence it
    }

  evaluation.hookP(wrap)
}
