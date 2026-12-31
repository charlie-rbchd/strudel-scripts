import { NAMES, RUNNING } from './running'
import type { Bypass } from './bypass'

// The order of the running effects, which fxorder("haze:peaks") changes: the first one stays where it is, and each of
// the others comes right after the one before it. The rest keep their order.

export type Order = readonly number[] // places in RUNNING
export const USUAL: Order = RUNNING.map((_, i) => i)

const orders = new Map<string, Order>()
export function orderOf(value: unknown): Order {
  if (value === undefined) return USUAL
  const words = String(value).split(/[\s:,]+/) // "a:b" is a list in Strudel's mini notation
  const key = words.join(':')
  const known = orders.get(key)
  if (known) return known
  let order = USUAL
  const named: number[] = []
  for (const word of words.filter((word) => word)) {
    const i = RUNNING.findIndex(({ on }) => [on].flat().includes(word))
    if (i < 0) console.warn(`fxorder: can't move "${word}", only ${NAMES.join(', ')}`)
    if (i < 0 || named.includes(i)) continue // some are one effect, such as the looper and the grains
    if (named.length) {
      order = order.filter((x) => x !== i).flatMap((x) => (x === named.at(-1) ? [x, i] : [x]))
    }
    named.push(i)
  }
  orders.set(key, order)
  return order
}

// Effects in a row, from one node to another
const pairs = (from: AudioNode, row: Bypass[], to: AudioNode) =>
  [from, ...row.map(({ output }) => output)].map((node, i) => [node, row[i]?.input ?? to] as const)

// Puts those that play in another order. They can't be in both at once, as that would be a loop, so they close for a
// moment. `rows` is asked again when they are closed, as effects may come and go until then. Returns how to stop it.
export function rearrange(
  context: BaseAudioContext,
  rows: () => [from: AudioNode, now: Bypass[], then: Bypass[], to: AudioNode],
  done: () => void,
) {
  const SOON = 0.005 // seconds
  const FADE = 0.01
  const all = (value: number, at: number) => rows()[1].forEach(({ gate }) => gate(value, at, FADE))
  const closed = context.currentTime + SOON + FADE
  all(0, closed - FADE)
  const move = () => {
    if (context.state === 'running' && context.currentTime < closed) {
      timer = setTimeout(move, 5)
      return
    }
    const [from, now, then, to] = rows()
    pairs(from, now, to).forEach(([a, b]) => {
      try {
        a.disconnect(b)
      } catch (_) {} // Strudel let go of it already
    })
    pairs(from, then, to).forEach(([a, b]) => a.connect(b))
    all(1, context.currentTime + SOON)
    done()
  }
  let timer = setTimeout(move, (SOON + FADE) * 1000 + 5)
  return () => clearTimeout(timer)
}
