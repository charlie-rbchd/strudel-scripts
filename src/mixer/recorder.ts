import type { FeatureContext } from '../feature'
import type { Mixer } from './types'
import { capture, prepareCapture, type Capture } from '../shared/capture'
import { download, today, wav } from '../shared/files'
import { createSafe, findUnsaved, KEEP, type Unsaved } from './recording-store'
import * as strudel from '../shared/strudel'

// Recorder: what you hear, as one file
// It listens to the output of Strudel, so everything is in it. What it hears is kept on disk every few seconds, so that
// a crash or a reload doesn't lose it.

const CHANNELS = 2
const LARGEST = 3.9e9 // bytes. A WAV file can't hold much more.

interface Recording {
  context: AudioContext
  start: number // audio time
  end: number
  size: number // bytes
  safe?: ReturnType<typeof createSafe> // where the sound goes
  tap: GainNode // what is recorded
  output?: AudioNode // what goes into it
  capture?: Capture
}

type Finished = Omit<Unsaved, 'seconds'>

export function createRecorder({ rt, mixer }: { rt: FeatureContext; mixer: Mixer }) {
  let now: Recording | null = null
  let unsaved: Unsaved | null = null // a recording that was cut short, by a crash or a reload
  let deleted: { at: number; recording: Finished | null } | null = null // the last one, and its sound while that is there
  let said = { text: '', until: 0 }
  const say = (text: string, ms = 4000) => {
    said = { text, until: performance.now() + ms }
  }

  // Strudel makes a new output when it resets its audio, and the recording goes on with that one
  const listen = (r: Recording) => {
    const ctrl = strudel.audioController()
    const output = ctrl?.output?.destinationGain
    if (ctrl?.audioContext !== r.context || !output || output === r.output) return
    output.connect(r.tap)
    r.output = output
  }
  const timer = setInterval(() => now && listen(now), 15)

  const start = async () => {
    const context = strudel.audioController()?.audioContext
    if (!context) return
    const tap = new GainNode(context, { channelCount: CHANNELS, channelCountMode: 'explicit' })
    const recording: Recording = { context, start: Infinity, end: Infinity, size: 0, tap }
    now = recording
    try {
      listen(recording)
      await prepareCapture(context)
      if (now !== recording || recording.end < Infinity) return // stopped in the meantime
      recording.start = context.currentTime
      const safe = (recording.safe = createSafe(context.sampleRate, CHANNELS))
      const onSamples = (samples: Float32Array) => {
        safe.add(samples)
        recording.size += samples.byteLength
        if (recording.size > LARGEST && recording.end === Infinity) {
          void stop()
          say('recording is full')
        }
      }
      recording.capture = capture(tap, { channels: CHANNELS, start: recording.start, onSamples })
    } catch (err) {
      now = null
      console.warn('mixer: could not record:', err)
      say('could not record, see the console')
    }
  }

  const save = ({ rate, parts, day, remove }: Finished) => {
    download(`recording-${day}.wav`, wav(parts, { channels: CHANNELS, rate }))
    say('recording saved')
    remove()
  }
  const remove = (recording: Finished) => {
    recording.remove()
    const one: NonNullable<typeof deleted> = { at: performance.now(), recording }
    deleted = one
    setTimeout(() => (one.recording = null), KEEP - 10_000) // its parts go after that
    say('recording deleted · alt+z to save it after all')
  }
  const undo = () => {
    if (deleted?.recording) save(deleted.recording)
    else say('the recording is gone')
    deleted = null
  }

  const stop = async (then = save) => {
    const recording = now
    if (!recording || recording.end < Infinity) return
    const { safe, context, tap } = recording
    const at = (recording.end = context.currentTime)
    await recording.capture?.stopAt(at)
    try {
      recording.output?.disconnect(tap)
    } catch (_) {} // Strudel let go of it already
    if (now === recording) now = null
    if (!safe) return // it was still getting ready
    then({ rate: context.sampleRate, parts: await safe.parts(), day: today(), remove: safe.remove })
  }

  findUnsaved(CHANNELS)
    .then((found) => (unsaved = found ?? null))
    .catch(() => {}) // no storage: recordings are only in memory

  // ends the recording, or else deals with the one that was cut short
  const finish = (then: typeof save) => {
    if (now) return void stop(then)
    if (unsaved) then(unsaved)
    unsaved = null
  }
  mixer.toggleRecording = () => (now || unsaved ? finish(save) : void start())
  mixer.deleteRecording = () => finish(remove)

  rt.onCleanup(() => {
    clearInterval(timer)
    void stop()
  })

  const clock = (seconds: number) => {
    const [h, m, s] = [seconds / 3600, (seconds / 60) % 60, seconds % 60].map((x) => String(Math.floor(x)))
    return h === '0' ? `${m}:${s.padStart(2, '0')}` : `${h}:${m.padStart(2, '0')}:${s.padStart(2, '0')}`
  }
  return {
    // for the mode line
    status() {
      if (!now) return unsaved ? `rec ${clock(unsaved.seconds)} was cut short, alt+c saves it` : ''
      return 'rec ' + clock(Math.max(0, Math.min(now.context.currentTime, now.end) - now.start))
    },
    undo: () => deleted && { at: deleted.at, run: undo },
    toast: () => (performance.now() < said.until ? said.text : ''),
  }
}

export type Recorder = ReturnType<typeof createRecorder>
