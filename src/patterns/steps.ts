const LOOK_AHEAD = 32 // cycles, at most, for the next step
const SMALL = 1e-6 // cycles

export const startOf = (hap: Strudel.Hap) => hap.whole!.begin.valueOf()

interface Cycle {
  hasSignal: boolean
  steps: { at: number; notes: Strudel.Hap[] }[] // in order. A chord is one step.
}

// Gives the steps of each cycle of a pattern, which it asks for only once
export function cyclesOf(pattern: Pattern, controls?: Strudel.QueryState['controls']) {
  const cycles = new Map<number, Cycle>()
  const read = (cycle: number): Cycle => {
    const haps = pattern.queryArc(cycle, cycle + 1, controls)
    const steps: Cycle['steps'] = []
    const starts = haps.flatMap((hap) => (hap.whole && hap.hasOnset() ? [{ at: startOf(hap), hap }] : []))
    for (const { at, hap } of starts.sort((a, b) => a.at - b.at)) {
      const step = steps.at(-1)
      if (step && at < step.at + SMALL) step.notes.push(hap)
      else steps.push({ at, notes: [hap] })
    }
    return { hasSignal: haps.some((hap) => !hap.whole), steps }
  }
  return (cycle: number) => {
    const known = cycles.get(cycle) ?? read(cycle)
    cycles.set(cycle, known)
    return known
  }
}
export type Cycles = ReturnType<typeof cyclesOf>

// The first step that starts after a time
export function stepAfter(cycles: Cycles, last: number) {
  const from = Math.max(0, Math.floor(last))
  for (let cycle = from; cycle < from + LOOK_AHEAD; cycle++) {
    const step = cycles(cycle).steps.find(({ at }) => at > last + SMALL)
    if (step) return step
  }
}
