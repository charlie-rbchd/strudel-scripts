import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRecorder, type Recorder } from '../../src/mixer/recorder'
import { createSafe, KEEP } from '../../src/mixer/recording-store'
import { breakStorage, downloads, files, settled, stored, useStorage } from './storage'

const RATE = 100
let hear: (samples: Float32Array) => void // what the output plays
let prepare: () => Promise<void>
vi.mock('../../src/shared/capture', () => ({
  prepareCapture: () => prepare(),
  capture: (_: unknown, { onSamples }: any) => {
    hear = onSamples
    return { stopAt: async () => {} }
  },
}))

useStorage()
const g = globalThis as any
let context: { currentTime: number; sampleRate: number }
let output: { connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }
let recorder: Recorder
let mixer: any
let cleanups: (() => void)[]
const install = async () => {
  cleanups = []
  mixer = {}
  const rt = { reinstalling: false, onCleanup: (fn: () => void) => cleanups.push(fn), listen: () => {} }
  recorder = createRecorder({ rt, mixer })
  await settled()
}
const uninstall = async () => {
  cleanups.splice(0).forEach((fn) => fn())
  await settled()
}
beforeEach(async () => {
  vi.useFakeTimers()
  prepare = async () => {}
  context = { currentTime: 0, sampleRate: RATE }
  output = { connect: vi.fn(), disconnect: vi.fn() }
  g.GainNode = class {}
  g.getSuperdoughAudioController = () => ({ audioContext: context, output: { destinationGain: output } })
  await install()
})
afterEach(async () => {
  await uninstall()
  vi.useRealTimers()
  for (const name of ['GainNode', 'getSuperdoughAudioController']) Reflect.deleteProperty(g, name)
})
const seconds = (n: number) => new Float32Array(2 * RATE * n).fill(0.5)
const record = async (...parts: number[]) => {
  mixer.toggleRecording()
  await settled()
  for (const n of parts) {
    hear(seconds(n))
    context.currentTime += n
    await settled()
  }
}
const text = () => (recorder.status()[0] as { text: string } | undefined)?.text
const said = () => recorder.message()?.text
const size = () => [...files.values()].at(-1)!.size // of the last file, with a header of 56 bytes
const bytes = (n: number) => 56 + 8 * RATE * n

describe('a recording', () => {
  it('is one file with all of it, and its parts go a while after that', async () => {
    await record(3, 3, 1)
    expect([text(), stored('mixer-recording').length]).toEqual(['rec 0:07', 2])
    mixer.toggleRecording()
    await settled()
    expect([said(), text(), size()]).toEqual(['recording saved', undefined, bytes(7)])
    expect(downloads).toEqual([expect.stringMatching(/^recording-\d{4}-\d\d-\d\d\.wav$/)])
    vi.advanceTimersByTime(KEEP)
    await settled()
    expect(stored('mixer-recording')).toEqual([])
  })
  it('is saved from memory without storage', async () => {
    breakStorage()
    await record(3, 3)
    mixer.toggleRecording()
    await settled()
    expect(size()).toBe(bytes(6))
  })
  it('follows the output when Strudel makes a new one', async () => {
    await record(1)
    const before = output
    output = { connect: vi.fn(), disconnect: vi.fn() }
    vi.advanceTimersByTime(15)
    expect(output.connect).toHaveBeenCalledWith(before.connect.mock.calls[0][0])
  })
  it('shows its hours once it has them', async () => {
    await record()
    context.currentTime = 3725
    expect(text()).toBe('rec 1:02:05')
  })
  it('can be stopped before it has started, which saves nothing', async () => {
    let go = () => {}
    prepare = () => new Promise((resolve) => (go = resolve))
    mixer.toggleRecording()
    mixer.toggleRecording()
    go()
    await settled()
    expect([downloads, text()]).toEqual([[], undefined])
  })
  it('says so when it is not possible', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    prepare = async () => Promise.reject(new Error('no worklets'))
    await record()
    expect([said(), text()]).toEqual(['could not record, see the console', undefined])
  })
  it('is saved when the prebake is evaluated again', async () => {
    await record(1)
    await uninstall()
    expect(downloads).toHaveLength(1)
  })
})

describe('deleting a recording', () => {
  it('saves nothing, until you undo that', async () => {
    await record(3)
    mixer.deleteRecording()
    await settled()
    expect([said(), downloads]).toEqual(['recording deleted', []])
    recorder.undo()!.run()
    expect([said(), size()]).toEqual(['recording saved', bytes(3)])
    expect(recorder.undo()).toBeNull()
  })
  it('can only be undone while its sound is there', async () => {
    await record(3)
    mixer.deleteRecording()
    await settled()
    vi.advanceTimersByTime(KEEP)
    recorder.undo()!.run()
    expect([said(), downloads]).toEqual(['the recording is gone', []])
  })
  it('needs one', () => {
    mixer.deleteRecording()
    expect(said()).toBe('no recording to delete')
  })
})

describe('a recording that was cut short', () => {
  const crash = async (n: number) => {
    createSafe(RATE, 2).add(seconds(n)) // never finished
    await settled()
    vi.advanceTimersByTime(1) // the next one has another number
  }
  it('is there when the page is back, and the key saves it', async () => {
    await crash(4)
    await install()
    expect(text()).toBe('rec 0:04 cut short, alt+c saves it')
    recorder.press()
    recorder.release()
    await settled()
    expect([size(), text()]).toEqual([bytes(4), undefined])
  })
  it('is the latest of several, and not one that was saved', async () => {
    await crash(2)
    await crash(5)
    await install()
    mixer.toggleRecording()
    await settled()
    expect(size()).toBe(bytes(5))
    await install() // before its parts are gone
    expect(text()).toBe('rec 0:02 cut short, alt+c saves it')
  })
  it('is left alone while another tab records it', async () => {
    await crash(4)
    const id = (stored('mixer-recording')[0][0] as number[])[0]
    const held = [{ name: `mixer-recording-${id}` }]
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: async () => {}, query: async () => ({ held }) },
    })
    await install()
    expect(text()).toBeUndefined()
    Reflect.deleteProperty(navigator, 'locks')
  })
})
