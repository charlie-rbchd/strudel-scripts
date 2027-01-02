import type { Controls } from '../shared/controls'
import { database } from '../shared/database'
import { extensions } from '../shared/extensions'
import { choose, cuesOf, downloadAll, wav } from '../shared/files'
import * as strudel from '../shared/strudel'
import type { LoopAnswer } from './loops'
import type { ReelMessage } from './reel'

// The loops that have a name, by loopreel(). They are in IndexedDB, for all patterns, as the takes are.

export interface Reel {
  samples: Float32Array[]
  rate: number
  markers?: number[] // where its splices meet, from 0 to 1
}
const use = database('looper', 'reels')
// the sounds are in another file of ours, when this is the one for the whole mix
const tell = (name: string) => extensions().forEach((x) => x.reelChanged?.(name))
const change = (name: string, fn: (before: Reel | undefined) => Reel | undefined) =>
  use('readwrite', (store) => {
    const request = store.get(name) as IDBRequest<Reel | undefined>
    request.onsuccess = () => {
      const reel = fn(request.result)
      if (reel) store.put(reel, name)
    }
    return () => {
      tell(name)
      return request.result
    }
  })
const saveReel = (name: string, reel: Reel) =>
  change(name, (before) => ({ markers: before?.markers, ...reel })).catch((err) =>
    console.warn(`looper: could not save the reel "${name}":`, err),
  )
const loadReel = (name: string) =>
  use('readonly', (store) => {
    const request = store.get(name) as IDBRequest<Reel | undefined>
    return () => request.result
  })
const names = () =>
  use('readonly', (store) => {
    const request = store.getAllKeys()
    return () => request.result.map(String)
  })

export const interleave = ([left, right]: Float32Array[]) => {
  const both = new Float32Array(2 * left.length)
  for (let i = 0; i < left.length; i++) {
    both[2 * i] = left[i]
    both[2 * i + 1] = right[i]
  }
  return both
}

const RATE = 48000 // of the Morphagene
const MOST = 299 // markers in one of its reels
const atRate = async ({ samples, rate }: Reel) => {
  if (rate === RATE) return samples
  const context = new OfflineAudioContext(2, Math.round((samples[0].length * RATE) / rate), RATE)
  const buffer = new AudioBuffer({ numberOfChannels: 2, length: samples[0].length, sampleRate: rate })
  samples.forEach((data, c) => buffer.copyToChannel(data as Float32Array<ArrayBuffer>, c))
  const source = new AudioBufferSourceNode(context, { buffer, loop: true }) // its end leads to its start
  source.connect(context.destination)
  source.start()
  const result = await context.startRendering()
  return [0, 1].map((c) => result.getChannelData(c))
}
const inOrder = (markers: number[]) =>
  [...new Set(markers.filter((x) => x > 0 && x < 1))].sort((a, b) => a - b).slice(0, MOST)

export const reels = {
  names,
  load: loadReel,
  clear: (name: string) =>
    use('readwrite', (store) => {
      store.delete(name)
      return () => {
        tell(name)
        replace(name, null)
      }
    }),
  // returns those it had, or nothing without a reel of that name
  async setMarkers(name: string, markers: number[]) {
    const before = await change(name, (reel) => reel && { ...reel, markers: inOrder(markers) })
    return before && (before.markers ?? [])
  },
  // as files for the Morphagene, which goes by names from mg1 to mgw
  async exportAll() {
    const files: [name: string, content: Blob][] = []
    for (const name of await names()) {
      const reel = (await loadReel(name))!
      const samples = await atRate(reel)
      const cues = (reel.markers ?? []).map((x) => Math.round(x * samples[0].length))
      files.push([`${name}.wav`, wav([interleave(samples)], { channels: 2, rate: RATE, cues })])
    }
    downloadAll(files)
    return files.length
  },
  // each file is a reel with its name, unless it isn't a sound
  async importFiles() {
    const context = strudel.audioController()?.audioContext
    const files = context ? await choose('audio/*', true) : []
    const [added, left]: string[][] = [[], []]
    for (const file of files) {
      const data = await file.arrayBuffer()
      const markers = inOrder(cuesOf(data)) // before it is decoded, which takes the data away
      const buffer = await context!.decodeAudioData(data).catch(() => null)
      if (!buffer) {
        left.push(file.name)
        continue
      }
      const samples = [0, 1].map((c) => buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)).slice())
      const name = file.name.replace(/\.\w+$/, '')
      added.push(name)
      await saveReel(name, { samples, rate: buffer.sampleRate, markers })
      replace(name, samples)
    }
    return { added, left }
  },
}

// On the node, since it can go on when the prebake is evaluated again
interface Kept {
  name: string | undefined
  set(name: string | undefined, at: number): void
  replace(samples: Float32Array[] | null): void // with what was imported, or nothing
  end(): void
}
type Node = AudioWorkletNode & { reel?: Kept }
// those that play, also in the file for the whole mix
const playing = () => (globalThis.__reels ??= new Set<Kept>())
const replace = (name: string, samples: Float32Array[] | null) =>
  playing().forEach((kept) => kept.name === name && kept.replace(samples))
const createKept = (node: Node): Kept => {
  const post = (message: ReelMessage) => node.port.postMessage(message)
  node.port.addEventListener('message', ({ data }: MessageEvent<LoopAnswer | object>) => {
    if ('reel' in data) void saveReel(data.reel, { samples: data.samples, rate: node.context.sampleRate })
    if ('stopped' in data) kept.name = undefined // the loop is gone, so it is loaded again
  })
  node.port.start()
  // the page may be about to close
  const hide = () => document.visibilityState === 'hidden' && post({ save: true })
  document.addEventListener('visibilitychange', hide)
  let since = 0 // the audio time from which it has its name
  const kept: Kept = {
    name: undefined,
    set(name, at) {
      if (name === kept.name) return
      kept.name = name
      since = at
      post({ reel: name ?? null, at })
      if (name === undefined) return
      loadReel(name).then(
        (reel) => post({ load: name, at, samples: reel?.samples ?? null }),
        // then it isn't saved either, or that would replace what is there
        (err) => console.warn(`looper: could not load the reel "${name}":`, err),
      )
    },
    replace(samples) {
      if (kept.name !== undefined) post({ load: kept.name, at: Math.max(since, node.context.currentTime), samples })
    },
    end() {
      playing().delete(kept)
      document.removeEventListener('visibilitychange', hide)
      post({ save: true })
    },
  }
  playing().add(kept)
  return kept
}
export const reelOf = (node: Node) => node.reel?.name
// so that it is there to be changed
export const saveNow = (node: Node) => node.port.postMessage({ save: true } satisfies ReelMessage)
export const setReel = (node: Node, v: Controls, at: number) => {
  const isNamed = v.looper !== undefined && v.loopreel !== undefined
  const name = isNamed ? [v.loopreel].flat().join(':') : undefined
  if (name !== undefined || node.reel) (node.reel ??= createKept(node)).set(name, at)
}
export const endReel = (node: Node) => {
  node.reel?.end()
  delete node.reel
}

declare global {
  var __reels: Set<Kept> | undefined
}
