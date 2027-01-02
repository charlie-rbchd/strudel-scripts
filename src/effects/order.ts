import { RUNNING } from './running'
import type { Entry, Stage } from './bypass'
import { createWire } from './wire'

// The order of the running effects and of Strudel's djf, which fxorder("haze:peaks") changes: the first one stays where
// it is, and each of the others comes right after the one before it. The rest keep their order.

const MOVABLE = [...RUNNING.map(({ on, isLast }) => (isLast ? [] : [on].flat())), ['djf']]
export const DJF = MOVABLE.length - 1
export const TAP = MOVABLE.length // where fxbus takes the sound: after all that can move
export type Order = readonly number[] // places in RUNNING, DJF and TAP
const isLast = (i: number) => (RUNNING[i]?.isLast ? 2 : i === TAP ? 1 : 0)
export const USUAL: Order = [...MOVABLE.keys(), TAP].sort((a, b) => isLast(a) - isLast(b))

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
    const i = MOVABLE.findIndex((names) => names.includes(word))
    if (i < 0) console.warn(`fxorder: can't move "${word}", only ${MOVABLE.flat().join(', ')}`)
    if (i < 0 || named.includes(i)) continue // some are one effect, such as the looper and the grains
    if (named.length) {
      order = order.filter((x) => x !== i).flatMap((x) => (x === named.at(-1) ? [x, i] : [x]))
    }
    named.push(i)
  }
  orders.set(key, order)
  return order
}

// Puts effects that play in another order, without a gap: all that changes fades over at once. For that moment, both
// orders are there, which would be a loop, so what goes back up the row takes a wire. Then it fades over to the same row
// without the wires. Returns how to finish it right away.
export function rearrange(
  context: BaseAudioContext,
  [from, now, then, to]: [from: AudioNode, now: Stage[], then: Stage[], to: Entry],
  done: () => void,
) {
  const SOON = 0.01 // seconds
  const FADE = 0.008
  const SHORT = 0.003 // for the same sound with and without a wire, as some tones cancel each other out halfway
  const pairs = (row: Stage[]) =>
    [from, ...row.map(({ output }) => output)].map((node, i): [AudioNode, Entry] => [node, row[i] ?? to])
  const without = (all: [AudioNode, Entry][], others: [AudioNode, Entry][]) =>
    all.filter(([a, b]) => !others.some(([c, d]) => a === c && b === d))
  const [old, fresh] = [without(pairs(now), pairs(then)), without(pairs(then), pairs(now))]
  const placeOf = (node: AudioNode | Entry) => now.findIndex((x) => x === node || x.output === node)
  const wires = fresh.map(([a, b]) => {
    if (b === to || placeOf(a) < placeOf(b)) return
    const wire = createWire(context)
    a.connect(wire.start)
    return wire
  })
  const cut = (a: AudioNode, b: AudioNode) => {
    try {
      a.disconnect(b)
    } catch (_) {} // Strudel let go of it already
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  let end = 0
  const fade = (toSecond: boolean, isAtOnce: boolean) => {
    const at = context.currentTime + SOON
    end = at + (toSecond ? FADE : SHORT)
    for (const [, { input, second }] of fresh)
      for (const [{ gain }, value] of [[input, toSecond ? 0 : 1] as const, [second, toSecond ? 1 : 0] as const]) {
        if (isAtOnce) gain.cancelScheduledValues(0)
        gain.setValueAtTime(isAtOnce ? value : 1 - value, isAtOnce ? context.currentTime : at)
        if (!isAtOnce) gain.linearRampToValueAtTime(value, end)
      }
  }
  // each is done while what it changes is silent
  const steps = [
    () => fresh.forEach(([a, { second }], i) => (wires[i]?.out ?? a).connect(second)),
    (isAtOnce: boolean) => fade(true, isAtOnce),
    (isAtOnce: boolean) => {
      old.forEach(([a, { input }]) => cut(a, input))
      fresh.forEach(([a, { input }]) => a.connect(input))
      fade(false, isAtOnce)
    },
    () => {
      fresh.forEach(([a, { second }], i) => {
        const wire = wires[i]
        cut(a, wire?.start ?? second)
        wire?.remove()
      })
      done()
    },
  ]
  const next = () => {
    // either may take longer than usual
    const isBusy = context.currentTime < end || (steps.length === 3 && wires.some((wire) => wire && !wire.isRunning))
    if (context.state === 'running' && isBusy) timer = setTimeout(next, 5)
    else {
      steps.shift()!(false)
      if (steps.length) timer = setTimeout(next, 5)
    }
  }
  next()
  return () => {
    clearTimeout(timer)
    while (steps.length) steps.shift()!(true)
  }
}
