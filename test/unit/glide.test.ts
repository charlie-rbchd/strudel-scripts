import { describe, expect, it } from 'vitest'
import { createGlide } from '../../src/synths/glide'

// where a note starts, in cents from its own pitch, and how fast it slides. Undefined when it doesn't.
const slides = () => {
  const glide = createGlide()
  return (hz: number, time: number, controls: object = { glide: 0.1 }, length = 1) => {
    let start: number | undefined
    let speed = 0
    const param = {
      setValueAtTime: (v: number) => (start = v),
      setTargetAtTime: (_: number, __: number, constant: number) => (speed = constant),
    }
    glide(param as unknown as AudioParam, { orbit: 1, ...controls }, hz, time, length)
    return start === undefined ? undefined : { start, speed }
  }
}

// only where it starts
const starts = () => {
  const play = slides()
  return (...args: Parameters<typeof play>) => play(...args)?.start
}

describe('glide', () => {
  it('starts a note where the last one was, on the same orbit', () => {
    const play = starts()
    expect(play(100, 0)).toBeUndefined()
    expect(play(200, 1)).toBeCloseTo(-1200)
    expect(play(200, 1, { glide: 0.1, orbit: 2 })).toBeUndefined()
    expect(play(100, 2)).toBeCloseTo(1200)
  })

  it('is for the notes that have it, from any note', () => {
    const play = starts()
    play(100, 0, {})
    expect(play(200, 1, { glide: 0 })).toBeUndefined()
    expect(play(400, 2)).toBeCloseTo(-1200)
  })

  it('goes on from the middle of a slide', () => {
    const play = starts()
    play(100, 0)
    play(200, 1, { glide: 1 })
    expect(play(200, 1.2)).toBeCloseTo(-1200 / Math.E)
    expect(play(200, 9)).toBeCloseTo(0)
  })

  it('takes no longer than the note, so that it gets there', () => {
    const play = slides()
    play(100, 0)
    expect(play(200, 1, { glide: 0.4 }, 0.3)!.speed).toBeCloseTo(0.3 / 5)
    expect(play(100, 2, { glide: 0.4 }, 2)!.speed).toBeCloseTo(0.4 / 5)
  })

  it('goes from chord to chord, note by note', () => {
    const play = starts()
    ;[100, 200].forEach((hz) => play(hz, 0))
    expect([200, 400, 800].map((hz) => play(hz, 1))).toEqual([-1200, -1200, -2400].map((c) => expect.closeTo(c)))
    expect([200, 400].map((hz) => play(hz, 2))).toEqual([0, 0].map((c) => expect.closeTo(c)))
  })

  it('works for layers that are planned one after the other', () => {
    const play = starts()
    play(100, 0)
    play(400, 1)
    expect(play(200, 0.5)).toBeCloseTo(-1200)
    expect(play(200, 1.5)).toBeCloseTo(1200)
  })
})
