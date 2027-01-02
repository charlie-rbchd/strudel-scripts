import { afterEach, expect, it, vi } from 'vitest'
import { defineWorklet } from '../../src/shared/worklet'

afterEach(() => vi.unstubAllGlobals())

// what the audio thread has of a worklet, made as the browser does
async function processorOf(make: string) {
  let code = ''
  vi.stubGlobal('Blob', function ([text]: string[]) {
    code = text
  })
  vi.stubGlobal('URL', { createObjectURL: () => '', revokeObjectURL() {} })
  const context = { audioWorklet: { addModule: async () => {} } } as unknown as BaseAudioContext
  await defineWorklet('test', {}, {}, make).prepare(context)
  let Processor: any
  const names = ['registerProcessor', 'AudioWorkletProcessor', 'sampleRate', 'currentFrame']
  const base = class {
    port = { postMessage: vi.fn(), close: vi.fn() }
  }
  new Function(...names, code)((_: string, processor: unknown) => (Processor = processor), base, 48000, 0)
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
