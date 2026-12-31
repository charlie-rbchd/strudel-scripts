import * as core from '@strudel/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFeature } from '../../src/feature'
import { createMeter } from '../../src/live-input/meter'
import { createEar, createEars } from '../../src/patterns/ears'
import { installLevelOf } from '../../src/patterns/level-of'
import { installPitchOf } from '../../src/patterns/pitch-of'
import { evaluate, tracks, useMixer, wait } from './helpers'
import { RATE } from './voice'

const g = globalThis as any
const value = (pat: any) => pat.queryArc(0, 1)[0].value

describe('levelOf', () => {
  useMixer()
  beforeEach(() => installFeature('levelOf', (rt) => installLevelOf(rt, createEars(rt))))
  afterEach(() => g.__levelOfCleanup())

  it('is at the lowest value while a track is silent', () => {
    evaluate(tracks('drums'))
    expect(value(levelOf('drums', 200, 4000))).toBe(200)
  })
  it('takes its name and curve in double quotes too, which Strudel makes patterns of', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(value(levelOf(core.reify('drums'), 0, 10, core.reify('log')))).toBe(0)
    expect(warn.mock.calls).toEqual([['levelOf: log curve needs min > 0 and max > 0, using linear']])
    expect([...g.__ears.keys()]).toEqual(['drums'])
  })
  it('goes from the lowest value to the highest, or the other way around', () => {
    levelOf('drums')
    g.__ears.get('drums').ears.set({}, { level: 0.5 })
    expect(value(levelOf('drums', 100, 300))).toBe(200)
    expect(value(levelOf('drums', 1, 0))).toBe(0.5)
    expect(value(levelOf('drums', 100, 10000, 'log'))).toBeCloseTo(1000)
    g.__ears.get('drums').ears.clear()
  })
  it('follows the voice as well', () => {
    expect(value(levelOf('liveinput', 200, 4000))).toBe(200)
    expect([...g.__ears.keys()]).toEqual([])
  })
  it('warns once about a track that is not there', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    evaluate(() => {
      tracks('drums')()
      levelOf('drums')
      levelOf('drum')
    })
    wait(5000)
    const own = warn.mock.calls.flat().filter((text) => text.startsWith('levelOf'))
    expect(own).toEqual(['levelOf: there is no track called drum'])
  })
})

describe('pitchOf', () => {
  useMixer()
  beforeEach(() => installFeature('pitchOf', installPitchOf))
  afterEach(() => g.__pitchOfCleanup())

  it('gives no notes while nothing is sung', () => {
    expect((pitchOf(core.reify('liveinput')) as any).queryArc(0, 1)).toEqual([])
    expect((pitchOf('liveinput', 'C:minor') as any).queryArc(0, 1)).toEqual([])
  })
  it('tells why it does not follow a track, and what it needs', () => {
    expect(() => pitchOf('drums')).toThrow("pitchOf only follows 'liveinput'")
    g.__liveInputCleanup()
    expect(() => pitchOf('liveinput')).toThrow('pitchOf needs live-input.js')
  })
})

describe('the ear', () => {
  it('tells the level every four blocks, and only when it changes', () => {
    const port = { postMessage: vi.fn() }
    const listen = createEar(createMeter, () => () => false, RATE, 0.04)
    const hear = (level: number, blocks: number) => {
      for (let i = 0; i < blocks; i++)
        listen.call({ port }, [new Float32Array(128).fill(level)], [], { threshold: -40 }, 0)
    }
    hear(0, 40)
    expect(port.postMessage).not.toHaveBeenCalled()
    hear(0.5, 40)
    expect(port.postMessage.mock.calls.length).toBeLessThanOrEqual(10)
    expect(port.postMessage.mock.lastCall![0]).toBe(1)
    hear(0, 400)
    expect(port.postMessage.mock.lastCall![0]).toBe(0)
  })
})
