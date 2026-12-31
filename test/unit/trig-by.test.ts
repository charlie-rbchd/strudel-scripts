import * as core from '@strudel/core'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { installFeature } from '../../src/feature'
import { createHits, type Ears } from '../../src/patterns/ears'
import { installTrigBy } from '../../src/patterns/trig-by'
import { RATE } from './voice'

const { note, sequence, stack, silence, irand, n } = core as any
const g = globalThis as any

// A scheduler at one cycle per second that asked for all until 0.3 cycles from now, and a note is heard 0.1 s later
let time = 0
let played: [note: string, time: number][]
const keys = new Map<string, string>() // of the tracks
let hear: (key: string, time: number) => void
const scheduler: any = { started: true, cps: 1, latency: 0.1, now: () => time + 0.1, getTime: () => time }
const evaluate = (pat: any) => (scheduler.pattern = pat)
const hit = (at: number, name = 'drums') => {
  time = at
  scheduler.lastEnd = at + 0.3
  keys.forEach((track, key) => track === name && hear(key, at))
}
// what the scheduler asks for next
const planned = (from: number, to: number) =>
  scheduler.pattern.queryArc(from, to).map((hap: any) => [hap.value.note, hap.whole.begin.valueOf()])

describe('trigBy', () => {
  beforeAll(() => {
    Object.assign(g, { Pattern: core.Pattern, reify: core.reify })
    g.strudelMirror = { repl: { state: {}, scheduler } }
    g.getScheduleFunc = () => (hap: any, at: number) => played.push([hap.value.note, +at.toFixed(3)])
    const ears: Ears = {
      follow: (name, _by, key) => void keys.set(key!, name),
      level: () => 0,
      onHit: (fn) => void (hear = fn),
    }
    installFeature('trigBy', (rt) => installTrigBy(rt, ears))
  })
  afterAll(() => {
    g.__trigByCleanup()
    Reflect.deleteProperty(g, 'strudelMirror')
    Reflect.deleteProperty(g, 'getScheduleFunc')
  })
  beforeEach(() => (played = []))

  it('plays the next step at once, without the rests', () => {
    evaluate(note(sequence('c', silence, 'e', sequence('g', 'b'))).trigBy('drums'))
    for (const at of [1, 1.1, 1.7, 2, 2.05]) hit(at)
    expect(played).toEqual([
      ['c', 1.012],
      ['e', 1.112],
      ['g', 1.712],
      ['b', 2.012],
      ['c', 2.062],
    ])
    expect(planned(2.35, 9)).toEqual([])
  })
  it('only hears its own track, and nothing before the code plays', () => {
    const pat = note('c').trigBy('drums')
    hit(1) // plays what was there before
    played = []
    evaluate(pat)
    hit(1.2, 'keys')
    expect(played).toEqual([])
    hit(1.4)
    expect(played).toEqual([['c', 1.412]])
  })
  it('plays the notes of a chord together, as long as they are in the pattern', () => {
    evaluate(note(sequence(stack('c', 'e', 'g'), 'b')).trigBy('drums'))
    hit(1)
    expect(played.map(([name]) => name)).toEqual(['c', 'e', 'g'])
    const [hap] = scheduler.pattern.queryArc(1, 2)
    expect(hap.whole.end.sub(hap.whole.begin).valueOf()).toBe(0.5)
  })
  it('leaves what other tracks play, and what comes later, to Strudel', () => {
    const pat = note(sequence('c', 'e')).trigBy('drums')
    const echoes = pat.superimpose((x: any) => x.add(note(0)).late(0.1)).superimpose((x: any) => x.late(1))
    evaluate(stack(echoes, note('a*8')))
    hit(1)
    expect(played.map(([, at]) => at)).toEqual([1.012, 1.112])
    const later = planned(1.3, 3).filter(([name]: [string]) => name !== 'a*8')
    expect(later.map(([, at]: [string, number]) => +at.toFixed(2))).toEqual([2.01, 2.11])
  })
  it('waits for the grid, with one step for each place on it', () => {
    evaluate(note(sequence('c', 'e')).trigBy('drums', 1 / 4))
    for (const at of [1, 1.05, 1.1]) hit(at)
    expect(played).toEqual([['c', 1.25]])
    hit(1.25)
    expect(played.at(-1)).toEqual(['e', 1.5])
  })
  it('starts over when Strudel does', () => {
    evaluate(n(irand(100).segment(8)).trigBy('drums'))
    hit(20)
    const first = scheduler.pattern.queryArc(20, 21)[0].value
    hit(21)
    hit(1)
    expect(scheduler.pattern.queryArc(1, 2)[0].value).toEqual(first)
    expect(scheduler.pattern.queryArc(20, 23)).toEqual([])
  })
})

describe('a hit', () => {
  // the times at which it hears one, in seconds
  const hits = (seconds: number, sound: (time: number) => number, threshold = -40) => {
    const isHit = createHits(RATE)
    isHit(new Float32Array(128), threshold)
    const times: number[] = []
    for (let i = 0; i < seconds * RATE; i += 128)
      if (
        isHit(
          Float32Array.from({ length: 128 }, (_, j) => sound((i + j) / RATE)),
          threshold,
        )
      )
        times.push(i / RATE)
    return times
  }
  const sine = (hz: number, time: number) => Math.sin(2 * Math.PI * hz * time)
  const every = (time: number, gap: number, fall: number) => Math.exp(-(time % gap) / fall)

  it('is heard within 5 ms, once for each drum', () => {
    const kick = hits(2, (t) => 0.6 * sine(55, t % 0.5) * every(t, 0.5, 0.15))
    expect(kick).toHaveLength(4)
    kick.forEach((at, i) => expect(at - i * 0.5).toBeLessThan(0.005))
    let seed = 1
    const noise = () => (seed = (seed * 16807) % 2147483647) / 1073741824 - 1
    expect(hits(1, (t) => 0.1 * noise() * every(t, 0.125, 0.03))).toHaveLength(8)
  })
  it('stands out of a softer drone, which is only one itself', () => {
    expect(hits(2, (t) => 0.3 * sine(50, t))).toHaveLength(1)
    const both = hits(2, (t) => 0.1 * sine(110, t) + 0.6 * sine(200, t) * every(t, 0.5, 0.05))
    expect(both).toHaveLength(4)
  })
  it('has to be as loud as the threshold', () => {
    // loud and soft in turn, 20 dB apart
    const accents = (t: number) => (t % 0.5 < 0.25 ? 0.6 : 0.06) * sine(200, t) * every(t, 0.25, 0.05)
    expect(hits(2, accents)).toHaveLength(8)
    expect(hits(2, accents, -20)).toHaveLength(4)
    expect(hits(2, accents, 0)).toEqual([])
  })
  it('is not what sounds already when it starts to listen', () => {
    const isHit = createHits(RATE)
    const drone = (i: number) => Float32Array.from({ length: 128 }, (_, j) => 0.3 * sine(220, (i * 128 + j) / RATE))
    expect(Array.from({ length: 300 }, (_, i) => isHit(drone(i), -40)).some((hit) => hit)).toBe(false)
  })
  it('is not a swell, a note that goes on, or noise that is too soft', () => {
    expect(hits(3, (t) => 0.4 * sine(220, t) * Math.min(1, t / 2)).length).toBeLessThanOrEqual(1)
    expect(hits(1, (t) => 0.005 * sine(220, t))).toEqual([])
  })
})
