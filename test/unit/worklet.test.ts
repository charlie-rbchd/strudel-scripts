import { afterEach, expect, it, vi } from 'vitest'
import { defineWorklet } from '../../src/shared/worklet'

afterEach(() => vi.unstubAllGlobals())

// what a worklet makes of a block, run as the browser does
async function play(make: string, input: Float32Array[]) {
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
    port = {}
  }
  new Function(...names, code)((_: string, processor: unknown) => (Processor = processor), base, 48000, 0)
  const output = input.map((side) => new Float32Array(side.length))
  new Processor({ processorOptions: {} }).process([input], [output], {})
  return output
}

it('takes out what is not a sound before an effect gets it', async () => {
  const sides = [
    [0.5, NaN, -0.5],
    [Infinity, -3, -1e30],
  ].map((side) => Float32Array.from(side))
  const output = await play('(input, output) => output.forEach((side, c) => side.set(input[c]))', sides)
  expect(output.map((side) => [...side])).toEqual([
    [0.5, 0, -0.5],
    [0, -3, 0],
  ])
})
