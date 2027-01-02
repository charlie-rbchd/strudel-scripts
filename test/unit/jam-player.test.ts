import * as core from '@strudel/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFeature } from '../../src/feature'
import { createNoteRecorder } from '../../src/jam/note-recorder'
import { installPlayer, type Player } from '../../src/jam/player'

const g = globalThis as any
let time: number
let player: Player
let recorder: ReturnType<typeof createNoteRecorder>
let scheduler: any
let started: { time: number; value: any; handle: any }[] // notes
let ready: Promise<void> // when a sound is
let curves: { points: number[]; at: number; seconds: number }[] // of the filters
let buses: Record<string, unknown>

class FakeGain {
  gain = { value: 1, cancelAndHoldAtTime: vi.fn(), setTargetAtTime: vi.fn() }
}
class FakeSource {
  onended = () => {}
  offset = {
    setValueCurveAtTime: (points: number[], at: number, seconds: number) => curves.push({ points, at, seconds }),
  }
  start() {}
  stop() {}
  disconnect() {}
}

beforeEach(() => {
  time = 10
  started = []
  curves = []
  buses = {}
  ready = Promise.resolve()
  const { Pattern, reify, stack, signal } = core
  const sound = {
    onTrigger: async (at: number, value: any) => {
      await ready
      const handle = { node: new FakeGain(), stop: vi.fn() }
      started.push({ time: at, value, handle })
      return handle
    },
  }
  scheduler = { started: true, cps: 0.5, latency: 0, now: () => time * 0.5, getTime: () => time }
  Object.assign(g, { Pattern, reify, stack, signal, GainNode: FakeGain, ConstantSourceNode: FakeSource })
  g.strudelMirror = { repl: { scheduler, state: {} } }
  g.getSound = (name: string) => (name === 'sawtooth' ? sound : undefined)
  g.getScheduleFunc = () => (hap: any, at: number) => void sound.onTrigger(at, hap.value)
  g.getSuperdoughAudioController = () => ({
    buses,
    audioContext: {
      get currentTime() {
        return time
      },
    },
  })
  recorder = createNoteRecorder()
  installFeature('jamPlayer', (rt) => void (player = installPlayer(rt, recorder)))
})
afterEach(() => {
  g.__jamPlayerCleanup()
  for (const name of ['strudelMirror', 'getSound', 'getScheduleFunc', 'getSuperdoughAudioController', 'GainNode'])
    Reflect.deleteProperty(g, name)
})
const evaluate = (change: (pattern: any) => any = (x) => x) =>
  (scheduler.pattern = change((g.jam() as any).s('sawtooth')))
const soon = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

describe('the notes that you play', () => {
  it('start at once, with what comes after jam()', async () => {
    evaluate((x) => x.add(core.note(core.stack(0, 7))).release(0.2))
    player.press('a', 60, 0.8)
    await soon()
    expect(started.map(({ value }) => [value.note, value.velocity, value.release])).toEqual([
      [60, 0.8, 0.2],
      [67, 0.8, 0.2],
    ])
    for (const note of started) expect(note.time - time).toBeCloseTo(0.012, 3)
  })
  it('end when you let go, after their release', async () => {
    evaluate((x) => x.release(0.2))
    player.press('a', 60)
    await soon()
    time += 1
    const [{ handle }] = started
    expect(handle.stop).not.toHaveBeenCalled()
    player.release('a')
    expect(handle.node.gain.cancelAndHoldAtTime).toHaveBeenCalledWith(time)
    expect(handle.node.gain.setTargetAtTime).toHaveBeenCalledWith(0, time, 0.04)
    expect(handle.stop.mock.calls[0][0]).toBeCloseTo(time + 0.21)
    player.release('a')
    expect(handle.stop).toHaveBeenCalledOnce()
  })
  it('also end when they were let go before the sound was there', async () => {
    let load = () => {}
    ready = new Promise((resolve) => (load = resolve))
    evaluate()
    player.press('a', 60)
    player.release('a')
    load()
    await soon()
    expect(started[0].handle.stop).toHaveBeenCalledOnce()
  })
  it('end when their key plays another one, or the prebake is evaluated again', async () => {
    evaluate()
    player.press('a', 60)
    await soon()
    player.press('a', 62)
    await soon()
    expect(started.map(({ handle }) => handle.stop.mock.calls.length)).toEqual([1, 0])
    g.__jamPlayerCleanup()
    expect(started[1].handle.stop).toHaveBeenCalledOnce()
    expect('jam' in g).toBe(false)
  })
  it('close their filter from where it is', async () => {
    evaluate((x) => x.cutoff(200).lpenv(4).lpdecay(0.1).lpsustain(1).lprelease(0.5))
    player.press('a', 60)
    await soon()
    const { bmod } = started[0].value
    expect(bmod.jam_lp).toMatchObject({ control: 'cutoff' })
    expect(Object.keys(buses)).toEqual([bmod.jam_lp.bus])
    time += 1
    player.release('a')
    const [{ points, at, seconds }] = curves
    expect([at, seconds]).toEqual([time, 0.5])
    expect(points[0]).toBeCloseTo(0, 0)
    expect(points.at(-1)).toBeLessThan(-1000)
    expect(points.every((x, i) => !i || x <= points[i - 1] + 1e-6)).toBe(true)
  })
  it('play while the music is stopped, but not without a pattern', async () => {
    player.press('a', 60)
    evaluate()
    scheduler.started = false
    player.press('b', 62)
    await soon()
    expect(started.map(({ value }) => value.note)).toEqual(['d4'])
    expect(started[0].time).toBeCloseTo(time + 0.012)
  })
  it('are only for the key, as the scheduler gets what was recorded', () => {
    const pattern = evaluate()
    player.press('a', 60)
    const ask = (from: number, controls: object) =>
      pattern
        .queryArc(from, from + 1, controls)
        .filter((hap: any) => hap.hasOnset())
        .map(({ value }: any) => value.note)
    const now = Math.floor(time * 0.5)
    expect(ask(now, { _cps: 0.5, cyclist: 'cyclist' })).toEqual([])
    expect(ask(now, { _cps: 0.5 })).toEqual(['c4']) // as the knobs of the mixer ask for it
    recorder.start('steps')
    recorder.press('b', 64, 0.5)
    recorder.release('b')
    recorder.setTiming('fit')
    recorder.finish()
    const [hap] = pattern.queryArc(3, 4, { _cps: 0.5, cyclist: 'cyclist' })
    expect([hap.value, hap.whole.begin.valueOf(), hap.whole.end.valueOf()]).toEqual([
      { note: 'e4', velocity: 0.5, s: 'sawtooth' },
      3,
      4,
    ])
    evaluate() // the code has it now
    expect(ask(3, { _cps: 0.5, cyclist: 'cyclist' })).toEqual([])
  })
  it('have one for what looks ahead, with all that comes after jam()', () => {
    const pattern = evaluate((x) => x.lpf(500))
    const values = pattern.queryArc(3.25, 3.5, { ahead: true }).map(({ value }: any) => value)
    expect(values).toEqual([{ note: 'c4', s: 'sawtooth', cutoff: 500 }])
  })
})
