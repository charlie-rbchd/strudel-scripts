import { afterEach, expect, it, vi } from 'vitest'
import { defineWorklet } from '../../src/shared/worklet'
import { processorsOf } from './worklets'

afterEach(() => vi.unstubAllGlobals())

const processorOf = async (make: string) => {
  const [Processor] = Object.values(await processorsOf(defineWorklet('test', {}, {}, make)))
  return new Processor({ processorOptions: {} })
}

it('takes out what is not a sound before an effect gets it', async () => {
  const input = [
    [0.5, NaN, -0.5],
    [Infinity, -3, -1e30],
  ].map((side) => Float32Array.from(side))
  const output = input.map((side) => new Float32Array(side.length))
  const processor = await processorOf('(input, output) => output.forEach((side, c) => side.set(input[c]))')
  processor.process([input], [output], {})
  expect(output.map((side) => [...side])).toEqual([
    [0.5, 0, -0.5],
    [0, -3, 0],
  ])
})

it('closes its port when it is told to end, and not before it answered', async () => {
  const { port } = await processorOf('Object.assign(() => {}, { receive: (x) => this.port.postMessage(x) })')
  port.onmessage({ data: 'save' })
  expect([port.postMessage.mock.calls, port.close.mock.calls]).toEqual([[['save']], []])
  port.onmessage({ data: 0 })
  expect(port.close).toHaveBeenCalledOnce()
})

it('has the time of each block, also while the browser gives that of the one before again', async () => {
  const times: number[] = []
  vi.stubGlobal('tell', (time: number) => void times.push(time))
  const processor = await processorOf('(input, output, params, frame) => tell(frame)')
  for (const time of [0, 128, 128, 128, 512, 640]) {
    vi.stubGlobal('currentFrame', time)
    processor.process([], [[new Float32Array(128)]], {})
  }
  expect(times).toEqual([0, 128, 256, 384, 512, 640])
})
