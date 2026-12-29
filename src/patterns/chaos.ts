import type { FeatureContext } from '../feature'

// lorenz and rossler: signals that go around about once per cycle, but never the same way twice. Each has three that
// belong together. The path is worked out the first time that it is needed, and starts over after some 500 cycles, where
// it comes closest to its beginning.

type Point = [x: number, y: number, z: number]
interface Attractor {
  flow(p: Point): Point // how fast it moves in each direction
  start: Point
  period: number // the time it takes to go around, on average
}

export const LORENZ: Attractor = {
  flow: ([x, y, z]) => [10 * (y - x), x * (28 - z) - y, x * y - (8 / 3) * z],
  start: [1, 1, 20],
  period: 0.75,
}
export const ROSSLER: Attractor = {
  flow: ([x, y, z]) => [-y - z, x + 0.2 * y, 0.2 + z * (x - 5.7)],
  start: [1, 1, 0],
  period: 5.86,
}

const STEPS = 64 // per cycle
const SETTLE = 20 // cycles, until it is on its path
const [SHORTEST, LONGEST] = [500, 600] // cycles before it starts over

// each of the three from 0 to 1
export function pathOf({ flow, start, period }: Attractor): Point[] {
  const d = period / STEPS
  const along = (p: Point, v: Point, by: number) => p.map((x, i) => x + v[i] * by) as Point
  const next = (p: Point) => {
    const a = flow(p)
    const b = flow(along(p, a, d / 2))
    const c = flow(along(p, b, d / 2))
    const e = flow(along(p, c, d))
    return p.map((x, i) => x + ((a[i] + 2 * b[i] + 2 * c[i] + e[i]) * d) / 6) as Point
  }
  let p = start
  for (let i = 0; i < SETTLE * STEPS; i++) p = next(p)
  const path = [p]
  while (path.length <= LONGEST * STEPS) path.push((p = next(p)))

  const ranges = [0, 1, 2].map((i) => {
    const values = path.map((p) => p[i])
    const min = values.reduce((a, b) => Math.min(a, b))
    return { min, size: values.reduce((a, b) => Math.max(a, b)) - min }
  })
  const scaled = path.map((p) => p.map((x, i) => (x - ranges[i].min) / ranges[i].size) as Point)
  const far = (p: Point) => Math.hypot(...p.map((x, i) => x - scaled[0][i]))
  let last = SHORTEST * STEPS
  for (let i = last; i < scaled.length; i++) if (far(scaled[i]) < far(scaled[last])) last = i
  return scaled.slice(0, last)
}

export type Signals = Record<'x' | 'y' | 'z', Pattern>

function signalsOf(attractor: Attractor): Signals {
  let path: Point[] | undefined
  const output = (i: number) =>
    signal((time) => {
      path ??= pathOf(attractor)
      const at = time.valueOf() * STEPS
      const before = Math.floor(at)
      const point = (n: number) => path![((n % path!.length) + path!.length) % path!.length][i]
      return point(before) + (at - before) * (point(before + 1) - point(before))
    })
  return { x: output(0), y: output(1), z: output(2) }
}

export function installChaos(rt: FeatureContext) {
  globalThis.lorenz = signalsOf(LORENZ)
  globalThis.rossler = signalsOf(ROSSLER)
  rt.onCleanup(() => ['lorenz', 'rossler'].forEach((name) => Reflect.deleteProperty(globalThis, name)))
}
