import { describe, expect, it } from 'vitest'
import { createPatchBay } from '../../src/effects/cables'
import { createWireEnd } from '../../src/effects/wire'

describe('the cables between tracks', () => {
  it('go straight when nothing comes back', () => {
    const bay = createPatchBay()
    expect(bay.see({ orbit: 1, fxbus: 1 })).toBe(true)
    expect(bay.see({ orbit: 2, s: 'bus', n: 1, fxbus: [2, 3] })).toBe(true)
    expect(bay.see({ orbit: 3, s: 'bus', n: 2 })).toBe(true)
    expect(bay.see({ orbit: 3, s: 'bus', n: 2 })).toBe(false) // nothing new
    expect(['1', '2', '3'].map((bus) => bay.isBack(bus === '1' ? 1 : 2, bus))).toEqual([false, false, false])
  })

  it('have one that goes back in each round, and it is the last that came', () => {
    const bay = createPatchBay()
    bay.see({ orbit: 1, fxbus: 1 })
    bay.see({ orbit: 2, s: 'bus', n: 1, fxbus: 2 })
    expect(bay.isBack(2, '2')).toBe(false)
    bay.see({ orbit: 1, s: 'bus', n: 2, fxbus: 1 })
    expect([bay.isBack(1, '1'), bay.isBack(2, '2')]).toEqual([false, true])
  })

  it('find a round through anything that hears a bus', () => {
    for (const hears of [{ s: 'bus', n: 1 }, { vocoderbus: 1 }, { bmod: { 0: { bus: 1 }, __ids: new Set([0]) } }]) {
      const bay = createPatchBay()
      bay.see({ orbit: 1, fxbus: 1, ...hears })
      expect(bay.isBack(1, '1')).toBe(true)
    }
    const bay = createPatchBay()
    bay.see({ orbit: 1, fxbus: 1 })
    bay.see({ orbit: 2, s: 'bus', n: 1, bus: 2 }) // by a bus of Strudel
    bay.see({ orbit: 1, s: 'bus', n: 2 })
    expect(bay.isBack(1, '1')).toBe(true)
  })
})

describe('a wire', () => {
  const block = (value: number) => [new Float32Array(128).fill(value), new Float32Array(128).fill(0 - value)]
  const play = (levels: number[], isLimited: boolean) => {
    const wires = new Map()
    const [start, end] = [true, false].map((isStart) => createWireEnd(wires, { id: 'a', isStart, isLimited }, () => {}))
    expect(wires.size).toBe(0)
    return levels.map((level, i) => {
      const output = block(0)
      // it makes no difference which one plays first
      const both = [() => start(block(level), block(0), {}, i * 128), () => end([], output, {}, i * 128)]
      ;(i % 2 ? both : both.reverse()).forEach((run) => run())
      return output.map((side) => side[5])
    })
  }
  it('is one block late', () => {
    expect(play([0.5, 0.25, 3], false)).toEqual([
      [0, 0],
      [0.5, -0.5],
      [0.25, -0.25],
    ])
  })
  it('keeps a feedback within bounds, and leaves what is soft as it is', () => {
    const [, soft, loud] = play([0.5, 50, 0], true)
    expect(soft).toEqual([0.5, -0.5])
    expect(loud[0]).toBeCloseTo(1, 5)
    expect(loud[1]).toBeCloseTo(-1, 5)
  })
})
