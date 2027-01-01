import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFeature } from '../../src/feature'
import { installLiveInput } from '../../src/live-input'
import { evaluate, install, key, dock, press, tracks, useMixer, wait } from './helpers'

useMixer()

let streams: { active: boolean }[] // every stream the page got
let devices: { kind: string; deviceId: string; label: string }[]
const getUserMedia = vi.fn()

beforeEach(() => {
  streams = []
  devices = [
    { kind: 'audioinput', deviceId: 'default', label: 'Default - Built-in' },
    { kind: 'audioinput', deviceId: 'usb', label: 'USB' },
  ]
  getUserMedia.mockReset().mockImplementation(async ({ audio }) => {
    const id = audio.deviceId?.exact ?? 'default'
    const device = devices.find((d) => d.deviceId === id)
    if (!device) throw new Error('no such device')
    const tracks = [{ label: device.label, stop: () => (stream.active = false), getSettings: () => ({}) }]
    const stream = { active: true, getTracks: () => tracks, getAudioTracks: () => tracks }
    streams.push(stream)
    return stream
  })
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia, enumerateDevices: async () => devices },
  })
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
  __liveInputCleanup!()
  for (const name of ['__mixerCleanup', '__mixerState', '__liveInputCleanup']) Reflect.deleteProperty(globalThis, name)
  install()
  await vi.advanceTimersByTimeAsync(0)
}

// play a note of s("liveinput"), the way superdough does
const playNote = (time: number, onended?: () => void, value = {}) => {
  const [, trigger] = vi.mocked(registerSound!).mock.lastCall!
  return trigger(time, value, onended) as Strudel.SoundHandle | undefined
}
const heard = () => (__liveInput.gain as any).outputs // the notes the microphone goes to

describe('the microphone', () => {
  it('is opened once, however often you start it', async () => {
    await Promise.all([liveInput.start(), liveInput.start()])
    await liveInput.start()
    expect(getUserMedia).toHaveBeenCalledOnce()
    expect(liveInput.status()).toMatchObject({ running: true, starting: false, boost: 0 })
  })

  it('is recorded without voice processing, from the device you ask for', async () => {
    await liveInput.start('usb')
    expect(getUserMedia.mock.lastCall![0].audio).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      latency: 0,
      deviceId: { exact: 'usb' },
    })
  })

  it('is closed when you switch to another device', async () => {
    await liveInput.start()
    await liveInput.start('usb')
    expect(streams.map((s) => s.active)).toEqual([false, true])
  })

  it('can be started again after it was refused', async () => {
    getUserMedia.mockRejectedValueOnce(new Error('refused'))
    await expect(liveInput.start()).rejects.toThrow('refused')
    expect(liveInput.status()).toMatchObject({ running: false, starting: false, boost: 0 })
    await liveInput.start()
    expect(liveInput.status().running).toBe(true)
  })

  it('is closed by a real teardown, not by a re-install', async () => {
    await liveInput.start()
    install()
    expect(streams[0].active).toBe(true)
    __liveInputCleanup!()
    expect(streams[0].active).toBe(false)
  })
})

describe('the device', () => {
  const asked = () => getUserMedia.mock.calls.map(([{ audio }]) => audio.deviceId?.exact)
  beforeEach(() => setPermission('granted'))

  it('is remembered, also when the page is loaded again', async () => {
    await liveInput.start('usb')
    liveInput.stop()
    await liveInput.start()
    await reload()
    expect(asked()).toEqual(['usb', 'usb', 'usb'])
  })

  it('is forgotten when you go back to the default one', async () => {
    await liveInput.start('usb')
    await liveInput.start('default')
    await reload()
    expect(asked()).toEqual(['usb', undefined, undefined])
  })

  it('is found by its name when it has another id', async () => {
    await liveInput.start('usb')
    devices[1].deviceId = 'usb2'
    await reload()
    expect(asked()).toEqual(['usb', 'usb2'])
  })

  it('is the default one while the one you chose is not there', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await liveInput.start('usb')
    const [usb] = devices.splice(1)
    await reload()
    expect(liveInput.status().running).toBe(true)
    expect(warn.mock.calls.flat().join()).toContain('"USB" is not there')
    devices.push(usb)
    await reload()
    expect(asked()).toEqual(['usb', undefined, 'usb'])
  })

  it('is found once there is permission to see the names', async () => {
    await liveInput.start('usb')
    liveInput.stop()
    const named = devices
    devices = named.map((d) => ({ ...d, label: '' }))
    getUserMedia.mockImplementationOnce(async (constraints) => {
      devices = named
      return getUserMedia.getMockImplementation()!(constraints)
    })
    await liveInput.start()
    expect(asked()).toEqual(['usb', undefined, 'usb'])
    expect(streams.map((s) => s.active)).toEqual([false, false, true])
  })

  it('is not replaced by another when you ask for one that is not there', async () => {
    await expect(liveInput.start('gone')).rejects.toThrow('no such device')
    await liveInput.start()
    expect(asked()).toEqual(['gone', undefined])
  })
})

describe('on or off', () => {
  beforeEach(() => setPermission('granted'))

  it('is off until you turn it on, even with permission', async () => {
    await reload()
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('is remembered when the page is loaded again', async () => {
    await liveInput.start()
    await reload()
    expect(liveInput.status().running).toBe(true)
    liveInput.stop()
    await reload()
    expect(liveInput.status().running).toBe(false)
  })

  it('never prompts by itself, even when it was left on', async () => {
    await liveInput.start()
    setPermission('prompt')
    await reload()
    expect(getUserMedia).toHaveBeenCalledOnce() // only the first start
  })

  it('stays off when the prebake is evaluated again', async () => {
    await liveInput.start()
    liveInput.toggle()
    install()
    await vi.advanceTimersByTimeAsync(0)
    expect(liveInput.status().running).toBe(false)
  })

  it('stays on when the page closes, and off when the microphone was refused', async () => {
    getUserMedia.mockRejectedValueOnce(new Error('refused'))
    await expect(liveInput.start()).rejects.toThrow('refused')
    const stored = () => JSON.parse(localStorage.getItem('live-input') ?? 'null')
    expect(stored()?.on).toBeFalsy()
    await liveInput.start()
    __liveInputCleanup!()
    expect(stored().on).toBe(true)
  })
})

describe('with the mixer', () => {
  const line = () => dock().mode.textContent!.replace(/\s+/g, ' ')

  it('shows on the mode line while it runs, and has a key', async () => {
    expect(line()).not.toContain('mic')
    press('KeyM')
    await vi.advanceTimersByTimeAsync(0)
    expect(line()).toContain('● mic')
    press('KeyM')
    expect(line()).not.toContain('mic')
    key('keydown', 'Slash')
    expect(dock().help.textContent).toContain('toggle live input')
  })

  it('stops with a click on the mode line', async () => {
    press('KeyM')
    await vi.advanceTimersByTimeAsync(0)
    const mic = dock().mode.querySelector('[data-stop]')!
    mic.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    expect(liveInput.status().running).toBe(false)
    expect(line()).not.toContain('mic')
    mic.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) // too late
    expect(liveInput.status().running).toBe(false)
  })

  it('leaves nothing behind in it', () => {
    evaluate(tracks('a'))
    __liveInputCleanup!()
    key('keydown', 'Slash')
    expect(dock().help.textContent).not.toContain('live input')
    expect(key('keydown', 'KeyM').defaultPrevented).toBe(false)
    expect(mixer.diag()).not.toHaveProperty('inputLatency')
    install()
  })

  it('takes over the settings that the mixer had up to 1.1', async () => {
    setPermission('granted')
    localStorage.setItem('mixer-prefs', JSON.stringify({ mode: 'momentary', mic: true, micBoost: 6 }))
    await reload()
    expect(liveInput.status()).toMatchObject({ running: true, boost: 6 })
  })
})

describe('without the mixer', () => {
  it('works by itself', async () => {
    __mixerCleanup!()
    Reflect.deleteProperty(globalThis, 'mixer')
    installFeature('liveInput', installLiveInput)
    await liveInput.start()
    expect(liveInput.status().running).toBe(true)
    expect(playNote(0)).toBeDefined()
    install()
  })
})

describe('the boost', () => {
  const level = () => __liveInput.gain!.gain.value

  it('is in dB, up or down, within limits', async () => {
    await liveInput.start()
    expect(level()).toBe(1)
    liveInput.setBoost(20)
    expect(level()).toBeCloseTo(10)
    liveInput.setBoost(-20)
    expect(level()).toBeCloseTo(0.1)
    liveInput.setBoost(400)
    expect(liveInput.status().boost).toBe(40)
  })

  it('can be set while the microphone is off, and is remembered', async () => {
    liveInput.setBoost(6)
    await reload()
    await liveInput.start()
    expect(level()).toBeCloseTo(2, 1)
  })

  it('ignores what is not a number', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    liveInput.setBoost('loud' as unknown as number)
    expect(liveInput.status().boost).toBe(0)
    expect(console.warn).toHaveBeenCalledOnce()
  })
})

describe('the gate', () => {
  it('is off until you set it, within limits, and is remembered', async () => {
    expect(liveInput.status().gate).toBe(-100)
    liveInput.setGate(-45)
    await reload()
    expect(liveInput.status().gate).toBe(-45)
    liveInput.setGate(-400)
    expect(liveInput.status().gate).toBe(-100)
    liveInput.setGate(10)
    expect(liveInput.status().gate).toBe(0)
  })

  it('ignores what is not a number', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    liveInput.setGate('quiet' as unknown as number)
    expect(liveInput.status().gate).toBe(-100)
    expect(console.warn).toHaveBeenCalledOnce()
  })
})

describe('notes', () => {
  it('are silent while the microphone is off', () => {
    expect(playNote(0)).toBeUndefined()
  })

  it('take over from each other', async () => {
    await liveInput.start()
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
    await liveInput.start()
    const chord = [playNote(0)!, playNote(0)!]
    const next = playNote(1)!
    wait(900)
    expect(heard()).toEqual([...chord, next].map((note) => note.node))
    wait(200)
    expect(heard()).toEqual([next.node])
  })

  it('leave those of other orbits alone', async () => {
    await liveInput.start()
    const notes = [playNote(0, undefined, { orbit: 1 })!, playNote(1, undefined, { orbit: 2 })!]
    wait(1100)
    expect(heard()).toEqual(notes.map((note) => note.node))
  })

  it('end when superdough stops them', async () => {
    await liveInput.start()
    const ended = vi.fn()
    playNote(0, ended)!.stop(0.5)
    wait(600)
    expect(ended).toHaveBeenCalledOnce()
    expect(heard()).toEqual([])
  })

  it('are not made longer by the note after them', async () => {
    await liveInput.start()
    const ended = vi.fn()
    playNote(0, ended)!.stop(0.5)
    playNote(2)
    wait(600)
    expect(ended).toHaveBeenCalledOnce()
  })
})
