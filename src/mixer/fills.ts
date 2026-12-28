import type { FeatureContext } from '../feature'
import type { State } from './state'
import type { FillGrid, Mixer } from './types'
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

// the fills so far, for perFill()
export interface FillCount {
  used: boolean // some pattern asks for it
  steps: number
  bySlot: Map<number, number> // how many fills came before the one of a slot, or before the next one
  next: number // the number of the next fill
  press: number | null // which press of the key made the fill that is on
  at: number // the cycle and the time it was last updated
  t: number
}

// that alt+G goes through
export const GRIDS: FillGrid[] = [
  ['cycle', 1],
  ['step', 4],
  ['step', 8],
  ['step', 16],
]

// Fills: .fill() / .fillAdd() / .fillSet(), .perFill(), grid, one-shots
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
  const count = (globalThis.__mixerFillCount ??= {
    used: false,
    steps: 1,
    bySlot: new Map(),
    next: 0,
    press: null,
    at: 0,
    t: 0,
  })
  const ALL = '' // has slots of its own, like a track: for the count, and for fills that aren't of a track
  const controlsOf = new Map<string, Set<string>>() // track -> the controls that its fills have, as far as it played
  let hasOther = false // the code has fills that aren't of a track
  let counted: number | null = null // for the events being queried
  let pending = false // .fill() was called since the last .p()

  const wantsFill = () => KS.held && performance.now() - KS.at >= TAP_MS
  const fireShot = () => {
    const t = performance.now()
    M.tracks.forEach((k) => fillSeen.has(k) && KS.shots.set(k, t))
    KS.shots.set(ALL, t)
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
  const stepsNow = () => (M.fillQuant === 'step' ? M.fillSteps : 1)
  const slotAt = (cycle: number, steps: number) => Math.floor(cycle * steps + 1e-9)
  const fillOn = (key: string, time: number, scheduling: boolean) => {
    const steps = stepsNow()
    const slot = slotAt(time, steps)
    // Strudel's drawing code also queries, up to a few cycles ahead: it must not decide anything
    if (!scheduling) return fillState.get(key)?.hist.get(slot) ?? wantsFill()
    const now = performance.now()
    let st = fillState.get(key)
    if (!st || now - st.t > 1000) fillState.set(key, (st = { steps, last: null, hist: new Map(), t: now })) // stopped: start over
    if (st.steps !== steps) {
      // another grid: the slot of it that was reached stays as it is
      if (st.last !== null) {
        const on = st.hist.get(st.last)!
        st.last = slotAt(st.last / st.steps, steps)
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
    const on = fillOn(key, (h.whole?.begin ?? h.part.begin).valueOf(), scheduling)
    return m === 'alt' ? on : !on
  }
  // while the fill is on for this slot, the locked values replace the event's own
  const locks = (key: string, h: Strudel.Hap, scheduling: boolean) => {
    const event = h.value
    if (!isControls(event) || !isControls(event._fillSet)) return h
    const locked = { ...event, ...event._fillSet }
    if (!fillOn(key, (h.whole?.begin ?? h.part.begin).valueOf(), scheduling)) return h
    return h.withValue(() => locked)
  }
  // The count goes up when a fill ends, and with each cycle of a held one. It is decided slot by slot, like the fills.
  const countIn = (begin: number, slot: number, steps: number) => {
    const now = performance.now()
    if (begin < count.at - 1) Object.assign(count, { next: 0, press: null }) // stopped: start over
    if (begin < count.at - 1 || now - count.t > 1000 || count.steps !== steps) count.bySlot.clear()
    Object.assign(count, { steps, at: begin, t: now })
    const known = count.bySlot.get(slot)
    if (known !== undefined) return known
    const on = fillOn(ALL, slot / steps, true)
    if (on && (count.press !== KS.at || slot % steps === 0)) count.next++ // not a held one within its cycle
    count.press = on ? KS.at : null
    const n = on ? count.next - 1 : count.next
    count.bySlot.set(slot, n)
    count.bySlot.delete(slot - FILL_HISTORY)
    return n
  }
  // The pattern can have its own speed, so perFill() can't tell its time inside of it: ask for the events that come
  // before and after a change of the count separately.
  const withCount = (pat: Pattern): Pattern =>
    new Pattern((state) => {
      if (!count.used || !state.controls?.cyclist) return pat.query(state)
      const { begin, end } = state.span
      const steps = stepsNow()
      const parts: { from: Strudel.Time; n: number }[] = []
      const first = slotAt(begin.valueOf(), steps)
      for (let slot = first; slot === first || slot < end.valueOf() * steps - 1e-9; slot++) {
        const n = countIn(begin.valueOf(), slot, steps)
        if (parts.at(-1)?.n === n) continue
        parts.push({ n, from: slot === first ? begin : begin.sub(begin).add(slot).div(steps) }) // as an exact fraction
      }
      return parts.flatMap(({ from, n }, i) => {
        const to = parts[i + 1]?.from ?? end
        counted = n
        try {
          return pat.query(state.withSpan((span) => span.withTime((t) => (t === begin ? from : to))))
        } finally {
          counted = null
        }
      })
    })
  // Decides the slots for all tracks as the scheduler gets to them, also when no track needs it: what follows the
  // sound, such as the effects of master(), asks later, and has to get the same answer as the tracks
  const decide = (pat: Pattern): Pattern =>
    new Pattern((state) => {
      if (state.controls?.cyclist) {
        const [begin, end] = [state.span.begin.valueOf(), state.span.end.valueOf()]
        const steps = stepsNow()
        const first = slotAt(begin, steps)
        for (let slot = first; slot === first || slot < end * steps - 1e-9; slot++)
          if (count.used) countIn(begin, slot, steps)
          else fillOn(ALL, slot / steps, true)
      }
      return pat.query(state)
    })
  // asks for each slot by itself, for a pattern without events that start on their own
  const bySlot = (pat: Pattern): Pattern =>
    new Pattern((state) => {
      const { begin, end } = state.span
      const steps = stepsNow()
      const cuts = [begin]
      for (let slot = slotAt(begin.valueOf(), steps) + 1; slot < end.valueOf() * steps - 1e-9; slot++)
        cuts.push(begin.sub(begin).add(slot).div(steps)) // as an exact fraction
      return cuts.flatMap((from, i) =>
        pat.query(state.withSpan((span) => span.withTime((t) => (t === begin ? from : (cuts[i + 1] ?? end))))),
      )
    })
  // outside of a track, such as in all() or while drawing, only its own time can tell
  const countAt = (cycle: number) => counted ?? count.bySlot.get(slotAt(cycle, count.steps)) ?? count.next

  // the events of a track, with its fills applied
  const apply = (pat: Pattern, key: string): Pattern => {
    const controls = new Set<string>()
    controlsOf.set(key, controls)
    return withCount(applyFills(pat, key, controls))
  }
  // `controls` gets what the fills have, also while none is on
  const applyFills = (pat: Pattern, key: string, controls: Set<string>): Pattern =>
    pat
      .withHaps((haps, state) => {
        const scheduling = !!state.controls?.cyclist // only the scheduler's queries carry this
        for (const { value } of haps) {
          if (!isControls(value)) continue
          for (const from of [value._fill === 'alt' && value, value._fillSet])
            if (isControls(from)) Object.keys(from).forEach((name) => controls.add(name))
        }
        return haps.filter((h) => pass(key, h, scheduling)).map((h) => locks(key, h, scheduling))
      })
      .withValue(strip)

  const defineMethod = (
    name: 'fill' | 'fillAdd' | 'fillSet' | 'perFill',
    fn: (this: Pattern, arg?: unknown) => Pattern,
  ) => {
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
  // A cycle of the pattern lasts one fill, or one cycle of a held fill: the nth plays the nth cycle, in time with the bar
  defineMethod('perFill', function () {
    count.used = true
    return new Pattern((state) =>
      state.span.spanCycles.flatMap((span) => {
        const cycle = span.begin.sam()
        const by = cycle.sub(countAt(span.begin.valueOf()))
        const there = span.withTime((t) => t.sub(by))
        return this.query(state.setSpan(there)).map((h) => h.withSpan((s) => s.withTime((t) => t.add(by))))
      }),
    )
  })

  // a pattern that isn't a track, with its fills applied. Its fills aren't of the track that comes next in the code.
  const applyOther = (make: () => Pattern, controls = new Set<string>()): Pattern => {
    const before = pending
    pending = false
    try {
      const pat = make()
      if (pending) {
        hasOther = true
        fillSeen.add(ALL)
      }
      return applyFills(bySlot(pat), ALL, controls)
    } finally {
      pending = before
    }
  }

  const stateOf = (k: string): 'off' | 'waiting' | 'on' | 'ending' => {
    const st = fillState.get(k)
    const on = !!st && st.last !== null && performance.now() - st.t < 1000 && !!st.hist.get(st.last)
    const want = wantsFill() || KS.shots.has(k)
    return want ? (on ? 'on' : 'waiting') : on ? 'ending' : 'off'
  }
  const label = (k: string) => {
    if (!fillSeen.has(k)) return '&nbsp;'
    return {
      on: '<b style="outline:1px solid var(--mx-fg);padding:0 3px;border-radius:2px">FILL</b>',
      waiting: '<span style="color:#e0b030">… fill</span>',
      ending: '<span style="color:#e0b030">FILL …</span>',
      off: '<span style="opacity:.6">fill</span>',
    }[stateOf(k)]
  }
  // the same for the mode line, for fills that aren't of a track. It keeps its width, so that nothing moves.
  const otherLabel = () =>
    ({
      on: '<b style="color:var(--mx-fg);outline:1px solid;outline-offset:2px;border-radius:1px">FILL</b>',
      waiting: '<span style="color:#e0b030">fill</span>',
      ending: '<span style="color:#e0b030">FILL</span>',
      off: 'fill',
    })[fillSeen.has(ALL) ? stateOf(ALL) : 'off']

  evaluation.onStart(() => {
    fillSeen.clear() // rebuilt by the declare() calls of this evaluation
    pending = hasOther = false
  })
  evaluation.onSettled(() => {
    if (!hasOther) fillSeen.delete(ALL)
    if (!M.tracks.length) return // evaluation threw or declared nothing: don't forget everything
    fillState.forEach((_, k) => k !== ALL && !M.tracks.includes(k) && fillState.delete(k))
    controlsOf.forEach((_, k) => !M.tracks.includes(k) && controlsOf.delete(k))
  })

  const followingGrid = ([quant, steps]: FillGrid) => {
    const i = GRIDS.findIndex(([q, n]) => q === quant && (q === 'cycle' || n === steps))
    return GRIDS[(i + 1) % GRIDS.length] // an unlisted grid such as 1/32 starts again at cycle
  }

  Object.assign(mixer, {
    setFillQuant(mode, steps) {
      M.fillQuant = mode === 'step' ? 'step' : 'cycle'
      if (steps && steps > 0) M.fillSteps = steps
      prefs.save()
    },
    cycleFillGrid() {
      const [quant, steps] = followingGrid([M.fillQuant, M.fillSteps])
      mixer.setFillQuant(quant, quant === 'step' ? steps : undefined)
    },
  } satisfies Partial<Mixer>)

  return {
    followingGrid,
    press,
    release,
    cancel,
    label,
    otherLabel,
    apply,
    applyOther,
    decide,
    fillSeen,
    controlsOf: (key: string) => controlsOf.get(key) ?? [],
    isUsed: () => fillSeen.has(ALL) || M.tracks.some((k) => fillSeen.has(k)),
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
