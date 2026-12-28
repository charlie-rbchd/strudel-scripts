import type { Controls } from '../shared/controls'
import { createChain } from './effects'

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
  const chain = createChain(context)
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
  from.connect(chain.input)
  chain.output.connect(to)
  cut(mix, output)

  return {
    mix,
    set: chain.set,
    remove() {
      mix.connect(output)
      cut(from, chain.input)
      chain.dispose()
      if (own.length) cut(mix, own[0])
      own.forEach((node) => node.disconnect())
    },
  }
}
