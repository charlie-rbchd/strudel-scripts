import { defineModule } from './worklet'

// Records what goes through a node, from one audio time to another. It only listens.

// What the worklet does, which gets it as text. `send` gets the samples in blocks, channels interleaved, and how
// many frames went by since the start before it could hear anything. `null` is the end.
export function createTape(
  channels: number,
  start: number,
  send: (samples: Float32Array | null, late: number) => void,
) {
  const SIZE = 4096 * channels
  let block = new Float32Array(SIZE)
  let used = 0
  let late = -1
  let end = Infinity
  const flush = () => {
    if (used) send(block.slice(0, used), Math.max(0, late))
    block = new Float32Array(SIZE)
    used = late = 0
  }
  return {
    stopAt: (frame: number) => void (end = frame),
    // a block of input, of which the first sample is at `frame`. Returns whether it goes on.
    hear(input: Float32Array[], frame: number, length: number) {
      for (let i = 0; i < length; i++) {
        const at = frame + i
        if (at >= end) {
          flush()
          send(null, 0)
          return false
        }
        if (at < start) continue
        if (late < 0) late = at - start
        for (let c = 0; c < channels; c++) block[used++] = (input[c] ?? input[0])?.[i] ?? 0 // mono is in all of them
        if (used === SIZE) flush()
      }
      return true
    },
  }
}

const worklet = defineModule(
  'capture',
  `const createTape = ${createTape.toString()}
register(NAME, class extends AudioWorkletProcessor {
  constructor({ processorOptions: { channels = 1, start = 0 } }) {
    super()
    this.clock = createClock()
    this.tape = createTape(channels, start, (samples, late) =>
      this.port.postMessage({ samples, late }, samples ? [samples.buffer] : []))
    this.port.onmessage = ({ data }) => this.tape.stopAt(data)
  }
  process([input], [output]) {
    return this.tape.hear(input, this.clock(output[0].length), output[0].length)
  }
})`,
)
export const prepareCapture = worklet.prepare

export interface Capture {
  stopAt(time: number): Promise<void> // settles once everything up to then is there
}
export function capture(
  source: AudioNode,
  { channels, start, onSamples }: { channels: number; start: number; onSamples: (samples: Float32Array) => void },
): Capture {
  const { context } = source
  const frame = (time: number) => Math.round(time * context.sampleRate)
  const node = new AudioWorkletNode(context, worklet.name, {
    channelCount: channels,
    channelCountMode: 'explicit',
    processorOptions: { channels, start: frame(start) },
  })
  let finish = () => {}
  const finished = new Promise<void>((resolve) => (finish = resolve))
  let heard = 0 // samples
  let end = Infinity // how many there will be. The worklet gets to know that a moment later, and goes on until then.
  const add = (samples: Float32Array) => {
    const part = samples.subarray(0, Math.max(0, end - heard))
    heard += part.length
    if (part.length) onSamples(part)
  }
  node.port.onmessage = ({ data }: MessageEvent<{ samples: Float32Array | null; late: number }>) => {
    if (data.late) add(new Float32Array(data.late * channels)) // silence, so that it starts with the others
    if (data.samples) return add(data.samples)
    try {
      source.disconnect(node)
    } catch (_) {} // the source is gone
    node.port.close()
    finish()
  }
  source.connect(node)
  return {
    stopAt(time) {
      end = Math.max(0, frame(time) - frame(start)) * channels
      node.port.postMessage(frame(time))
      return finished
    },
  }
}
