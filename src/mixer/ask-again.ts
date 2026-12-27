import type { State } from './state'
import type { Mix } from './types'
import type { Quantize } from './quantize'
import { isControls, type Controls } from '../shared/controls'
import { posIn, valIn } from '../shared/range'
import { settingOf } from './live-targets'

// The value a control of a note has with a given mix
export type Read = (mix: Mix) => number

// Ask again: what a note would be, had the knobs been set differently when it started.
// The code can calculate with a knob in any way. Rather than following the calculation, this asks the
// pattern for the same note again. Patterns give the same answer each time, random ones included.
export function createAskAgain({ M, quantize }: { M: State; quantize: Quantize }) {
  let playing: Pattern | undefined // notes of earlier code keep the values they have

  // without the scheduler's mark, so that nothing takes this for a note that will be played
  const ask = (pat: Pattern, begin: Strudel.Time, end: Strudel.Time, controls: object, mix: Mix) =>
    quantize.read(mix, () => pat.queryArc(begin, end, { ...controls, cyclist: undefined }))

  // Notes are told apart by what a knob rarely changes, and by their order when that is the same
  const nameOf = ({ value, whole }: Strudel.Hap) => {
    const { orbit, s, bank } = value as Controls
    return [whole?.begin.valueOf(), whole?.end.valueOf(), orbit, s, bank].join()
  }
  const starts = (h: Strudel.Hap) => isControls(h.value) && h.whole?.begin.valueOf() === h.part.begin.valueOf()
  const byName = (haps: Strudel.Hap[]) => {
    const names = new Map<string, Controls[]>()
    haps.filter(starts).forEach((h) => {
      const name = nameOf(h)
      names.set(name, [...(names.get(name) ?? []), h.value as Controls])
    })
    return names
  }

  // the current mix with every knob somewhere else, but not at its ends, where code may do extreme things
  const elsewhere = (): Mix => {
    const params = { ...M.live.params }
    for (const [name, spec] of Object.entries(M.knobs)) {
      const pos = posIn(spec, params[name] ?? spec.def)
      params[name] = valIn(spec, pos < 0.5 ? pos + 0.37 : pos - 0.37)
    }
    return { ...M.live, params }
  }

  const start = (pat: Pattern) => {
    playing = pat
  }

  // For the notes the scheduler just asked for: a function that gives, for a note and one of its
  // controls, how to read the control again. Undefined when no knob has anything to do with it.
  const about = (pat: Pattern, haps: Strudel.Hap[], { span, controls = {} }: Strudel.QueryState) => {
    if (!Object.keys(M.knobs).length || !haps.some(starts)) return () => undefined
    const now = byName(haps)
    const moved = byName(ask(pat, span.begin, span.end, controls, elsewhere()))
    // notes that start together share an answer
    const answers = new Map<number, { params: string; notes: Map<string, Controls[]> }>()
    const notesAt = (begin: Strudel.Time, mix: Mix) => {
      const params = JSON.stringify(mix.params)
      const known = answers.get(begin.valueOf())
      if (known?.params === params) return known.notes
      const notes = byName(ask(pat, begin, begin.add(1e-4), controls, mix))
      answers.set(begin.valueOf(), { params, notes })
      return notes
    }

    return (h: Strudel.Hap, control: string): Read | undefined => {
      if (!starts(h)) return
      const name = nameOf(h)
      const same = now.get(name)!
      const i = same.indexOf(h.value as Controls)
      // with another number of notes, there is no telling which is which
      const pick = (notes: Map<string, Controls[]>) => {
        const found = notes.get(name)
        const value = found?.length === same.length ? settingOf(found[i], control) : undefined
        return typeof value === 'number' ? value : undefined
      }
      let last = settingOf(same[i], control) as number
      const other = pick(moved)
      if (other === undefined || other === last) return
      return (mix) => {
        if (pat === playing) last = pick(notesAt(h.whole!.begin, mix)) ?? last
        return last
      }
    }
  }

  return { start, about }
}
