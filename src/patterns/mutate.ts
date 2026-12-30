import type { FeatureContext } from '../feature'

// mutate(amount): repeats the first cycle of a pattern, of which some steps are replaced by those of later cycles. The
// amount is how often each step was replaced: with 1.5, all of them were once, and about half of them twice. So it says
// which loop you hear, whatever was heard before, and it is up to the pattern in it whether that moves.

const number = (value: unknown) => Number(value) || 0
const LOOKS = 16 // per cycle, at what the amount is in the time that is asked for

// Between two whole amounts, each step is replaced at a point of its own. From 0 to 1, and always the same.
export const pointOf = (step: number, round: number) => {
  let h = Math.imul(Math.round(step * 1e4) + 1, 0x9e3779b1) ^ Math.imul(round + 1, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32
}
// the cycle that a step is taken from
export const sourceOf = (step: number, amount: number) => {
  const round = Math.floor(amount)
  return round + (amount - round > pointOf(step, round) ? 1 : 0)
}

export function installMutate(rt: FeatureContext) {
  Pattern.prototype.mutate = function (amount: unknown) {
    const amounts = reify(amount)
    return new Pattern((state) =>
      state.span.spanCycles.flatMap((span) => {
        const { begin, end } = span
        const cycle = Math.floor(begin.valueOf())
        const amountAt = (time: Strudel.Time) =>
          Math.max(0, number(amounts.queryArc(time, time, state.controls)[0]?.value))
        const sources = new Set<number>()
        const look = (time: Strudel.Time) => {
          const round = Math.floor(amountAt(time))
          sources.add(round).add(round + 1)
        }
        for (let time = begin; time.valueOf() < end.valueOf(); time = time.add(1 / LOOKS)) look(time)
        look(end)
        return [...sources].flatMap((source) => {
          const by = cycle - source
          return this.query(state.setSpan(span.withTime((t) => t.sub(by))))
            .map((hap) => hap.withSpan((s) => s.withTime((t) => t.add(by))))
            .filter((hap) => {
              const onset = (hap.whole ?? hap.part).begin
              const from = Math.floor(onset.valueOf())
              return sourceOf(onset.valueOf() - from, amountAt(onset)) === from - by
            })
        })
      }),
    )
  }
  rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, 'mutate'))
}
