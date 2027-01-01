import type { Mark, State } from './state'
import type { Mixer } from './types'
import type { MixStore } from './mix-store'
import type { Mutes } from './mutes'
import type { Gating } from './audio'
import type { Fills } from './fills'
import type { PerScene } from './per-scene'
import type { Evaluation } from './evaluation'
import type { Quantize } from './quantize'
import { isControls } from '../shared/controls'

// Tracks: every $: / name: block becomes a gated track
export function createTracks({
  M,
  mixer,
  store,
  mutes,
  audio,
  fills,
  perScene,
  evaluation,
  quantize,
}: {
  M: State
  mixer: Mixer
  store: MixStore
  mutes: Mutes
  audio: Gating
  fills: Fills
  perScene: PerScene
  evaluation: Evaluation
  quantize: Quantize
}) {
  const { isMuted, flip } = mutes
  const DUCK_KEYS = ['duckorbit', 'duckattack', 'duckdepth']
  let anon = 0
  let marks: [key: string, mark: Mark][] = [] // in the code that is being evaluated
  evaluation.onStart(() => {
    anon = 0
    marks = []
    M.tracks.length = 0
  })
  let playing = [...M.tracks] // the tracks of the last evaluation that worked
  evaluation.onSettled(() => (playing = [...M.tracks]))
  evaluation.onFailed(() => M.tracks.splice(0, Infinity, ...playing))

  Object.defineProperty(mixer, 'tracks', { get: () => M.tracks, enumerable: true, configurable: true })

  // The last step for the events of all tracks, after all() is applied, so on the orbits they really use.
  // A muted track keeps playing: the gates of its orbits silence it.
  const mute = (pat: Pattern): Pattern =>
    pat.withHaps((haps, { controls }) => {
      // first all of them, to know which tracks share an orbit. Drawing code must not decide anything.
      if (controls?.cyclist)
        haps.forEach(({ value: v }) => {
          const key = isControls(v) && audio.trackOf(v)
          if (key) audio.uses(key, v.orbit!)
        })
      return haps.map((h) => {
        const v = h.value
        const key = isControls(v) && audio.trackOf(v)
        if (!key) return h
        const mix = quantize.mixAt(h.whole?.begin ?? h.part.begin, controls)
        if (!isMuted(key, mix)) return h
        const rest = { ...v }
        // a muted ducker keeps playing but stops ducking
        if (v.duckorbit !== undefined) DUCK_KEYS.forEach((d) => delete rest[d])
        // no gates yet: let the event through silently so the orbit gets created
        // and when another track keeps the gate open, silence is up to the note
        if (!audio.covered(key) || audio.tracksOn(v.orbit!).some((k) => !isMuted(k, mix))) rest.gain = 0
        return h.withValue(() => rest)
      })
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

  // once it is known which pattern they are for (see scenes.ts)
  evaluation.onReady(() => marks.splice(0).forEach(([key, mark]) => applyMark(key, mark)))

  const wrap = (register: Strudel.Register): Strudel.Register =>
    function (id) {
      const { name, mark } = parseId(id)
      const anonymous = name === undefined || name === '' || name === '$'
      const key = anonymous ? '$' + anon++ : String(name)
      audio.forget(key) // rebuilt as its events are queried
      fills.declare(key)
      if (!M.tracks.includes(key)) M.tracks.push(key)
      marks.push([key, mark])
      return register.call(
        quantize.track(audio.tag(fills.apply(perScene.apply(this), key), key)),
        anonymous ? '$' : name,
      ) // stripped id, so the repl doesn't silence it
    }

  evaluation.hookP(wrap)

  return { mute }
}
