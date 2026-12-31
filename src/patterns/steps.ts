const LOOK_AHEAD = 32 // cycles, at most, for the next step
const SMALL = 1e-6 // cycles

export const startOf = (hap: Strudel.Hap) => hap.whole!.begin.valueOf()

// The first notes of a pattern that start after a time. A chord is one step.
export function stepAfter(pattern: Pattern, last: number, controls?: Strudel.QueryState['controls']) {
  const from = Math.max(0, Math.floor(last))
  for (let cycle = from; cycle < from + LOOK_AHEAD; cycle++) {
    const notes = pattern
      .queryArc(cycle, cycle + 1, controls)
      .filter((hap) => hap.whole && hap.hasOnset() && startOf(hap) > last + SMALL)
    if (!notes.length) continue
    const first = Math.min(...notes.map(startOf))
    return { at: first, notes: notes.filter((hap) => startOf(hap) < first + SMALL) }
  }
}
