import { createMessages } from '../shared/hint'
import type { Status } from '../shared/extensions'
import type { FeatureContext } from '../feature'
import type { Mixer } from './types'
import type { Gating } from './audio'
import { capture, prepareCapture, type Capture } from '../shared/capture'
import { download, today, wav } from '../shared/files'
import { createSafe, findUnsaved, KEEP, type Recorded, type Unsaved } from './recording-store'
import * as strudel from '../shared/strudel'

// Recorder: what you hear, as one file, and maybe one for each track as well
// It listens to the output of Strudel, so everything is in it, and to those of the orbits, so a track has its mutes, knobs
// and effects, but not those in master(). What it hears is kept on disk every few seconds, so that
// a crash or a reload doesn't lose it.

const CHANNELS = 2
const LARGEST = 3.9e9 // bytes. A WAV file can't hold much more.
const BETWEEN = 200 // ms between files, as Chromium drops all after the tenth that start at once

interface Tape {
  tracks: Set<string>
  tap: GainNode
  capture: Capture
}

interface Recording {
  context: AudioContext
  start: number // audio time
  end: number
  size: number // bytes, of the mix
  safe?: ReturnType<typeof createSafe> // where the sound goes
  tap: GainNode // what is recorded
  output?: AudioNode // what goes into it
  capture?: Capture
  tapes?: Tape[] // of the tracks, when those are recorded
  heard: Map<AudioNode, Tape> // the outputs of orbits that go into them
}

export function createRecorder({ rt, mixer, audio }: { rt: FeatureContext; mixer: Mixer; audio: Gating }) {
  let now: Recording | null = null
  let unsaved: Unsaved | null = null // a recording that was cut short, by a crash or a reload
  let ended: Promise<Recorded | null> | null = null // what alt+C stopped, until the key is up or Delete is pressed
  let deleted: { at: number; recording: Recorded | null } | null = null // the last one, and its sound while that is there
  const { say, latest } = createMessages()

  const createTap = (context: AudioContext) =>
    new GainNode(context, { channelCount: CHANNELS, channelCountMode: 'explicit' })
  const createTape = ({ context, start, safe }: Recording): Tape => {
    const tracks = new Set<string>()
    const tap = createTap(context)
    const [first, from] = [start, Math.max(start, context.currentTime)].map((x) => Math.round(x * context.sampleRate))
    const onSamples = safe!.tape(tracks, from - first)
    return { tracks, tap, capture: capture(tap, { channels: CHANNELS, start: from / context.sampleRate, onSamples }) }
  }
  // An orbit is there from its first note on, and can go to another track later. A track keeps its tape when it gets another
  // orbit, and tracks that share one also share a tape.
  const listenToTracks = (r: Recording, tapes: Tape[]) => {
    for (const [orbit, { output }] of Object.entries(strudel.audioController()?.nodes ?? {})) {
      const names = audio.tracksOn(+orbit)
      if (!output || !names.length) continue
      const before = r.heard.get(output)
      const isOn = ({ tracks }: Tape) => names.some((name) => tracks.has(name))
      let tape = before && isOn(before) ? before : tapes.find(isOn)
      if (!tape) tapes.push((tape = createTape(r)))
      names.forEach((name) => tape.tracks.add(name))
      if (tape === before) continue
      if (before) output.disconnect(before.tap)
      output.connect(tape.tap)
      r.heard.set(output, tape)
    }
  }

  // Strudel makes a new output when it resets its audio, and the recording goes on with that one
  const listen = (r: Recording) => {
    const ctrl = strudel.audioController()
    const output = ctrl?.output?.destinationGain
    if (ctrl?.audioContext !== r.context || !output) return
    if (r.tapes && r.safe && r.end === Infinity) listenToTracks(r, r.tapes)
    if (output === r.output) return
    output.connect(r.tap)
    r.output = output
  }
  const timer = setInterval(() => now && listen(now), 15)

  const start = async (withTracks: boolean) => {
    const context = strudel.audioController()?.audioContext
    if (!context) return
    const tap = createTap(context)
    const recording: Recording = { context, start: Infinity, end: Infinity, size: 0, tap, heard: new Map() }
    if (withTracks) recording.tapes = []
    now = recording
    try {
      listen(recording)
      await prepareCapture(context)
      if (now !== recording || recording.end < Infinity) return // stopped in the meantime
      recording.start = context.currentTime
      recording.safe = createSafe(context.sampleRate, CHANNELS)
      const keep = recording.safe.tape()
      const onSamples = (samples: Float32Array) => {
        keep(samples)
        recording.size += samples.byteLength
        if (recording.size > LARGEST && recording.end === Infinity) {
          void end().then((full) => full && save(full))
          say('recording is full')
        }
      }
      recording.capture = capture(tap, { channels: CHANNELS, start: recording.start, onSamples })
      listen(recording)
    } catch (err) {
      now = null
      console.warn('mixer: could not record:', err)
      say('could not record, see the console')
    }
  }

  const save = ({ rate, sounds, day, remove }: Recorded) => {
    sounds.forEach(({ tracks, parts }, i) => {
      const name = ['recording-' + day, ...(tracks ? [tracks.join(' + ').replace(/[\\/:*?"<>|]/g, '-')] : [])].join(' ')
      const file = wav(parts, { channels: CHANNELS, rate })
      if (i) setTimeout(() => download(name + '.wav', file), i * BETWEEN)
      else download(name + '.wav', file)
    })
    const count = sounds.length - 1
    say('recording saved' + (count ? `, and ${count} track${count > 1 ? 's' : ''}` : ''))
    remove()
  }
  const remove = (recording: Recorded) => {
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

  const end = async (): Promise<Recorded | null> => {
    const recording = now
    if (!recording || recording.end < Infinity) return null
    const { safe, context, tap, tapes = [], heard } = recording
    const at = (recording.end = context.currentTime)
    await Promise.all([recording.capture, ...tapes.map(({ capture }) => capture)].map((one) => one?.stopAt(at)))
    const ways: [AudioNode | undefined, AudioNode][] = [...heard].map(([output, tape]) => [output, tape.tap])
    for (const [output, to] of [[recording.output, tap] as const, ...ways])
      try {
        output?.disconnect(to)
      } catch (_) {} // Strudel let go of it already
    if (now === recording) now = null
    if (!safe) return null // it was still getting ready
    return { rate: context.sampleRate, sounds: await safe.sounds(), day: today(), remove: safe.remove }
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
  const press = (withTracks = false) => (now || unsaved ? stop() : void start(withTracks))
  const release = () => void finish(save)
  const stopAndSave = () => {
    stop()
    release()
  }
  mixer.toggleRecording = (withTracks) => {
    press(withTracks)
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
      const rec = (now ? now.tapes : unsaved!.sounds.length > 1) ? 'rec tracks ' : 'rec '
      const text = now
        ? rec + clock(Math.max(0, Math.min(now.context.currentTime, now.end) - now.start))
        : `${rec}${clock(unsaved!.seconds)} cut short, alt+c saves it`
      return [{ text, stop: stopAndSave }]
    },
    undo: () => deleted && { at: deleted.at, run: undo },
    message: latest,
  }
}

export type Recorder = ReturnType<typeof createRecorder>
