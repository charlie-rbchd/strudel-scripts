import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import { extend, extensions, type ArmBinding } from '../shared/extensions'
import * as strudel from '../shared/strudel'
import { installReelSounds } from './reel-sounds'
import { reels } from './reels'

// What you can do to the loops of looper() while they play, from the keyboard and the console

export interface Loops {
  undo(track: number | string): Promise<void>
  reels(): Promise<string[]> // the names of those that are saved
  clearReel(name: string): Promise<void>
  exportReels(): Promise<void>
  importReels(): Promise<void>
}
// what the grains answer, see grains.ts
export type LoopAnswer =
  { undone: boolean } | { reel: string; samples: Float32Array[] } | { stopped: true } | { layer: Layer | null }

export interface Layer {
  number: number
  start: number // audio time
  seconds: number // that it takes, as long as the loop
}
// On the node, since it goes on when the prebake is evaluated again
type LoopNode = AudioWorkletNode & {
  isByHand?: boolean // whether the code says when it records
  layer?: Layer | null // that is recorded now
}
export const watchLayers = (node: LoopNode) => {
  node.port.addEventListener('message', ({ data }: MessageEvent<object>) => {
    if ('layer' in data) node.layer = data.layer as Layer | null
  })
  node.port.start()
  return node
}
export const setByHand = (node: LoopNode, v: Controls) => (node.isByHand = v.looprecord !== undefined)

const ask = (node: AudioWorkletNode, message: object) =>
  new Promise<boolean>((resolve) => {
    const hear = ({ data }: MessageEvent<object>) => {
      if (!('undone' in data)) return
      node.port.removeEventListener('message', hear)
      resolve(!!data.undone)
    }
    node.port.addEventListener('message', hear)
    node.port.start()
    node.port.postMessage(message)
  })

export function installLoops(rt: FeatureContext, nodeOn: (orbit: number) => AudioWorkletNode | undefined) {
  let said = { text: '', until: 0 }
  const say = (text: string) => {
    said = { text, until: performance.now() + 4000 }
  }
  // without the mixer, tracks go by their orbit
  const find = (track: number | string) => {
    const { name, orbits } = extensions().find((x) => x.orbitsOf)?.orbitsOf!(track) ?? {
      name: String(track),
      orbits: [Number(track)],
    }
    return { name, nodes: orbits.map(nodeOn).filter((node) => !!node) }
  }
  const undo = async (track: number | string) => {
    const { name, nodes } = find(track)
    const answers = await Promise.all(nodes.map((node) => ask(node, { undo: true })))
    say(answers.includes(true) ? `${name}: last layer undone` : `${name}: no layer to undo`)
  }
  const exportReels = async () => {
    const names = await reels.exportAll()
    say(names.length ? 'reels exported' : 'no reels to export')
  }
  const importReels = async () => {
    const names = await reels.importFiles()
    if (names.length) say('reels: ' + names.join(' · '))
  }
  const arm: ArmBinding = {
    code: 'KeyL',
    label: 'L',
    doc: 'loops of looper()',
    more: [
      ['+1-9', 'undo the last layer of a track'],
      ['+E', 'export the reels'],
      ['+I', 'import'],
    ],
    hint: () => '<b>LOOP</b> press 1-9 to undo the last layer of that track',
    digit: (n) => (n > 0 ? undo(n) : undefined),
    keys: { KeyE: () => void exportReels(), KeyI: () => void importReels() },
    toast: () => (performance.now() < said.until ? said.text : null),
  }
  // What is recorded, as for the takes. A loop that always records has nothing to tell.
  const status = (isSilent: (orbit: number) => boolean) => {
    const now = Object.keys(strudel.audioController()?.nodes ?? {}).flatMap((orbit) => {
      const { isByHand, layer, context }: Partial<LoopNode> = nodeOn(+orbit) ?? {}
      if (!isByHand || !layer || isSilent(+orbit)) return []
      const names = extensions().find((x) => x.tracksOn)?.tracksOn!(+orbit) ?? []
      const left = Math.max(0, layer.start + layer.seconds - context!.currentTime) * strudel.cps()
      return [`layer ${layer.number} of ${names.join(' + ')}: ${left.toFixed(1)} left`]
    })
    return [...new Set(now)]
  }
  globalThis.loops = { undo, reels: reels.names, clearReel: reels.clear, exportReels, importReels }
  rt.onCleanup(extend('loops', { arms: [arm], status, reelChanged: installReelSounds(rt) }))
  rt.onCleanup(() => Reflect.deleteProperty(globalThis, 'loops'))
}

declare global {
  var loops: Loops
}
