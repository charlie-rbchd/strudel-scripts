import { describe, expect, it } from 'vitest'
import { envelopeOf, takeModulations, type Modulation } from '../../src/effects/modulate'
import { canModulate, RUNNING } from '../../src/effects/running'

type Settings = Record<string, unknown>
const group = (...all: Settings[]) => ({ ...Object.fromEntries(all.entries()), __ids: new Set(all.keys()) })
const names = (all: Modulation[] = []): unknown[] => all.map(({ name, by }) => (by.length ? [name, names(by)] : name))
const isOurs = (control: string) => control === 'haze'

describe('takeModulations', () => {
  it('takes those on our controls, and leaves the others to Strudel', () => {
    const v = { lfo: group({ control: 'cutoff' }, { control: 'haze' }), env: group({ control: 'haze' }) }
    const { on, rest } = takeModulations(v, isOurs)
    expect(names(on.get('haze'))).toEqual(['lfo_1', 'env_0'])
    expect([...(rest.lfo!.__ids ?? [])]).toEqual([0])
    expect(rest).toHaveProperty('env', undefined)
  })

  it('takes those that are on another one, in turn', () => {
    const v = {
      lfo: group({ control: 'haze' }, { control: 'lfo_0', subControl: 'depth' }, { control: 'cutoff' }),
      bmod: group({ control: 'lfo_1' }, { control: 'lfo_2' }, { control: 'lfo_1', subControl: 'shape' }),
    }
    const { on, rest } = takeModulations(v, isOurs)
    expect(names(on.get('haze'))).toEqual([['lfo_0', [['lfo_1', ['bmod_0']]]]])
    expect(on.get('haze')![0].by[0].param).toBe('depth')
    expect([...(rest.lfo!.__ids ?? [])]).toEqual([2])
    expect([...(rest.bmod!.__ids ?? [])]).toEqual([1, 2])
  })

  it('leaves a note without any as it is, and gets out of a circle', () => {
    expect(takeModulations({ haze: 1 }, isOurs).rest).toEqual({})
    const circle = { lfo: group({ control: 'haze' }, { control: 'lfo_1' }) }
    expect(names(takeModulations(circle, isOurs).on.get('haze'))).toEqual(['lfo_0'])
  })
})

describe('canModulate', () => {
  it('is for the controls of the effects that a note has, but not for lengths in cycles', () => {
    const can = canModulate(RUNNING, { haze: 0.5, stutter: 4 })
    expect(['haze', 'hazetime', 'peaksfreq', 'stutter', 'cutoff'].map((name) => !!can(name))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ])
  })
})

describe('envelopeOf', () => {
  const ends = (settings: Settings, held: number) =>
    envelopeOf(settings, held).map(({ at, seconds, values }) => [at, seconds, values[0], values.at(-1)])
  it('goes to 1, to the sustain, and to 0 when the note ends', () => {
    expect(ends({ attack: 0.5, decay: 0.25, sustain: 0.5, release: 1 }, 2)).toEqual([
      [0, 0.5, 0, 1],
      [0.5, 0.25, 1, 0.5],
      [2, 1, 0.5, 0],
    ])
  })

  it('finishes the attack and the decay of a short note', () => {
    expect(ends({ attack: 0.5, decay: 0.25, sustain: 0.5 }, 0.1)[2]).toEqual([0.75, 0.1, 0.5, 0])
  })

  it('bends', () => {
    const middle = (acurve: number) => envelopeOf({ acurve }, 0)[0].values[32]
    expect(middle(0)).toBe(0.5)
    expect(middle(1)).toBeGreaterThan(0.9)
    expect(middle(-1)).toBeLessThan(0.1)
  })
})
