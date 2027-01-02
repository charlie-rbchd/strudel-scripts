import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRecorder, type Recorder } from '../../src/mixer/recorder'
import { createSafe, KEEP } from '../../src/mixer/recording-store'
import { breakStorage, downloads, files, settled, stored, useStorage } from './storage'

const RATE = 100
let hear: (samples: Float32Array) => void // what the output plays
let heard: { start: number; hear: (samples: Float32Array) => void }[] // that, and then each track
let prepare: () => Promise<void>
vi.mock('../../src/shared/capture', () => ({
  prepareCapture: () => prepare(),
  capture: (_: unknown, { start, onSamples }: any) => {
    heard.push({ start, hear: onSamples })
    hear = heard[0].hear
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
let orbits: Record<number, { output: typeof output }>
let tracks: Record<number, string[]> // on each orbit
const install = async () => {
  cleanups = []
  mixer = {}
  const rt = { reinstalling: false, onCleanup: (fn: () => void) => cleanups.push(fn), listen: () => {} }
  recorder = createRecorder({ rt, mixer, audio: { tracksOn: (orbit: number) => tracks[orbit] ?? [] } as any })
  await settled()
}
const uninstall = async () => {
  cleanups.splice(0).forEach((fn) => fn())
  await settled()
}
beforeEach(async () => {
  vi.useFakeTimers()
  prepare = async () => {}
  orbits = {}
  tracks = {}
  context = { currentTime: 0, sampleRate: RATE }
  output = { connect: vi.fn(), disconnect: vi.fn() }
  g.GainNode = class {}
  g.getSuperdoughAudioController = () => ({ audioContext: context, nodes: orbits, output: { destinationGain: output } })
  await install()
})
afterEach(async () => {
  await uninstall()
  vi.useRealTimers()
  for (const name of ['GainNode', 'getSuperdoughAudioController']) Reflect.deleteProperty(g, name)
})
const seconds = (n: number) => new Float32Array(2 * RATE * n).fill(0.5)
const start = async (withTracks = false) => {
  heard = []
  mixer.toggleRecording(withTracks)
  await settled()
  if (heard.length) context.currentTime = heard[0].start // a moment after the key
}
const record = async (...parts: number[]) => {
  await start()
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
    context.currentTime += 3725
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

describe('a recording with its tracks', () => {
  const orbit = (n: number, ...names: string[]) => {
    orbits[n] = { output: { connect: vi.fn(), disconnect: vi.fn() } }
    tracks[n] = names
    vi.advanceTimersByTime(15)
  }
  const pass = async (n: number, ...playing: number[]) => {
    for (const [i, one] of heard.entries()) one.hear(playing.includes(i) ? seconds(n) : new Float32Array(2 * RATE * n))
    context.currentTime += n
    await settled()
  }
  const stop = async () => {
    mixer.toggleRecording()
    await settled()
    vi.advanceTimersByTime(1000)
    const sizes = [...files.values()].slice(-downloads.length).map((file) => file.size)
    return downloads.map((name, i) => [name.replace(/^recording-[\d-]+|\.wav$/g, '').trim(), sizes[i]])
  }

  it('has a file for each that played, all as long as the mix', async () => {
    orbit(1, 'bass')
    orbit(2, 'silent')
    await start(true)
    await pass(3, 0, 1)
    orbit(3, 'a/b')
    expect(heard[3].start).toBe(heard[0].start + 3)
    await pass(1, 0)
    await pass(2, 0, 3)
    expect(text()).toBe('rec tracks 0:06')
    expect(await stop()).toEqual([
      ['', bytes(6)],
      ['bass', bytes(6)],
      ['a-b', bytes(6)],
    ])
    expect(said()).toBe('recording saved, and 2 tracks')
    vi.advanceTimersByTime(KEEP)
    await settled()
    expect(stored('mixer-recording')).toEqual([])
  })
  it('follows a track to another orbit, and gives its orbit to the next one', async () => {
    orbit(1, 'a')
    await start(true)
    const [first, tap] = [orbits[1].output, orbits[1].output.connect.mock.calls[0][0]]
    tracks[1] = []
    vi.advanceTimersByTime(15) // it is gone, but may still ring
    expect(first.disconnect).not.toHaveBeenCalled()
    tracks[1] = ['b']
    orbit(2, 'a')
    expect(first.disconnect).toHaveBeenCalledWith(tap)
    expect(orbits[2].output.connect).toHaveBeenCalledWith(tap)
    await pass(3, 0, 1, 2)
    expect((await stop()).map(([name]) => name)).toEqual(['', 'a', 'b'])
  })
  it('has one file for tracks that share an orbit', async () => {
    orbit(1, 'a', 'b')
    await start(true)
    await pass(3, 0, 1)
    expect((await stop()).map(([name]) => name)).toEqual(['', 'a + b'])
  })
  it('only has the mix without shift', async () => {
    orbit(1, 'a')
    await record(3)
    expect(heard).toHaveLength(1)
    expect(text()).toBe('rec 0:03')
  })
  it('is all there after a crash, and can be deleted and brought back', async () => {
    const safe = createSafe(RATE, 2)
    const [mix, bass] = [safe.tape(), safe.tape(new Set(['bass']), RATE)]
    for (const keep of [mix, bass]) keep(seconds(3)) // and then the page is gone
    await settled()
    await install()
    expect(text()).toBe('rec tracks 0:03 cut short, alt+c saves it')
    mixer.deleteRecording()
    await settled()
    recorder.undo()!.run()
    vi.advanceTimersByTime(5000)
    expect(downloads).toHaveLength(2)
    expect(size()).toBe(bytes(4)) // with the second before it was there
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
    createSafe(RATE, 2).tape()(seconds(n)) // never finished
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
