import { createMessages, SHIFT, UNDO } from '../shared/hint'
import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import { extend, extensions, type ArmBinding } from '../shared/extensions'
import * as strudel from '../shared/strudel'
import { installReelSounds } from './reel-sounds'
import { reelOf, reels, saveNow } from './reels'

// What you can do to the loops of looper() while they play, from the keyboard and the console

export interface Loops {
  undo(track: number | string): Promise<void> // 0 is the loop in master()
  reels(): Promise<string[]> // the names of those that are saved
  clearReel(name: string): Promise<void>
  // where the splices of a reel meet, from 0 to 1
  markers(name: string): Promise<number[]>
  setMarkers(name: string, markers: number[]): Promise<void>
  exportReels(): Promise<void>
  importReels(): Promise<void>
}
// what the grains answer, see grains.ts
export type LoopAnswer =
  | { undone: boolean }
  | { marked: number | null }
  | { over: true }
  | { reel: string; samples: Float32Array[] }
  | { stopped: true }
  | { layer: Layer | null }

export interface Layer {
  number: number
  start: number // audio time
  seconds: number // that it takes, as long as the loop
}
// On the node, since it goes on when the prebake is evaluated again
type LoopNode = AudioWorkletNode & {
  isByHand?: boolean // whether the code says when it records
  values?: Controls // the last it was given
  layer?: Layer | null // that is recorded now
}
export const watchLayers = (node: LoopNode) => {
  node.port.addEventListener('message', ({ data }: MessageEvent<object>) => {
    if ('layer' in data) node.layer = data.layer as Layer | null
    // it has recorded as long as it should
    if ('over' in data && node.values) extensions().forEach((x) => x.sendBack?.(node.values!, 'looprecord'))
  })
  node.port.start()
  return node
}
export const setByHand = (node: LoopNode, v: Controls) => {
  node.isByHand = v.looprecord !== undefined || Number(v.looprounds) > 0
  node.values = v
}

const ask = <T>(node: AudioWorkletNode, message: object, answer: string) =>
  new Promise<T>((resolve) => {
    const hear = ({ data }: MessageEvent<Record<string, T>>) => {
      if (!(answer in data)) return
      node.port.removeEventListener('message', hear)
      resolve(data[answer])
    }
    node.port.addEventListener('message', hear)
    node.port.start()
    node.port.postMessage(message)
  })

export function installLoops(rt: FeatureContext, nodeOn: (orbit: number) => AudioWorkletNode | undefined) {
  const { say, latest } = createMessages()
  const mixLoop = () => extensions().find((x) => x.mixLoop)?.mixLoop!()
  // 0 is the whole mix. Without the mixer, tracks go by their orbit.
  const find = (track: number | string) => {
    if (track === 0) return { name: 'master', nodes: [mixLoop()].filter((node) => !!node) }
    const { name, orbits } = extensions().find((x) => x.orbitsOf)?.orbitsOf!(track) ?? {
      name: String(track),
      orbits: [Number(track)],
    }
    return { name, nodes: orbits.map(nodeOn).filter((node) => !!node) }
  }
  const undo = async (track: number | string) => {
    const { name, nodes } = find(track)
    const answers = await Promise.all(nodes.map((node) => ask<boolean>(node, { undo: true }, 'undone')))
    say(answers.includes(true) ? `${name}: last layer undone` : `${name}: no layer to undo`)
  }
  let last: { at: number; name: string; markers: number[] } | null = null // the last change to those, until it is undone
  const setMarkers = async (name: string, markers: number[]) => {
    const before = await reels.setMarkers(name, markers)
    if (!before) return say(`${name}: no such reel`)
    last = { at: performance.now(), name, markers: before }
    const count = ((await reels.load(name))?.markers ?? []).length + 1
    say(`${name}: ${count} splice${count > 1 ? 's' : ''}`, UNDO)
  }
  const undoMarkers = async () => {
    const { name, markers } = last!
    await setMarkers(name, markers)
    last = null
    say(`${name}: marker undone`)
  }
  // cuts a loop where you hear it
  const mark = async (track: number) => {
    const { name, nodes } = find(track)
    const node = nodes.find(reelOf)
    if (!node) return say(`${name}: only a loop with a name has splices, see loopreel`)
    const reel = reelOf(node)!
    const context = node.context as AudioContext
    const heard = context.currentTime - (context.outputLatency || 0)
    saveNow(node)
    const place = await ask<number | null>(node, { mark: heard }, 'marked')
    if (place !== null) await setMarkers(reel, [...((await reels.load(reel))?.markers ?? []), place])
  }
  const exportReels = async () => {
    say((await reels.exportAll()) ? 'reels exported' : 'no reels to export')
  }
  const importReels = async () => {
    const { added, left } = await reels.importFiles()
    const parts = Object.entries({ reels: added, 'not a sound': left }).filter(([, names]) => names.length)
    if (parts.length) say(parts.map(([what, names]) => `${what}: ${names.join(', ')}`).join(', '))
  }
  const arm: ArmBinding = {
    code: 'KeyL',
    label: 'L',
    doc: 'loops of looper()',
    more: [
      ['+1-9', 'undo the last layer of a track'],
      ['+Shift+1-9', 'start a splice'],
      ['+0', 'the same for master'],
      ['+E', 'export the reels'],
      ['+I', 'import'],
    ],
    hint: () => ({
      title: 'LOOP',
      keys: [
        ['1-9', 'undo layer'],
        ['0', 'of master'],
        [SHIFT, 'splice'],
        ['E', 'export'],
        ['I', 'import'],
      ],
    }),
    digit: (n, e) => void (e.shiftKey ? mark(n) : undo(n)),
    keys: { KeyE: () => void exportReels(), KeyI: () => void importReels() },
    message: latest,
  }
  const layerOf = (node: LoopNode | undefined, name: string) => {
    if (!node?.isByHand || !node.layer) return []
    const { number, start, seconds } = node.layer
    const left = Math.max(0, start + seconds - node.context.currentTime) * strudel.cps()
    return [`layer ${number} of ${name}: ${left.toFixed(1)} left`]
  }
  // What is recorded, as for the takes. A loop that always records has nothing to tell.
  const status = (isSilent: (orbit: number) => boolean) => {
    const now = Object.keys(strudel.audioController()?.nodes ?? {}).flatMap((orbit) => {
      const names = extensions().find((x) => x.tracksOn)?.tracksOn!(+orbit) ?? []
      return isSilent(+orbit) ? [] : layerOf(nodeOn(+orbit), names.join(' + '))
    })
    return [...new Set([...now, ...layerOf(mixLoop(), 'master')])]
  }
  const markers = async (name: string) => (await reels.load(name))?.markers ?? []
  globalThis.loops = { undo, reels: reels.names, clearReel: reels.clear, markers, setMarkers, exportReels, importReels }
  rt.onCleanup(
    extend('loops', {
      arms: [arm],
      status,
      undo: () => last && { at: last.at, run: undoMarkers },
      reelChanged: installReelSounds(rt),
    }),
  )
  rt.onCleanup(() => Reflect.deleteProperty(globalThis, 'loops'))
}

declare global {
  var loops: Loops
}
