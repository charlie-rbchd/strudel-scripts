import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFeature } from '../../src/feature'
import { createOutputWatch } from '../../src/mixer/output-watch'

const g = globalThis as any
let speed: number
let ctx: any
let uninstall: () => void

// lets time pass, with the audio clock at its current speed
const pass = async (seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) {
    ctx.currentTime += 0.1 * speed
    await vi.advanceTimersByTimeAsync(100)
  }
}
const sinks = () => ctx.setSinkId.mock.calls.flat()

beforeEach(() => {
  vi.useFakeTimers()
  speed = 1
  ctx = { state: 'running', currentTime: 0, sinkId: '', setSinkId: vi.fn(async () => {}) }
  g.getSuperdoughAudioController = () => ({ audioContext: ctx })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  installFeature('watch', (rt) => void createOutputWatch({ rt }))
  uninstall = () => g.__watchCleanup()
})
afterEach(() => {
  uninstall()
  vi.restoreAllMocks()
  vi.useRealTimers()
  delete g.getSuperdoughAudioController
})

describe('the output', () => {
  it('is left alone while the audio runs at its normal speed', async () => {
    await pass(30)
    expect(sinks()).toEqual([])
  })

  it('is opened again when the audio runs at half speed', async () => {
    ctx.sinkId = 'headphones'
    ctx.setSinkId.mockImplementation(async (sink: unknown) => void (sink === 'headphones' && (speed = 1)))
    await pass(5)
    speed = 0.5
    await pass(6)
    expect(sinks()).toEqual([{ type: 'none' }, 'headphones'])
    await pass(10)
    expect(sinks()).toHaveLength(2)
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('is the default one when the chosen one is gone', async () => {
    ctx.sinkId = 'headphones'
    ctx.setSinkId.mockImplementation(async (sink: unknown) => {
      if (sink === 'headphones') throw new Error('gone')
    })
    speed = 0.5
    await pass(6)
    expect(sinks()).toEqual([{ type: 'none' }, 'headphones', ''])
  })

  it('is only opened again once when that does not help', async () => {
    speed = 0.5
    await pass(200)
    expect(sinks()).toHaveLength(2)
    expect(console.warn).toHaveBeenCalledTimes(1)
  })

  it('is left alone when the speed varies, as on a busy computer', async () => {
    for (let i = 0; i < 20; i++) {
      speed = i % 2 ? 0.5 : 0.8
      await pass(1)
    }
    expect(sinks()).toEqual([])
  })

  it('is left alone while the audio is suspended', async () => {
    ctx.state = 'suspended'
    speed = 0
    await pass(20)
    expect(sinks()).toEqual([])
  })

  it('cannot be opened again in every browser', async () => {
    delete ctx.setSinkId
    speed = 0.5
    await pass(20)
    expect(console.warn).toHaveBeenCalledTimes(1)
  })
})
