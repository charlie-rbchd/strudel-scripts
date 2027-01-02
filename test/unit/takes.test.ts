import { beforeEach, describe, expect, it, vi } from 'vitest'
import { extensions } from '../../src/shared/extensions'
import { evaluate, install, key, press, releaseAlt, tracks, useMixer, wait } from './helpers'
import { breakStorage, choose, downloads, files, settled, stored, useStorage } from './storage'

// what is recorded is silence, and there as soon as it is asked for
const captures = vi.hoisted(() => [] as { channels: number; start: number; end?: number; stop(): void }[])
let isWaiting = false // until stop() is called
vi.mock('../../src/shared/capture', () => ({
  prepareCapture: async () => {},
  capture: (_: unknown, { channels, start, onSamples }: any) => {
    const one = { channels, start, end: undefined as number | undefined, stop: () => {} }
    captures.push(one)
    return {
      stopAt(end: number) {
        one.end ??= end
        onSamples(new Float32Array(100 * channels).fill(1))
        return isWaiting ? new Promise<void>((resolve) => (one.stop = resolve)) : Promise.resolve()
      },
    }
  },
}))

useMixer()
useStorage()
const g = globalThis as any
beforeEach(async () => {
  captures.length = 0
  isWaiting = false
  g.soundMap = { get: () => ({}), setKey: vi.fn() }
  const stream = { active: true, getTracks: () => [], getAudioTracks: () => [{ label: '', getSettings: () => ({}) }] }
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => stream, enumerateDevices: async () => [] },
  })
  install() // as the storage is only there now
  await settled()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

const arm = () => extensions().flatMap((x) => x.arms ?? []).find((a) => a.code === 'KeyT')! // prettier-ignore
const said = () => arm().message!()?.text
const registered = () => vi.mocked(registerSound!).mock.calls.map(([name]) => name).filter((name) => name.startsWith('take')) // prettier-ignore
const file = (name: string) => new File(['sound'], name)

describe('takes', () => {
  it('last as long as they should, and are a sound that stays', async () => {
    await liveInput.recordTake(2, 8)
    const [{ channels, start, end }] = captures
    expect([channels, end! - start]).toEqual([1, 8 / 0.5])
    expect([liveInput.takes(), registered(), said()]).toEqual([[2], ['take2'], 's("take2") is ready'])
    install()
    await settled()
    expect(liveInput.takes()).toEqual([2])
  })
  it('only keep the files of those that are there in memory', async () => {
    const before = files.size
    const kept = () => files.size - before
    await liveInput.recordTake(1)
    await liveInput.recordTake(2)
    await liveInput.recordTake(1)
    expect(kept()).toBe(2)
    await liveInput.undoTake()
    expect(kept()).toBe(2)
    await liveInput.clearTake(1)
    expect(kept()).toBe(1)
    install()
    await settled()
    expect([liveInput.takes(), kept()]).toEqual([[2], 1])
  })
  it('only go from 1 to 9', async () => {
    for (const n of [0, 10, 1.5]) await liveInput.recordTake(n)
    expect(captures).toEqual([])
    expect(console.warn).toHaveBeenCalledTimes(3)
  })
  it('have a length from 1 to 64 cycles', () => {
    liveInput.setTakeLen(1000)
    expect(arm().hint!()!.keys).toContainEqual(['- =', '64 cycles'])
    liveInput.setTakeLen(NaN)
    expect(arm().hint!()!.keys).toContainEqual(['- =', '1 cycle'])
    key('keydown', 'KeyT')
    for (const code of ['Equal', 'Equal', 'Minus']) press(code)
    expect(arm().hint!()!.keys).toContainEqual(['- =', '2 cycles'])
    key('keyup', 'KeyT')
    expect(JSON.parse(localStorage.getItem('live-input')!).takeLen).toBe(2)
  })
  it('are canceled by the same number, and make way for another one', async () => {
    isWaiting = true
    void liveInput.recordTake(1)
    await settled()
    void liveInput.recordTake(1)
    expect(said()).toBe('take 1 canceled')
    captures[0].stop()
    await settled()
    void liveInput.recordTake(1)
    await settled()
    void liveInput.recordTake(2)
    await settled()
    captures.forEach(({ stop }) => stop())
    await settled()
    expect(liveInput.takes()).toEqual([2])
  })
  it.each([
    ['the input is turned off', () => liveInput.stop()],
    ['the prebake is evaluated again', () => install()],
  ])('are canceled when %s', async (_, end) => {
    isWaiting = true
    void liveInput.recordTake(1)
    await settled()
    end()
    captures[0].stop()
    await settled()
    expect([registered(), stored('live-input')]).toEqual([[], []])
  })
  it('say so when they could not be recorded', async () => {
    Object.assign(navigator.mediaDevices, { getUserMedia: async () => Promise.reject(new Error('refused')) })
    await liveInput.recordTake(1)
    expect([said(), liveInput.takes()]).toEqual(['could not record, see the console', []])
  })
  it('are not recorded from a track while nothing plays', async () => {
    evaluate(tracks('a', 'b'))
    mixer.solo('a')
    await liveInput.recordTake(1)
    expect([said(), captures]).toEqual(['could not record, see the console', []])
  })
  it('still work without storage', async () => {
    breakStorage()
    await liveInput.recordTake(1)
    expect(liveInput.takes()).toEqual([1])
    expect(vi.mocked(console.warn).mock.lastCall![0]).toMatch(/until you reload the page/)
  })
})

describe('clearing takes', () => {
  beforeEach(async () => {
    for (const n of [1, 2, 3]) await liveInput.recordTake(n)
  })
  const keys = async (...codes: string[]) => {
    codes.forEach((code) => press(code))
    await settled()
    return liveInput.takes()
  }
  it('takes one, or all of them with the key twice', async () => {
    expect(await keys('KeyT', 'Delete', 'Digit2')).toEqual([1, 3])
    expect([said(), g.soundMap.setKey.mock.calls]).toEqual(['take 2 cleared', [['take2', undefined]]])
    expect(await keys('Delete', 'Delete')).toEqual([])
    expect([said(), stored('live-input')]).toEqual(['all takes cleared', []])
    expect(await keys('Delete', 'Delete')).toEqual([])
    expect(said()).toBe('no take to clear')
  })
  it('takes one from code, too', async () => {
    await liveInput.clearTake(2)
    expect(liveInput.takes()).toEqual([1, 3])
  })
  it("doesn't when another key comes in between, or alt is let go", async () => {
    // prettier-ignore
    press('KeyT')
    press('Delete')
    expect(arm().hint!()!.title).toBe('CLEAR')
    press('KeyG')
    expect(arm().hint!()!.title).toBe('TAKE')
    press('Delete')
    releaseAlt()
    expect(arm().hint!()!.title).toBe('TAKE')
    expect(liveInput.takes()).toEqual([1, 2, 3])
  })
  it.each([
    ['the key', () => press('KeyZ')],
    ['code', () => liveInput.undoTake()],
  ])('can be undone with %s, once', async (_, undo) => {
    wait(20)
    await liveInput.clearTakes()
    await undo()
    await settled()
    expect([liveInput.takes(), said()]).toEqual([[1, 2, 3], 'take 1 is back, take 2 is back, take 3 is back'])
    await undo()
    await settled()
    expect(liveInput.takes()).toEqual([1, 2, 3])
  })
})

describe('the files of takes', () => {
  it('go where their name says, and others where there is room', async () => {
    choose(file('Take3.wav'), file('voice.mp3'), file('take12.wav'), file('hum.ogg'))
    press('KeyT')
    press('KeyI')
    await settled()
    expect(liveInput.takes()).toEqual([1, 2, 3, 4])
    press('KeyE')
    wait(1000)
    expect(downloads.sort()).toEqual(['take1.mp3', 'take2.wav', 'take3.wav', 'take4.ogg'])
  })
  it('are left out when all nine are taken', async () => {
    choose(...Array.from({ length: 11 }, (_, i) => file(`voice ${i}.wav`)))
    await liveInput.importTakes()
    expect(liveInput.takes()).toHaveLength(9)
    expect(said()).toMatch(/^ready: s\("take1"\).*, no room for 2 of the files$/)
  })
  it('have nothing to export without takes', () => {
    liveInput.exportTakes()
    expect([said(), downloads]).toEqual(['no takes to export', []])
  })
})
