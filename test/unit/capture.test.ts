import { describe, expect, it } from 'vitest'
import { createTape } from '../../src/shared/capture'

const BLOCK = 128
// what is on a tape of the numbers of the frames, from the first block that it hears
function tape({
  start,
  end,
  from = 0,
  channels = 1,
}: {
  start: number
  end: number
  from?: number
  channels?: number
}) {
  const heard: number[] = []
  let late = 0
  let ended = false
  const { hear, stopAt } = createTape(channels, start, (samples, silence) => {
    if (samples) heard.push(...samples)
    else ended = true
    late += silence
  })
  stopAt(end)
  let frame = from
  while (hear([Float32Array.from({ length: BLOCK }, (_, i) => frame + i)], frame, BLOCK)) frame += BLOCK
  return { heard, late, ended }
}
const numbers = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i)

describe('a tape', () => {
  it('starts and ends on a sample', () => {
    expect(tape({ start: 200, end: 10_000 })).toEqual({ heard: numbers(200, 10_000), late: 0, ended: true })
  })

  it('tells how much it missed', () => {
    expect(tape({ start: 200, end: 600, from: 384 })).toEqual({ heard: numbers(384, 600), late: 184, ended: true })
  })

  it('is empty when it ends before it starts', () => {
    expect(tape({ start: 200, end: 0 })).toEqual({ heard: [], late: 0, ended: true })
  })

  it('has the sound of a mono input in all channels', () => {
    expect(tape({ start: 0, end: 3, channels: 2 }).heard).toEqual([0, 0, 1, 1, 2, 2])
  })
})
