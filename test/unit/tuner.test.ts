import { afterEach, expect, it, vi } from 'vitest'
import { worklet } from '../../src/live-input/tuner'
import { processorsOf } from './worklets'

afterEach(() => vi.unstubAllGlobals())

const BLOCK = 128
const BLOCKS = 400
const voice = (block: number) =>
  Float32Array.from({ length: BLOCK }, (_, i) => {
    const at = (2 * Math.PI * 225 * (block * BLOCK + i)) / 48000
    return 0.3 * Math.sin(at) + 0.15 * Math.sin(2 * at) + 0.1 * Math.sin(3 * at)
  })

// what two singers and two vocoders play of a voice, while the browser tells these times
async function play(times: number[]) {
  const processors = await processorsOf(worklet)
  const [Singer, Vocoder] = ['', '-vocoder'].map((name) => processors[worklet.name + name])
  const singers = [{}, { seed: 1, behind: 0.5 }].map((processorOptions) => new Singer({ processorOptions }))
  const vocoders = [0, 1].map(() => new Vocoder({ processorOptions: { bands: 8, from: 'live' } }))
  const settings = Object.fromEntries(
    Singer.parameterDescriptors.map(({ name, defaultValue }: { name: string; defaultValue: number }) => [
      name,
      [defaultValue],
    ]),
  )
  const outputs = [0, 1, 2, 3].map(() => new Float32Array(times.length * BLOCK))
  times.forEach((time, block) => {
    vi.stubGlobal('currentFrame', time)
    const input = [voice(block)]
    const parts = outputs.map((output) => [output.subarray(block * BLOCK, (block + 1) * BLOCK)])
    singers.forEach((singer, i) => singer.process([input], [parts[i]], { ...settings, amount: [1] }))
    vocoders.forEach((vocoder, i) => vocoder.process([input, input], [parts[2 + i]], { end: [1] }))
  })
  return outputs
}

it('hears each block of a voice once, also while the browser gives the time of the one before again', async () => {
  const times = Array.from({ length: BLOCKS }, (_, i) => i * BLOCK)
  const steady = await play(times)
  for (const output of steady) expect(Math.max(...output)).toBeGreaterThan(0.05)
  const others = await play(times.map((time, i) => (i % 50 === 20 ? time - BLOCK : time)))
  const differences = others.map((output, i) => output.filter((x, at) => x !== steady[i][at]).length)
  expect(differences).toEqual([0, 0, 0, 0])
})
