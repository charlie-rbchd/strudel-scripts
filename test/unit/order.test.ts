import { afterEach, describe, expect, it, vi } from 'vitest'
import { DJF, orderOf, TAP, USUAL } from '../../src/effects/order'
import { RUNNING } from '../../src/effects/running'

const first = (i: number) => (i === DJF ? 'djf' : i === TAP ? 'fxbus' : [RUNNING[i].on].flat()[0])
const names = (value: unknown) => orderOf(value).map(first)
const usual = USUAL.map(first)

afterEach(() => vi.restoreAllMocks())

describe('fxorder', () => {
  it('puts each effect right after the one before it, and leaves the first where it is', () => {
    expect(names(undefined)).toEqual(usual)
    const others = usual.filter((name) => !['haze', 'peaks', 'glow'].includes(name))
    const at = others.indexOf('shimmer')
    // Strudel gives the words between colons as a list
    for (const value of ['haze:peaks:glow', ['haze', 'peaks', 'glow'], ' haze peaks, glow'])
      expect(names(value)).toEqual([...others.slice(0, at), 'haze', 'peaks', 'glow', ...others.slice(at)])
  })

  it('has the djf at the end, only before what goes to a bus and the level, and moves it as the others', () => {
    expect(usual.slice(-3)).toEqual(['djf', 'fxbus', 'level'])
    expect(names('djf:haze').slice(-4)).toEqual(['djf', 'haze', 'fxbus', 'level'])
    expect(names('peaks:djf').slice(0, 4)).toEqual(['glow', 'peaks', 'djf', 'diode'])
  })

  it('moves an effect up too, and leaves it all as it is with one name', () => {
    expect(names('glow:tapestop').slice(0, 3)).toEqual(['glow', 'tapestop', 'peaks'])
    for (const value of ['', 'haze', 'glow:peaks']) expect(names(value)).toEqual(usual)
  })

  it('takes any name of an effect with more than one, and each only once', () => {
    expect(names('hiss:grains')).toEqual(names('wear:looper'))
    expect(names('wow:flutter:haze:wow')).toEqual(names('flutter:haze'))
  })

  it('tells once which effects it can not move, and moves the others', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(names('haze:lpf:peaks')).toEqual(names('haze:peaks'))
    names('haze:lpf:peaks')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"lpf"'))
  })
})
