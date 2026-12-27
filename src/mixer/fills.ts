import type { FeatureContext } from '../feature'
import type { State } from './state'
import type { FillQuant, Mixer } from './types'
import type { Prefs } from './prefs'
import type { Evaluation } from './evaluation'
import { type Controls, isControls } from '../shared/controls'

// the fill key, and the one-shots waiting to be played
export interface FillKeys {
  held: boolean
  at: number // when it went down
  shots: Map<string, number> // by track: when it was fired
}

// the slots of a track that are decided
export interface FillSlots {
  steps: number // in a cycle
  last: number | null
  hist: Map<number, boolean>
  t: number // when it was last queried
}

// Fills: .fill() / .fillAdd() / .fillSet(), grid, one-shots
export function createFills({
  rt,
  M,
  mixer,
  prefs,
  evaluation,
}: {
  rt: FeatureContext
  M: State
  mixer: Mixer
  prefs: Prefs
  evaluation: Evaluation
}) {
  // shared with patterns evaluated earlier, so their fill filters keep seeing the live key state
  const KS = (globalThis.__mixerFillKeys ??= { held: false, at: 0, shots: new Map() })
  KS.held = false // a re-install cancels a fill that was being held
  const TAP_MS = 200 // shorter than this = a tap (one-shot), longer = a hold
  const SHOT_TTL_MS = 8000 // an unused one-shot expires, e.g. when playback is stopped
  const FILL_HISTORY = 64

  const fillSeen = (globalThis.__mixerFillSeen ??= new Set()) // tracks that declare a fill
  const fillState = (globalThis.__mixerFillState ??= new Map()) // track -> slot decisions
  let pending = false // .fill() was called since the last .p()

  const wantsFill = () => KS.held && performance.now() - KS.at >= TAP_MS
  const fireShot = () => {
    const t = performance.now()
    M.tracks.forEach((k) => fillSeen.has(k) && KS.shots.set(k, t))
  }
  // the keyboard reports the fill key: a tap fires a one-shot, a hold fills until release
  const press = () => {
    KS.held = true
    KS.at = performance.now()
  }
  const release = () => {
    if (KS.held && performance.now() - KS.at < TAP_MS) fireShot()
    KS.held = false
  }
  const cancel = () => {
    KS.held = false
  }

  // The fill state is decided once per slot, the first time the scheduler queries it,
  // so a fill always starts and ends on a slot boundary.
  const fillOn = (key: string, time: Strudel.Time, scheduling: boolean) => {
    const steps = M.fillQuant === 'step' ? M.fillSteps : 1
    const slot = Math.floor(time.valueOf() * steps + 1e-9)
    // Strudel's drawing code also queries, up to a few cycles ahead: it must not decide anything
    if (!scheduling) return fillState.get(key)?.hist.get(slot) ?? wantsFill()
    const now = performance.now()
    let st = fillState.get(key)
    if (!st || now - st.t > 1000) fillState.set(key, (st = { steps, last: null, hist: new Map(), t: now })) // stopped: start over
    if (st.steps !== steps) {
      // another grid: the slot of it that was reached stays as it is
      if (st.last !== null) {
        const on = st.hist.get(st.last)!
        st.last = Math.floor((st.last / st.steps) * steps + 1e-9)
        st.hist = new Map([[st.last, on]])
      }
      st.steps = steps
    }
    st.t = now
    const known = st.hist.get(slot)
    if (known !== undefined) return known
    let want = wantsFill()
    if (st.last !== null && slot < st.last) return want // older than the history we keep
    const shot = KS.shots.get(key) // a one-shot starts at the first slot not yet decided
    if (shot !== undefined) {
      if (now - shot < SHOT_TTL_MS) want = true
      KS.shots.delete(key)
    }
    if (st.last !== null) {
      // slots skipped since the last query keep the old state, so an out-of-order hap can't jump the gun
      const prev = st.hist.get(st.last)!
      for (let s = st.last + 1; s < slot && s < st.last + FILL_HISTORY; s++) st.hist.set(s, prev)
    }
    st.hist.set(slot, want)
    st.last = slot
    st.hist.forEach((_, s) => {
      if (s < slot - FILL_HISTORY) st.hist.delete(s)
    })
    return want
  }

  // events carry a hidden marker so the track's gate can keep or drop them
  const isPattern = (x: unknown): x is Pattern => typeof (x as Pattern | undefined)?.queryArc === 'function'
  const asPattern = (x: unknown): Pattern => (isPattern(x) ? x : reify(x))
  const mark = (pat: unknown, m: Controls['_fill']) =>
    asPattern(pat).withValue((v) => (isControls(v) ? { ...v, _fill: m } : v))
  // a fill is a pattern, or a function that makes one from the track, as for Strudel's own every()
  const from = (pat: Pattern, x: unknown): unknown => (typeof x === 'function' ? x(pat) : x)
  const strip = (v: unknown) => {
    if (isControls(v) && ('_fill' in v || '_fillSet' in v)) {
      const { _fill, _fillSet, ...rest } = v
      return rest
    }
    return v
  }
  const pass = (key: string, h: Strudel.Hap, scheduling: boolean) => {
    const m = isControls(h.value) ? h.value._fill : undefined
    if (!m) return true
    fillSeen.add(key)
    const on = fillOn(key, h.whole?.begin ?? h.part.begin, scheduling)
    return m === 'alt' ? on : !on
  }
  // while the fill is on for this slot, the locked values replace the event's own
  const locks = (key: string, h: Strudel.Hap, scheduling: boolean) => {
    const event = h.value
    if (!isControls(event) || !isControls(event._fillSet)) return h
    const locked = { ...event, ...event._fillSet }
    if (!fillOn(key, h.whole?.begin ?? h.part.begin, scheduling)) return h
    return h.withValue(() => locked)
  }
  // the events of a track, with its fills applied
  const apply = (pat: Pattern, key: string): Pattern =>
    pat
      .withHaps((haps, state) => {
        const scheduling = !!state.controls?.cyclist // only the scheduler's queries carry this
        return haps.filter((h) => pass(key, h, scheduling)).map((h) => locks(key, h, scheduling))
      })
      .withValue(strip)

  const defineMethod = (name: 'fill' | 'fillAdd' | 'fillSet', fn: (this: Pattern, arg: unknown) => Pattern) => {
    const prev = Object.getOwnPropertyDescriptor(Pattern.prototype, name)
    Pattern.prototype[name] = fn
    rt.onCleanup(() =>
      prev ? Object.defineProperty(Pattern.prototype, name, prev) : Reflect.deleteProperty(Pattern.prototype, name),
    )
  }
  defineMethod('fill', function (alt) {
    pending = true
    return stack(mark(this, 'main'), mark(from(this, alt), 'alt'))
  })
  defineMethod('fillAdd', function (extra) {
    pending = true
    return stack(this, mark(from(this, extra), 'alt'))
  })
  defineMethod('fillSet', function (locks) {
    pending = true // the track declares a fill, so the badge and one-shots work
    return this.set(asPattern(locks).withValue((v) => ({ _fillSet: v })))
  })

  const label = (k: string) => {
    if (!fillSeen.has(k)) return '&nbsp;'
    const st = fillState.get(k)
    const on = !!st && st.last !== null && performance.now() - st.t < 1000 && !!st.hist.get(st.last)
    const want = wantsFill() || KS.shots.has(k)
    if (want && on) return '<b style="outline:1px solid var(--mx-fg);padding:0 3px;border-radius:2px">FILL</b>'
    if (want) return '<span style="color:#e0b030">… fill</span>'
    if (on) return '<span style="color:#e0b030">FILL …</span>'
    return '<span style="opacity:.6">fill</span>'
  }

  evaluation.onStart(() => {
    fillSeen.clear() // rebuilt by the declare() calls of this evaluation
    pending = false
  })
  evaluation.onSettled(() => {
    if (!M.tracks.length) return // evaluation threw or declared nothing: don't forget everything
    fillState.forEach((_, k) => !M.tracks.includes(k) && fillState.delete(k))
  })

  Object.assign(mixer, {
    setFillQuant(mode, steps) {
      M.fillQuant = mode === 'step' ? 'step' : 'cycle'
      if (steps && steps > 0) M.fillSteps = steps
      prefs.save()
    },
    cycleFillGrid() {
      const grids: [FillQuant, number][] = [
        ['cycle', 1],
        ['step', 4],
        ['step', 8],
        ['step', 16],
      ]
      const i = grids.findIndex(([q, n]) => q === M.fillQuant && (q === 'cycle' || n === M.fillSteps))
      const [q, n] = grids[(i + 1) % grids.length] // an unlisted grid such as 1/32 starts again at cycle
      M.fillQuant = q
      if (q === 'step') M.fillSteps = n
      prefs.save()
    },
  } satisfies Partial<Mixer>)

  return {
    press,
    release,
    cancel,
    label,
    apply,
    fillSeen,
    // called by the track hook as each track registers
    declare(key: string) {
      fillSeen.delete(key)
      if (pending) {
        fillSeen.add(key) // the badge shows from evaluation on, no query needed
        pending = false
      }
    },
  }
}

export type Fills = ReturnType<typeof createFills>
