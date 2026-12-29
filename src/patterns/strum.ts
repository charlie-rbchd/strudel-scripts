import type { FeatureContext } from '../feature'

// strum(seconds): the notes of a chord start one after the other, in the order in which they are written, and the last
// one that many seconds after the first. A negative number starts with the last one. It works with any sound.

const number = (value: unknown) => Number(value) || 0

export function installStrum(rt: FeatureContext) {
  Pattern.prototype.strum = function (seconds: unknown) {
    const strokes = reify(seconds)
    return new Pattern((state) => {
      const { begin, end } = state.span
      const cps = number(state.controls?._cps) || 1
      // Strudel's fractions can take a tenth of a second to be made from a number such as 0.24000000000000002
      const time = (cycles: number) =>
        begin
          .sub(begin)
          .add(Math.round(cycles * 1e6))
          .div(1e6)
      const later = (value: unknown) => Math.min(1, Math.abs(number(value)) * cps) // cycles, for the last note
      // notes that started before this can have been moved into it
      const recent = strokes.queryArc(begin.sub(1), end, state.controls).map((stroke) => later(stroke.value))
      const early = begin.sub(time(Math.max(0, ...recent)))
      const haps = this.query(state.withSpan((span) => span.withTime((t) => (t === begin ? early : t))))

      const chords = new Map<string, Strudel.Hap[]>()
      for (const hap of haps) {
        const key = [hap.whole?.begin, hap.whole?.end, hap.part.begin, hap.part.end].map((t) => t?.valueOf()).join()
        chords.set(key, [...(chords.get(key) ?? []), hap])
      }
      const within = (t: Strudel.Time) =>
        t.valueOf() < begin.valueOf() ? begin : t.valueOf() > end.valueOf() ? end : t
      return [...chords.values()].flatMap((chord) => {
        const at = chord[0].whole?.begin
        const stroke = at && strokes.queryArc(at, at, state.controls)[0]?.value
        return chord.flatMap((hap, i) => {
          const place = chord.length > 1 ? i / (chord.length - 1) : 0
          const by = time(later(stroke) * (number(stroke) < 0 ? 1 - place : place))
          const moved = hap.withSpan((span) => span.withTime((t) => t.add(by)))
          moved.part = moved.part.withTime(within)
          return moved.part.begin.valueOf() < moved.part.end.valueOf() ? [moved] : []
        })
      })
    })
  }
  rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, 'strum'))
}
