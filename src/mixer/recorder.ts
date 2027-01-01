import { createMessages } from '../shared/hint'
import type { Status } from '../shared/extensions'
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
  let ended: Promise<Finished | null> | null = null // what alt+C stopped, until the key is up or Delete is pressed
  let deleted: { at: number; recording: Finished | null } | null = null // the last one, and its sound while that is there
  const { say, latest } = createMessages()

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
          void end().then((full) => full && save(full))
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
    say('recording deleted', ['alt+z', 'save it after all'])
  }
  const undo = () => {
    if (deleted?.recording) save(deleted.recording)
    else say('the recording is gone')
    deleted = null
  }

  const end = async (): Promise<Finished | null> => {
    const recording = now
    if (!recording || recording.end < Infinity) return null
    const { safe, context, tap } = recording
    const at = (recording.end = context.currentTime)
    await recording.capture?.stopAt(at)
    try {
      recording.output?.disconnect(tap)
    } catch (_) {} // Strudel let go of it already
    if (now === recording) now = null
    if (!safe) return null // it was still getting ready
    return { rate: context.sampleRate, parts: await safe.parts(), day: today(), remove: safe.remove }
  }

  findUnsaved(CHANNELS)
    .then((found) => (unsaved = found ?? null))
    .catch(() => {}) // no storage: recordings are only in memory

  // ends the recording, or else takes the one that was cut short. `finish` then saves or deletes it.
  const stop = () => {
    if (now) ended = end()
    else if (unsaved) ended = Promise.resolve(unsaved)
    unsaved = null
  }
  const finish = async (then: typeof save) => {
    const ending = ended
    ended = null
    const recording = await ending
    if (recording) then(recording)
  }
  const press = () => (now || unsaved ? stop() : void start())
  const release = () => void finish(save)
  const stopAndSave = () => {
    stop()
    release()
  }
  mixer.toggleRecording = () => {
    press()
    release()
  }
  mixer.deleteRecording = () => {
    if (!ended) stop()
    if (!ended) return say('no recording to delete')
    void finish(remove)
  }

  rt.onCleanup(() => {
    clearInterval(timer)
    if (now) ended ??= end()
    release()
  })

  const clock = (seconds: number) => {
    const [h, m, s] = [seconds / 3600, (seconds / 60) % 60, seconds % 60].map((x) => String(Math.floor(x)))
    return h === '0' ? `${m}:${s.padStart(2, '0')}` : `${h}:${m.padStart(2, '0')}:${s.padStart(2, '0')}`
  }
  return {
    press,
    release,
    isEnding: () => !!ended,
    // for the mode line
    status(): Status[] {
      if (!now && !unsaved) return []
      const text = now
        ? 'rec ' + clock(Math.max(0, Math.min(now.context.currentTime, now.end) - now.start))
        : `rec ${clock(unsaved!.seconds)} cut short, alt+c saves it`
      return [{ text, stop: stopAndSave }]
    },
    undo: () => deleted && { at: deleted.at, run: undo },
    message: latest,
  }
}

export type Recorder = ReturnType<typeof createRecorder>
