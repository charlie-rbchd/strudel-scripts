import type { FeatureContext } from '../feature'
import { extend, extensions, type ArmBinding } from '../shared/extensions'

// What you can do to the loops of overdub() while they play, from the keyboard and the console

export interface Loops {
  undo(track: number | string): Promise<void>
}
// what the grains answer, see grains.ts
export type LoopAnswer = { undone: boolean }

const ask = (node: AudioWorkletNode, message: object) =>
  new Promise<LoopAnswer>((resolve) => {
    const hear = ({ data }: MessageEvent<object>) => {
      if (!('undone' in data)) return
      node.port.removeEventListener('message', hear)
      resolve(data as LoopAnswer)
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
    const isUndone = answers.some(({ undone }) => undone)
    say(isUndone ? `${name}: last layer undone` : `${name}: no layer to undo`)
  }
  const arm: ArmBinding = {
    code: 'KeyO',
    label: 'O',
    doc: 'loops of overdub()',
    more: [['+1-9', 'undo the last layer of a track']],
    hint: () => '<b>LOOP</b> press 1-9 to undo the last layer of that track',
    digit: (n) => (n > 0 ? undo(n) : undefined),
    toast: () => (performance.now() < said.until ? said.text : null),
  }
  globalThis.loops = { undo }
  rt.onCleanup(extend('loops', { arms: [arm] }))
  rt.onCleanup(() => Reflect.deleteProperty(globalThis, 'loops'))
}

declare global {
  var loops: Loops
}
