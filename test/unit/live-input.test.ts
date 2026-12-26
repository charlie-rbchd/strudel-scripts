import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { install, state, useMixer, wait } from './helpers'

useMixer()

let streams: { active: boolean; getTracks: () => { stop(): void }[] }[] // every stream the page got
const getUserMedia = vi.fn()

beforeEach(() => {
  streams = []
  getUserMedia.mockReset().mockImplementation(async () => {
    const stream = { active: true, getTracks: () => [{ stop: () => (stream.active = false) }] }
    streams.push(stream)
    return stream
  })
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
})
afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaDevices')
  Reflect.deleteProperty(navigator, 'permissions')
})

const setPermission = (state: PermissionState) =>
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state }) },
  })
// load the page again: only what is in storage is left
const reload = async () => {
  __mixerCleanup!()
  for (const name of ['__mixerCleanup', '__mixerState', '__mixerLive']) Reflect.deleteProperty(globalThis, name)
  install()
  await vi.advanceTimersByTimeAsync(0)
}

// play a note of s("liveinput"), the way superdough does
const playNote = (time: number, onended?: () => void, value = {}) => {
  const [, trigger] = vi.mocked(registerSound!).mock.lastCall!
  return trigger(time, value, onended) as Strudel.SoundHandle | undefined
}
const heard = () => (__mixerLive.gain as any).outputs // the notes the microphone goes to

describe('the microphone', () => {
  it('is opened once, however often you start it', async () => {
    await Promise.all([mixer.liveInput.start(), mixer.liveInput.start()])
    await mixer.liveInput.start()
    expect(getUserMedia).toHaveBeenCalledOnce()
    expect(mixer.liveInput.status()).toEqual({ running: true, starting: false, boost: 0 })
  })

  it('is recorded without voice processing, from the device you ask for', async () => {
    await mixer.liveInput.start('usb')
    expect(getUserMedia.mock.lastCall![0].audio).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      latency: 0,
      deviceId: { exact: 'usb' },
    })
  })

  it('is closed when you switch to another device', async () => {
    await mixer.liveInput.start()
    await mixer.liveInput.start('usb')
    expect(streams.map((s) => s.active)).toEqual([false, true])
  })

  it('can be started again after it was refused', async () => {
    getUserMedia.mockRejectedValueOnce(new Error('refused'))
    await expect(mixer.liveInput.start()).rejects.toThrow('refused')
    expect(mixer.liveInput.status()).toEqual({ running: false, starting: false, boost: 0 })
    await mixer.liveInput.start()
    expect(mixer.liveInput.status().running).toBe(true)
  })

  it('is closed by a real teardown, not by a re-install', async () => {
    await mixer.liveInput.start()
    install()
    expect(streams[0].active).toBe(true)
    __mixerCleanup!()
    expect(streams[0].active).toBe(false)
  })
})

describe('on or off', () => {
  beforeEach(() => setPermission('granted'))

  it('is off until you turn it on, even with permission', async () => {
    await reload()
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('is remembered when the page is loaded again', async () => {
    await mixer.liveInput.start()
    await reload()
    expect(mixer.liveInput.status().running).toBe(true)
    mixer.liveInput.stop()
    await reload()
    expect(mixer.liveInput.status().running).toBe(false)
  })

  it('never prompts by itself, even when it was left on', async () => {
    await mixer.liveInput.start()
    setPermission('prompt')
    await reload()
    expect(getUserMedia).toHaveBeenCalledOnce() // only the first start
  })

  it('stays off when the prebake is evaluated again', async () => {
    await mixer.liveInput.start()
    mixer.liveInput.toggle()
    install()
    await vi.advanceTimersByTimeAsync(0)
    expect(mixer.liveInput.status().running).toBe(false)
  })

  it('stays on when the page closes, and off when the microphone was refused', async () => {
    getUserMedia.mockRejectedValueOnce(new Error('refused'))
    await expect(mixer.liveInput.start()).rejects.toThrow('refused')
    expect(state().mic).toBe(false)
    await mixer.liveInput.start()
    __mixerCleanup!()
    expect(state().mic).toBe(true)
  })
})

describe('the boost', () => {
  const level = () => __mixerLive.gain!.gain.value

  it('is in dB, up or down, within limits', async () => {
    await mixer.liveInput.start()
    expect(level()).toBe(1)
    mixer.liveInput.setBoost(20)
    expect(level()).toBeCloseTo(10)
    mixer.liveInput.setBoost(-20)
    expect(level()).toBeCloseTo(0.1)
    mixer.liveInput.setBoost(400)
    expect(mixer.liveInput.status().boost).toBe(40)
  })

  it('can be set while the microphone is off, and is remembered', async () => {
    mixer.liveInput.setBoost(6)
    await reload()
    await mixer.liveInput.start()
    expect(level()).toBeCloseTo(2, 1)
  })

  it('ignores what is not a number', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    mixer.liveInput.setBoost('loud' as unknown as number)
    expect(mixer.liveInput.status().boost).toBe(0)
    expect(console.warn).toHaveBeenCalledOnce()
  })
})

describe('notes', () => {
  it('are silent while the microphone is off', () => {
    expect(playNote(0)).toBeUndefined()
  })

  it('take over from each other', async () => {
    await mixer.liveInput.start()
    const ended = vi.fn()
    const first = playNote(0, ended)!
    const second = playNote(1)!
    expect(heard()).toEqual([first.node, second.node])
    wait(1000) // the second one starts
    expect(ended).not.toHaveBeenCalled()
    wait(100) // the first one has faded out
    expect(ended).toHaveBeenCalledOnce()
    expect(heard()).toEqual([second.node])
  })

  it('sound together in a chord, and until the next one', async () => {
    await mixer.liveInput.start()
    const chord = [playNote(0)!, playNote(0)!]
    const next = playNote(1)!
    wait(900)
    expect(heard()).toEqual([...chord, next].map((note) => note.node))
    wait(200)
    expect(heard()).toEqual([next.node])
  })

  it('leave those of other orbits alone', async () => {
    await mixer.liveInput.start()
    const notes = [playNote(0, undefined, { orbit: 1 })!, playNote(1, undefined, { orbit: 2 })!]
    wait(1100)
    expect(heard()).toEqual(notes.map((note) => note.node))
  })

  it('end when superdough stops them', async () => {
    await mixer.liveInput.start()
    const ended = vi.fn()
    playNote(0, ended)!.stop(0.5)
    wait(600)
    expect(ended).toHaveBeenCalledOnce()
    expect(heard()).toEqual([])
  })

  it('are not made longer by the note after them', async () => {
    await mixer.liveInput.start()
    const ended = vi.fn()
    playNote(0, ended)!.stop(0.5)
    playNote(2)
    wait(600)
    expect(ended).toHaveBeenCalledOnce()
  })
})
