import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFeature } from '../../src/feature'
import { installLoops, setByHand, watchLayers } from '../../src/effects/loops'
import { endReel, reels, setReel } from '../../src/effects/reels'
import { extend, extensions } from '../../src/shared/extensions'
import { wav } from '../../src/shared/files'
import { breakStorage, choose, downloads, files, settled, stored, useStorage } from './storage'

const RATE = 48000
const g = globalThis as any

// the grains on a track: what they are told, and what they answer
function createNode() {
  const port = Object.assign(new EventTarget(), {
    start: () => {},
    sent: [] as any[],
    answer: (_: any): object | undefined => undefined,
    postMessage(message: any) {
      port.sent.push(message)
      const data = port.answer(message)
      if (data) queueMicrotask(() => port.tell(data))
    },
    tell: (data: object) => port.dispatchEvent(new MessageEvent('message', { data })),
  })
  return { port, context: { currentTime: 5, sampleRate: RATE, outputLatency: 0.1 } } as any
}
let node: ReturnType<typeof createNode>
let sounds: Record<string, { trigger: any; data: any }>
let played: string[][] // the files that the sampler got
let buffers: Map<string, any>
const undone: (() => void)[] = []

class FakeBuffer {
  numberOfChannels = 2
  sampleRate = RATE
  copyToChannel = vi.fn()
  constructor(readonly length: number) {}
}

useStorage()
const install = async () => {
  installFeature('loops', (rt) => installLoops(rt, (orbit) => (orbit === 1 ? node : undefined)))
  await settled()
}
beforeEach(async () => {
  node = createNode()
  sounds = {}
  played = []
  buffers = new Map()
  g.soundMap = {
    get: () => sounds,
    setKey: (name: string, sound: any) => (sound ? (sounds[name] = sound) : delete sounds[name]),
  }
  g.registerSound = (name: string, trigger: any, data: any) => (sounds[name.toLowerCase()] = { trigger, data })
  g.onTriggerSample = async (_: number, __: object, ___: () => void, urls: string[]) => void played.push(urls)
  g.getSampleBufferSource = async ({ n }: { n: number }, urls: string[]) =>
    buffers.has(urls[n]) || buffers.set(urls[n], new FakeBuffer((files.get(urls[n])!.size - 56) / 8))
  g.getLoadedBuffer = (url: string) => buffers.get(url)
  undone.push(
    extend('test tracks', {
      orbitsOf: (track) => ({ name: track === 1 ? 'pads' : String(track), orbits: [Number(track)] }),
      tracksOn: () => ['pads'],
    }),
  )
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await install()
})
afterEach(async () => {
  endReel(node)
  g.__loopsCleanup()
  undone.splice(0).forEach((undo) => undo())
  await settled()
  for (const name of ['soundMap', 'registerSound', 'onTriggerSample', 'getSampleBufferSource', 'getLoadedBuffer'])
    Reflect.deleteProperty(g, name)
})

const loop = (size: number) => [0, 1].map(() => new Float32Array(size).fill(0.5))
// what the grains do when they save their loop
const save = async (size = 1000) => {
  name('Pads')
  node.port.tell({ reel: 'Pads', samples: loop(size) })
  await settled()
}
const name = (loopreel: unknown, looper: unknown = 1) => setReel(node, { looper, loopreel } as any, 6)
const arm = () => extensions().flatMap((x) => x.arms ?? []).find((a) => a.code === 'KeyL')! // prettier-ignore
const said = () => arm().message!()?.text
const digit = async (n: number, shiftKey = false) => {
  arm().digit!(n, { shiftKey } as KeyboardEvent)
  await settled()
}

describe('a loop with a name', () => {
  it('is saved, and loaded where the name is used', async () => {
    name('Pads')
    await settled()
    expect(node.port.sent).toEqual([
      { reel: 'Pads', at: 6 },
      { load: 'Pads', at: 6, samples: null },
    ])
    await save()
    expect(await loops.reels()).toEqual(['Pads'])
    endReel(node)
    expect(node.port.sent.at(-1)).toEqual({ save: true })
    name('Pads')
    await settled()
    expect(node.port.sent.at(-1).samples[0]).toHaveLength(1000)
  })
  it('is only told about once, until its name changes or the loop is gone', async () => {
    name('Pads')
    name('Pads')
    await settled()
    expect(node.port.sent).toHaveLength(2)
    node.port.tell({ stopped: true })
    name(['a', 2])
    setReel(node, { loopreel: 'Pads' } as any, 6) // without a looper, it has none
    await settled()
    expect(node.port.sent.filter((x: object) => 'reel' in x).map((x: any) => x.reel)).toEqual(['Pads', 'a:2', null])
  })
  it('is saved when the page may close', () => {
    name('Pads')
    const see = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(node.port.sent).toContainEqual({ save: true })
    see.mockRestore()
  })
  it('is not loaded, and not replaced, when the storage fails', async () => {
    breakStorage()
    name('Pads')
    await save()
    expect(node.port.sent).toEqual([{ reel: 'Pads', at: 6 }])
    expect(vi.mocked(console.warn).mock.calls.map(([text]) => text)).toEqual([
      'looper: could not load the reel "Pads":',
      'looper: could not save the reel "Pads":',
    ])
  })
  it('stops when it is cleared', async () => {
    name('Pads')
    await save()
    await loops.clearReel('Pads')
    expect(node.port.sent.at(-1)).toEqual({ load: 'Pads', at: 6, samples: null })
    await settled()
    expect([stored('looper'), Object.keys(sounds)]).toEqual([[], []])
  })
})

describe('the splices of a reel', () => {
  beforeEach(async () => {
    name('Pads')
    await save()
  })
  it('meet at markers, which are in order and only once', async () => {
    await loops.setMarkers('Pads', [0.5, 0, 1, 0.25, 0.5, -1])
    expect([await loops.markers('Pads'), said()]).toEqual([[0.25, 0.5], 'Pads: 3 splices'])
    await save() // keeps them
    expect(await loops.markers('Pads')).toEqual([0.25, 0.5])
    await loops.setMarkers('Pads', [])
    expect(said()).toBe('Pads: 1 splice')
  })
  it('start where you hear the loop, by a key that can be undone', async () => {
    node.port.answer = (message: any) => ('mark' in message ? { marked: 0.5 } : undefined)
    await digit(1, true)
    expect(node.port.sent.at(-1).mark).toBeCloseTo(4.9) // later than what is heard by the latency
    expect(await loops.markers('Pads')).toEqual([0.5])
    const { undo } = extensions().find((x) => x.undo?.())!
    await undo!()!.run!()
    expect([await loops.markers('Pads'), said(), undo!()]).toEqual([[], 'Pads: marker undone', null])
  })
  it('need a reel', async () => {
    await loops.setMarkers('other', [0.5])
    expect(said()).toBe('other: no such reel')
    await digit(2, true)
    expect(said()).toMatch(/^2: only a loop with a name/)
    expect(await loops.markers('other')).toEqual([])
  })
})

describe('the sounds of reels', () => {
  const play = async (sound = 'pads') => {
    await sounds[sound].trigger(0, {})
    return played.at(-1)!
  }
  it('are the whole of it, and each splice', async () => {
    await save()
    expect(sounds.pads.data).toEqual({ type: 'reel', isReel: true })
    expect(sounds.wt_pads.data.tables).toEqual(['Pads'])
    expect(await play()).toHaveLength(1)
    await loops.setMarkers('Pads', [0.25])
    await settled()
    const sizes = (await play()).map((url) => (files.get(url)!.size - 56) / 8)
    expect(sizes).toEqual([1000, 250, 750])
  })
  it('use the same memory for the next version, and let go of another length', async () => {
    vi.useFakeTimers()
    await save()
    const [first] = await play()
    await save()
    const [second] = await play()
    buffers.set(first, new FakeBuffer(1000))
    await save()
    expect([first === second, (await play())[0] === first]).toEqual([false, true])
    expect(buffers.get(first).copyToChannel).toHaveBeenCalledTimes(2)
    await save(500)
    expect([first, second]).not.toContain((await play())[0])
    vi.advanceTimersByTime(10_000)
    expect([files.has(first), files.has(second)]).toEqual([true, false])
    vi.useRealTimers()
  })
  it('are there again when a loop takes the name of one that was cleared', async () => {
    await save()
    await loops.clearReel('Pads')
    await settled()
    expect(Object.keys(sounds)).toEqual([])
    await save()
    expect(Object.keys(sounds)).toEqual(['pads', 'wt_pads'])
  })
  it('leave a sound that has the name already alone', async () => {
    const own = { trigger: vi.fn(), data: { type: 'sample' } }
    sounds.pads = own
    await save()
    await loops.clearReel('Pads')
    await settled()
    expect(sounds).toEqual({ pads: own })
  })
  it('are there from the start, and gone with the prebake', async () => {
    await save()
    sounds = {}
    await install()
    expect(Object.keys(sounds)).toEqual(['pads', 'wt_pads'])
    g.__loopsCleanup()
    expect(sounds).toEqual({})
  })
})

describe('reels as files', () => {
  it('are exported with their markers, and come back', async () => {
    arm().keys!.KeyE({} as KeyboardEvent)
    await settled()
    expect(said()).toBe('no reels to export')
    await save()
    await loops.setMarkers('Pads', [0.25])
    await loops.exportReels()
    expect([downloads, said()]).toEqual([['Pads.wav'], 'reels exported'])

    const buffer = { sampleRate: RATE, numberOfChannels: 1, getChannelData: () => new Float32Array(8).fill(0.1) }
    const decodeAudioData = async ({ byteLength }: ArrayBuffer) => (byteLength ? buffer : Promise.reject())
    g.getSuperdoughAudioController = () => ({ audioContext: { decodeAudioData } })
    const data = await wav([new Float32Array(16)], { channels: 2, rate: RATE, cues: [2] }).arrayBuffer()
    const file = Object.assign(new File([], 'Pads.wav'), { arrayBuffer: async () => data })
    name('Pads')
    const other = Object.assign(new File([], 'notes.txt'), { arrayBuffer: async () => new ArrayBuffer(0) })
    choose(other, file)
    await loops.importReels()
    Reflect.deleteProperty(g, 'getSuperdoughAudioController')
    expect([said(), await loops.markers('Pads')]).toEqual(['reels: Pads, not a sound: notes.txt', [0.25]])
    const reel = (await reels.load('Pads'))!
    expect(reel.samples.map(({ length }) => length)).toEqual([8, 8]) // mono is in both
    expect(node.port.sent.at(-1)).toMatchObject({ load: 'Pads', samples: reel.samples })
  })
})

describe('the layers of a loop', () => {
  it('are taken out by a key', async () => {
    node.port.answer = () => ({ undone: true })
    await digit(1)
    expect([node.port.sent, said()]).toEqual([[{ undo: true }], 'pads: last layer undone'])
    node.port.answer = () => ({ undone: false })
    await digit(1)
    expect(said()).toBe('pads: no layer to undo')
    await digit(0) // no loop on the whole mix
    expect(said()).toBe('master: no layer to undo')
  })
  it('are on the mode line while you record them by hand', () => {
    g.getSuperdoughAudioController = () => ({ nodes: { 1: {} } })
    const status = (isSilent = false) => extensions().find((x) => x.reelChanged)!.status!(() => isSilent)
    watchLayers(node)
    node.port.tell({ layer: { number: 2, start: 4, seconds: 4 } })
    expect(status()).toEqual([]) // it always records
    setByHand(node, { looprecord: 1 } as any)
    expect([status(), status(true)]).toEqual([['layer 2 of pads: 1.5 left'], []])
    node.port.tell({ layer: null })
    expect(status()).toEqual([])
    Reflect.deleteProperty(g, 'getSuperdoughAudioController')
  })
  it('let their button go back when they are over', () => {
    const sendBack = vi.fn()
    undone.push(extend('test knobs', { sendBack }))
    watchLayers(node)
    node.port.tell({ over: true })
    expect(sendBack).not.toHaveBeenCalled()
    setByHand(node, { looprounds: 1 } as any)
    node.port.tell({ over: true })
    expect(sendBack).toHaveBeenCalledWith({ looprounds: 1 }, 'looprecord')
  })
})
