import type { FeatureContext } from '../feature'
import type { Gating } from './audio'
import type { Quantize } from './quantize'
import type { Mixer } from './types'
import { capture, prepareCapture, type Capture } from '../shared/capture'
import { download, today, wav, zip } from '../shared/files'
import * as strudel from '../shared/strudel'

// Recorder: what you hear, as a file for each track and one of the whole mix
// It listens to the outputs of the orbits, so mutes, fills, knobs, reverb and delay are all in it.

const CHANNELS = 2
const LARGEST = 3.9e9 // bytes, for all of them. A ZIP file can't hold much more.

interface Tape {
  name: string
  mix: boolean
  tracks: Set<string>
  samples: Blob[] // blobs, which the browser moves to disk when there are many
  silent: boolean
  capture: Capture
}
interface Recording {
  context: AudioContext
  start: number // audio time
  end: number
  size: number // bytes
  tapes: Map<AudioNode, Tape>
  ends: Promise<void>[] // of the tapes, once it is known when they stop
}

export function createRecorder({
  rt,
  mixer,
  audio,
  quantize,
}: {
  rt: FeatureContext
  mixer: Mixer
  audio: Gating
  quantize: Quantize
}) {
  let now: Recording | null = null
  let said = { text: '', until: 0 }
  const say = (text: string, ms = 4000) => {
    said = { text, until: performance.now() + ms }
  }

  // at once, or on the launch boundary
  const moment = (context: AudioContext) => {
    const s = strudel.scheduler()
    return s && quantize.active() ? strudel.heardAt(s, quantize.next()) : context.currentTime
  }

  // orbits only exist from their first note on, so look for new ones all the time
  const listen = (r: Recording) => {
    const ctrl = strudel.audioController()
    if (ctrl?.audioContext !== r.context) return
    const add = (node: AudioNode | null | undefined, name: string, orbit?: number) => {
      if (!node) return
      if (!r.tapes.has(node)) {
        const tape: Omit<Tape, 'capture'> = {
          name,
          mix: orbit === undefined,
          tracks: new Set(),
          samples: [],
          silent: true,
        }
        const onSamples = (samples: Float32Array) => {
          tape.silent &&= samples.every((x) => x === 0)
          tape.samples.push(new Blob([samples as Float32Array<ArrayBuffer>]))
          r.size += samples.byteLength
          if (r.size > LARGEST && r.end === Infinity) {
            stop(r.context.currentTime)
            say('recording is full')
          }
        }
        const one = capture(node, { channels: CHANNELS, start: r.start, onSamples })
        if (r.end < Infinity) r.ends.push(one.stopAt(r.end))
        r.tapes.set(node, Object.assign(tape, { capture: one }))
      }
      if (orbit !== undefined) audio.tracksOn(orbit).forEach((track) => r.tapes.get(node)!.tracks.add(track))
    }
    add(ctrl.output?.destinationGain, 'mix')
    Object.entries(ctrl.nodes).forEach(([orbit, { output }]) => add(output, 'orbit ' + orbit, +orbit))
  }
  const timer = setInterval(() => now && now.start < Infinity && listen(now), 15) // also while it waits for its end

  const start = async () => {
    const context = strudel.audioController()?.audioContext
    if (!context) return
    const recording: Recording = { context, start: Infinity, end: Infinity, size: 0, tapes: new Map(), ends: [] }
    now = recording
    try {
      await prepareCapture(context)
      if (now !== recording) return // stopped in the meantime
      recording.start = moment(context)
      listen(recording)
    } catch (err) {
      now = null
      console.warn('mixer: could not record:', err)
      say('could not record, see the console')
    }
  }

  const files = ({ tapes, context }: Recording) => {
    const names = new Map<string, number>()
    return [...tapes.values()]
      .filter((tape) => tape.mix || !tape.silent)
      .map(({ name, tracks, samples }) => {
        const own = ([...tracks].join(' + ') || name).replace(/[\\/:*?"<>|]/g, '-')
        const count = (names.get(own) ?? 0) + 1 // an orbit that was made again gets another file
        names.set(own, count)
        const content = wav(samples, { channels: CHANNELS, rate: context.sampleRate })
        return { name: own + (count > 1 ? ` ${count}` : '') + '.wav', content }
      })
  }
  const stop = async (at: number) => {
    const recording = now
    if (!recording || recording.end < Infinity) return
    const { start, tapes, ends } = recording
    recording.end = at
    // it didn't start yet: there is nothing to keep
    const isEmpty = at <= start
    tapes.forEach((tape) => ends.push(tape.capture.stopAt(at)))
    await Promise.all(ends)
    await Promise.all(ends) // with those of orbits that were made in the meantime
    if (now === recording) now = null
    if (isEmpty) return say('recording canceled')
    say('saving the recording…', 60_000)
    try {
      download(`recording-${today()}.zip`, await zip(files(recording)))
      say('recording saved')
    } catch (err) {
      console.warn('mixer: could not save the recording:', err)
      say('could not save the recording, see the console')
    }
  }

  mixer.toggleRecording = () => {
    if (!now) return void start()
    const { context } = now
    // one that is waiting to start or to stop does so right away
    const waits = context.currentTime < now.start
    void stop(waits ? 0 : moment(context))
  }

  rt.onCleanup(() => {
    clearInterval(timer)
    if (now) void stop(now.context.currentTime)
  })

  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
  return {
    // for the mode line
    status() {
      if (!now) return ''
      const { currentTime } = now.context
      if (currentTime < now.start) return 'REC waits'
      return 'REC ' + clock(Math.min(currentTime, now.end) - now.start)
    },
    toast: () => (performance.now() < said.until ? said.text : ''),
  }
}

export type Recorder = ReturnType<typeof createRecorder>
