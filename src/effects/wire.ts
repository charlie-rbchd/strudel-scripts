import { defineWorklet } from '../shared/worklet'

// Carries a sound back to a place that it came from, one block late. To the browser its two ends aren't connected, so there
// is no loop: with a DelayNode, Chrome skips a block of what is in the loop, which clicks.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
interface Block {
  frame: number
  sides: Float32Array[]
}
export function createWireEnd(
  wires: Map<string, Block[]>,
  { id, isStart, isLimited }: { id: string; isStart: boolean; isLimited: boolean },
  tell: () => void,
) {
  const [SOFT, MOST] = [0.7, 1]
  const limit = (x: number) => {
    const over = Math.abs(x) - SOFT
    return over > 0 ? Math.sign(x) * (SOFT + (MOST - SOFT) * Math.tanh(over / (MOST - SOFT))) : x
  }
  const blocks = wires.get(id) ?? []
  // the second one has it now
  if (wires.has(id)) wires.delete(id)
  else wires.set(id, blocks)
  let isRunning = false
  return function play(input: Float32Array[], output: Float32Array[], _: unknown, frame: number) {
    if (isStart) {
      // it plays nothing itself
      blocks.push({ frame, sides: output.map((silence, c) => (input[c] ?? input[0] ?? silence).slice()) })
      if (blocks.length > 3) blocks.shift()
      return
    }
    // which of the two ends plays first may differ, but the block before this one is always there
    const block = blocks.find((x) => x.frame === frame - output[0].length)
    if (!block) return
    output.forEach((side, c) => side.set(isLimited ? block.sides[c].map(limit) : block.sides[c]))
    if (!isRunning) tell()
    isRunning = true
  }
}
const end = defineWorklet(
  'wire',
  {},
  { createWireEnd },
  `createWireEnd(globalThis.__wires ??= new Map(), options, () => this.port.postMessage(1))`,
)

export const prepareWire = end.prepare
let count = 0
// `isLimited` rounds off what is loud, for a feedback that would grow
export function createWire(context: BaseAudioContext, isLimited = false) {
  const id = `${Date.now()}-${count++}`
  const [start, out] = [true, false].map((isStart) =>
    end.create(context, {
      channelCount: 2,
      channelCountMode: 'explicit',
      outputChannelCount: [2],
      processorOptions: { id, isStart, isLimited },
    }),
  )
  start.connect(context.destination) // or it wouldn't run
  const awake = new ConstantSourceNode(context, { offset: 0 }) // or it would end when nothing plays
  awake.connect(start)
  awake.start()
  const wire = {
    start,
    out,
    isRunning: false,
    remove() {
      awake.stop()
      awake.disconnect()
      for (const node of [start, out]) {
        node.disconnect()
        node.port.postMessage(0) // ends it
      }
    },
  }
  out.port.onmessage = () => (wire.isRunning = true)
  return wire
}
