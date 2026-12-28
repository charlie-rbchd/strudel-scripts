import { describe, expect, it } from 'vitest'
import { blend, type Color, contrast, READABLE, readable } from '../../src/mixer/ui/contrast'

const WHITE: Color = [255, 255, 255]
const BLACK: Color = [0, 0, 0]

describe('readable', () => {
  it('measures contrast as the WCAG does', () => {
    expect(contrast(BLACK, WHITE)).toBeCloseTo(21)
    expect(contrast([119, 119, 119], WHITE)).toBeCloseTo(4.48, 1)
  })

  it('leaves a color that can be read as it is', () => {
    expect(readable([200, 40, 40], () => [WHITE])).toEqual([200, 40, 40])
  })

  it('makes a color darker on light and lighter on dark, but no more than it needs', () => {
    for (const back of [WHITE, BLACK]) {
      const color = readable([128, 128, 128].map((x) => (back === WHITE ? x + 40 : x - 40)) as unknown as Color, () => [
        back,
      ])
      expect(contrast(color, back)).toBeGreaterThanOrEqual(READABLE)
      expect(contrast(color, back)).toBeLessThan(7)
    }
  })

  it('works on a background that has some of the color in it', () => {
    const color = readable([120, 130, 140], (c) => [blend(c, BLACK, 0.3)])
    expect(contrast(color, blend(color, BLACK, 0.3))).toBeGreaterThanOrEqual(READABLE)
  })
})
