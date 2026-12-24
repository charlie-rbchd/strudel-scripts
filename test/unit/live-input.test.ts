import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { install, useMixer, wait } from './helpers'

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
})

// play a note of s("liveinput"), the way superdough does
const playNote = (time: number, onended?: () => void) => {
  const [, trigger] = vi.mocked(registerSound!).mock.lastCall!
  return trigger(time, {}, onended)
}
const heard = () => (__mixerLive.gain as any).outputs // the notes the microphone goes to

describe('the microphone', () => {
  it('is opened once, however often you start it', async () => {
    await Promise.all([mixer.liveInput.start(), mixer.liveInput.start()])
    await mixer.liveInput.start()
    expect(getUserMedia).toHaveBeenCalledOnce()
    expect(mixer.liveInput.status()).toEqual({ running: true, starting: false })
  })

  it('is recorded without voice processing, from the device you ask for', async () => {
    await mixer.liveInput.start('usb')
    expect(getUserMedia.mock.lastCall![0].audio).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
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
    expect(mixer.liveInput.status()).toEqual({ running: false, starting: false })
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
