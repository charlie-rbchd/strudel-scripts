import type { Controls } from '../shared/controls'
import { createChain, kindOf, type Chain } from './effects'

const FADE = 0.02 // seconds, from one chain of effects to another

// Strudel may have let go of its end already, and then this throws
const cut = (from: AudioNode, to: AudioNode) => {
  try {
    from.disconnect(to)
  } catch (_) {}
}

export interface Route {
  mix: AudioNode
  set(v: Controls, at: number): void
  remove(): void
}

// Puts effects between the mix of Strudel and its output. They are on the first two channels: with more, each orbit
// can have its own, and those that go elsewhere stay as they are.
export function createRoute(mix: AudioNode, output: AudioNode, channels: number): Route {
  const { context } = mix
  let from = mix
  let to = output
  const own: AudioNode[] = [] // what isn't part of a chain
  let chain = createChain(context, {})
  chain.output.gain.value = 1
  if (channels > 2) {
    const splitter = new ChannelSplitterNode(context, { numberOfOutputs: channels })
    const pair = new ChannelMergerNode(context, { numberOfInputs: 2 })
    const back = new ChannelSplitterNode(context, { numberOfOutputs: 2 })
    const merger = new ChannelMergerNode(context, { numberOfInputs: channels })
    for (let i = 0; i < channels; i++) splitter.connect(i < 2 ? pair : merger, i, i)
    back.connect(merger, 0, 0)
    back.connect(merger, 1, 1)
    from = pair
    to = back
    own.push(splitter, pair, back, merger)
    merger.connect(output)
    mix.connect(splitter)
  }
  const add = ({ input, output }: Chain) => {
    from.connect(input)
    output.connect(to)
  }
  add(chain)
  cut(mix, output)

  const leaving = new Map<Chain, ReturnType<typeof setTimeout>>()
  const drop = (old: Chain) => {
    clearTimeout(leaving.get(old))
    leaving.delete(old)
    cut(from, old.input)
    old.dispose()
  }
  const fade = ({ output: { gain } }: Chain, to: number, at: number) => {
    gain.setValueAtTime(1 - to, at)
    gain.linearRampToValueAtTime(to, at + FADE)
  }

  return {
    mix,
    set(v, at) {
      if (chain.kind !== kindOf(v)) {
        const soon = () => Math.max(at, context.currentTime + 0.01)
        const next = createChain(context, v, soon())
        const old = chain
        add(next)
        const start = soon() // from when both are there, so that neither fades by itself
        fade(next, 1, start)
        fade(old, 0, start)
        const seconds = start + FADE - context.currentTime + 0.1
        leaving.set(
          old,
          setTimeout(() => drop(old), seconds * 1000),
        )
        chain = next
      }
      chain.set(v, at)
    },
    remove() {
      mix.connect(output)
      ;[...leaving.keys(), chain].forEach(drop)
      if (own.length) cut(mix, own[0])
      own.forEach((node) => node.disconnect())
    },
  }
}
