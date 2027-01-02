import type { FeatureContext } from '../feature'
import { filterCurve } from '../mixer/live-envelopes'
import { type Controls, isControls } from '../shared/controls'
import * as strudel from '../shared/strudel'
import { nameOf } from './notation'
import type { NoteRecorder } from './note-recorder'

// jam(): the notes that you play yourself, on whatever there is to play them with. What that is only calls press() and
// release(), so the letters of the keyboard and a MIDI controller are the same to it.
//
// Strudel wants to know how long a note is when it starts. So each one starts as a long one, and ends early: its envelopes
// go back from where they are, and its sound stops after that.

const LONGEST = 30 // seconds
const RELEASE = 0.01 // seconds, as Strudel's synths have without one
const SMALL = 1e-6 // cycles, to keep fractions short
const STOPPED = 0.01 // the cycle of a note while the music is stopped. On 0, all other tracks have a note too.
const UNIT = 0.3 // bmod divides its depth by this
const FILTERS = [
  ['cutoff', 'lp'],
  ['hcutoff', 'hp'],
  ['bandf', 'bp'],
]

export interface Player {
  press(key: string, note: number, velocity?: number): void // `key` is what is held, and velocity goes from 0 to 1
  release(key: string): void
}

interface Note {
  id: number
  at: number // the cycle it starts on
  start: number // the audio time of that
  cycles: number
  value: Record<string, unknown>
  isReleased: boolean
  endings: ((at: number) => void)[] // what to do when it is let go, for each note of a chord
}

export function installPlayer(rt: FeatureContext, recorder: NoteRecorder): Player {
  let count = 0
  let notes: Note[] = [] // the latest of each key
  let asking: Note | null = null
  const held = new Map<string, Note>()

  const end = (note: Note, ending: (at: number) => void) => {
    const now = strudel.audioController()?.audioContext.currentTime ?? 0
    ending(Math.max(now, note.start + 0.005))
  }
  const whenReleased = (note: Note, ending: (at: number) => void) => {
    note.endings.push(ending)
    if (note.isReleased) end(note, ending) // it was let go before the sound was ready
  }

  const stop =
    ({ node, stop }: Strudel.SoundHandle, release: number) =>
    (at: number) => {
      if (node instanceof GainNode) {
        if (node.gain.cancelAndHoldAtTime) node.gain.cancelAndHoldAtTime(at)
        else node.gain.cancelScheduledValues(at).setValueAtTime(node.gain.value, at)
        node.gain.setTargetAtTime(0, at, release / 5) // a ramp would start from the last change, not from now
      }
      stop(at + release + 0.01)
    }
  const unwatch: (() => void)[] = []
  const watch = (v: Controls) => {
    const name = [v.bank, v.s ?? 'triangle'].filter(Boolean).join('_')
    // each time, as the code can load its samples again under the same name
    const undo = strudel.watchSound(name, 'jam', (value, handle) => {
      const note = isControls(value) && notes.find(({ id }) => id === value.jamid)
      if (note) whenReleased(note, stop(handle, Math.max(RELEASE, Number(value.release) || 0)))
    })
    if (undo) unwatch.push(undo)
  }

  // The release of a filter envelope: what is added to its frequency, from when the note is let go
  const releaseFilters = (note: Note, v: Controls, n: number): Controls => {
    const ctrl = strudel.audioController()
    const added: Record<string, object> = {}
    for (const [cutoff, prefix] of FILTERS) {
      const stages = ['env', 'attack', 'decay', 'sustain', 'release'].map((stage) => v[prefix + stage])
      if (!ctrl?.buses || v[cutoff] == null || stages.every((stage) => stage == null)) continue
      const bus = `jam:${prefix}:${note.id}:${n}`
      const node = new ConstantSourceNode(ctrl.audioContext, { offset: 0 })
      node.start()
      ctrl.buses[bus] = node
      const drop = () => {
        node.disconnect()
        if (ctrl.buses?.[bus] === node) Reflect.deleteProperty(ctrl.buses, bus)
      }
      node.onended = drop
      node.stop(note.start + LONGEST + 1)
      added['jam_' + prefix] = { control: cutoff, bus, dc: 0, depthabs: UNIT }
      whenReleased(note, (at) => {
        const held = at - note.start
        const release = Math.max(0.01, Number(v[prefix + 'release'] ?? 0.1))
        const before = filterCurve(v, cutoff, prefix, LONGEST)
        const now = filterCurve(v, cutoff, prefix, held)
        const points = Array.from({ length: 33 }, (_, i) => held + (release * i) / 32)
        node.offset.setValueCurveAtTime(
          points.map((t) => now.at(t) - before.at(t)),
          at,
          release,
        )
        node.stop(at + Math.max(release, Number(v.release) || 0) + 0.1)
      })
    }
    const names = Object.keys(added)
    if (!names.length) return v
    const own = v.bmod as (Record<string, unknown> & { __ids?: Iterable<string> }) | undefined
    return { ...v, bmod: { ...own, ...added, __ids: new Set([...(own?.__ids ?? []), ...names]) } }
  }

  const press = (key: string, midi: number, velocity = 1) => {
    release(key)
    const s = strudel.stoppedOrNot()
    const pattern = strudel.playing()
    if (!s || !pattern) return
    const cycle = s.started ? strudel.soonest(s) : STOPPED
    const at = Math.ceil(cycle / SMALL + 0.5) * SMALL // clearly after it, also as a fraction
    const note: Note = {
      id: ++count,
      at,
      start: s.started ? strudel.heardAt(s, at) : s.getTime() + strudel.SOON,
      cycles: LONGEST * s.cps,
      value: { note: nameOf(midi), ...(velocity === 1 ? {} : { velocity }), jamid: count },
      isReleased: false,
      endings: [],
    }
    notes = [...notes.slice(-32), note]
    held.set(key, note)
    asking = note
    try {
      const haps = pattern
        .queryArc(cycle, cycle + 1e-4, { _cps: s.cps, ...(s.started ? { cyclist: 'cyclist' } : {}) })
        .filter((hap) => hap.hasOnset() && isControls(hap.value) && hap.value.jamid === note.id)
        .filter((hap) => Math.abs(hap.whole!.begin.valueOf() - at) < 1e-4) // ply and arp also have some for later
      note.start = Math.max(note.start, s.getTime() + strudel.SOON) // finding them took some of that time
      haps.forEach((hap, n) => {
        watch(hap.value as Controls)
        const whole = hap.withValue((v) => releaseFilters(note, v as Controls, n))
        globalThis.getScheduleFunc?.()?.(whole, note.start, s.cps)
      })
    } finally {
      asking = null
    }
  }
  const release = (key: string) => {
    const note = held.get(key)
    if (!note) return
    held.delete(key)
    note.isReleased = true
    note.endings.forEach((ending) => end(note, ending))
  }

  // one event, on a cycle that is `begin / per` and lasts for `length / per`
  const event = (value: object, begin: number, length: number, per: number) =>
    reify(value)
      .queryArc(0, 1)
      .map((hap) => {
        const moved = hap.withSpan((whole) =>
          whole.withTime((time) => (time === whole.begin ? time.add(begin) : time.add(begin + length - 1)).div(per)),
        )
        return Object.assign(moved, { part: moved.whole })
      })
  // Only press() gets a note to play it, and whoever asks for one again, as the knobs of the mixer do. The scheduler doesn't.
  // What looks ahead gets any note, to have the effects ready for when you play.
  const pattern = () =>
    new Pattern((state) => {
      const { span, controls } = state
      if (controls?.ahead) return reify({ note: 'c4' }).query(state)
      const [begin, end] = [span.begin.valueOf(), span.end.valueOf()]
      const isInside = ({ at }: Note) => at >= begin && at < end
      const mine = asking ? [asking] : controls?._cps !== undefined && !controls.cyclist ? notes : []
      return [
        ...mine.filter(isInside).flatMap(({ at, cycles, value }) => event(value, at, cycles, 1)),
        ...(asking ? [] : recorder.repeated(begin, end)).flatMap(({ step, length, grid, note, velocity }) =>
          event({ note, ...(velocity === 1 ? {} : { velocity }) }, step, length, grid),
        ),
      ]
    })
  globalThis.jam = () => {
    recorder.forget() // the code is evaluated again, so what was written is in it
    return pattern()
  }
  rt.onCleanup(() => {
    ;[...held.keys()].forEach(release)
    unwatch.forEach((undo) => undo())
    Reflect.deleteProperty(globalThis, 'jam')
  })
  return { press, release }
}

declare global {
  var jam: () => Pattern
}
