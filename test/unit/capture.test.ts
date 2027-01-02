import { describe, expect, it, vi } from 'vitest'
import { capture, createTape } from '../../src/shared/capture'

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

describe('a capture', () => {
  it('ends on a sample, when the audio thread hears about that a bit later', async () => {
    const port = { postMessage: vi.fn(), close: vi.fn(), onmessage: (_: { data: object }) => {} }
    vi.stubGlobal(
      'AudioWorkletNode',
      class {
        port = port
      },
    )
    const source = { context: { sampleRate: 100 }, connect: vi.fn(), disconnect: vi.fn() } as unknown as AudioNode
    const heard: number[] = []
    const { stopAt } = capture(source, { channels: 2, start: 1, onSamples: (samples) => heard.push(samples.length) })
    const send = (frames: number, late = 0) => port.onmessage({ data: { samples: new Float32Array(2 * frames), late } })
    send(60, 10)
    const end = stopAt(2)
    expect(port.postMessage).toHaveBeenCalledWith(200)
    send(60)
    send(60)
    port.onmessage({ data: { samples: null, late: 0 } })
    await end
    expect(heard).toEqual([20, 120, 60]) // 100 frames
    expect(port.close).toHaveBeenCalled() // or it would stay in memory
    vi.unstubAllGlobals()
  })
})
