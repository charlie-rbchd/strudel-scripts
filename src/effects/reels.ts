import type { Controls } from '../shared/controls'
import { database } from '../shared/database'
import { extensions } from '../shared/extensions'
import { choose, download, wav } from '../shared/files'
import * as strudel from '../shared/strudel'
import type { LoopAnswer } from './loops'
import type { ReelMessage } from './reel'

// The loops that have a name, by loopreel(). They are in IndexedDB, for all patterns, as the takes are.

export interface Reel {
  samples: Float32Array[]
  rate: number
}
const use = database('looper', 'reels')
// the sounds are in another file of ours, when this is the one for the whole mix
const tell = (name: string) => extensions().forEach((x) => x.reelChanged?.(name))
const saveReel = (name: string, reel: Reel) =>
  use('readwrite', (store) => {
    store.put(reel, name)
    return () => tell(name)
  }).catch((err) => console.warn(`looper: could not save the reel "${name}":`, err))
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

export const interleave = (samples: Float32Array[]) =>
  new Float32Array(2 * samples[0].length).map((_, i) => samples[i % 2][i >> 1])

export const reels = {
  names,
  load: loadReel,
  clear: (name: string) =>
    use('readwrite', (store) => {
      store.delete(name)
      return () => tell(name)
    }),
  async exportAll() {
    const all = await names()
    for (const name of all) {
      const { samples, rate } = (await loadReel(name))!
      download(`${name}.wav`, wav([interleave(samples)], { channels: 2, rate }))
    }
    return all
  },
  // each file is a reel with its name
  async importFiles() {
    const context = strudel.audioController()?.audioContext
    const files = context ? await choose('audio/*', true) : []
    const added: string[] = []
    for (const file of files) {
      const buffer = await context!.decodeAudioData(await file.arrayBuffer())
      const samples = [0, 1].map((c) => buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)).slice())
      added.push(file.name.replace(/\.\w+$/, ''))
      await saveReel(added.at(-1)!, { samples, rate: buffer.sampleRate })
    }
    return added
  },
}

// On the node, since it can go on when the prebake is evaluated again
interface Kept {
  name: string | undefined
  set(name: string | undefined, at: number): void
  end(): void
}
type Node = AudioWorkletNode & { reel?: Kept }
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
  const kept: Kept = {
    name: undefined,
    set(name, at) {
      if (name === kept.name) return
      kept.name = name
      post({ reel: name ?? null, at })
      if (name === undefined) return
      loadReel(name).then(
        (reel) => post({ load: name, at, samples: reel?.samples ?? null }),
        // then it isn't saved either, or that would replace what is there
        (err) => console.warn(`looper: could not load the reel "${name}":`, err),
      )
    },
    end() {
      document.removeEventListener('visibilitychange', hide)
      post({ save: true })
    },
  }
  return kept
}
export const setReel = (node: Node, v: Controls, at: number) => {
  const isNamed = v.looper !== undefined && v.loopreel !== undefined
  const name = isNamed ? [v.loopreel].flat().join(':') : undefined
  if (name !== undefined || node.reel) (node.reel ??= createKept(node)).set(name, at)
}
export const endReel = (node: Node) => {
  node.reel?.end()
  delete node.reel
}
