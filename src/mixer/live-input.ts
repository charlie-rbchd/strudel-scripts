import type { FeatureContext } from '../feature'
import type { State } from './state'
import type { Mixer } from './types'
import type { Prefs } from './prefs'
import type { Gating } from './audio'
import * as strudel from './strudel'
import { isControls } from './controls'
import { createLiveTuner } from './live-tuner'

// the microphone, shared by every note
export interface LiveInput {
  stream: MediaStream | null
  source: MediaStreamAudioSourceNode | null
  gain: GainNode | null
  // behind the gain, for the notes that want their pitch corrected, and until when each has notes
  tuners?: Map<string, { node: AudioWorkletNode; until: number }> | null
}

// one note
interface Voice {
  tap: GainNode
  from: AudioNode
  end: number
  done: boolean
  timer: ReturnType<typeof setTimeout> | undefined
  onended?: () => void
}

// Live input: s("liveinput") plays the microphone / line input as a sound
export function createLiveInput({
  rt,
  M,
  mixer,
  prefs,
  audio,
}: {
  rt: FeatureContext
  M: State
  mixer: Mixer
  prefs: Prefs
  audio: Gating
}) {
  const FADE = 0.005 // seconds: attack, release, and the cut when a new note takes over
  // the stream outlives a prebake re-evaluation, so re-running it doesn't re-open the microphone
  const L = (globalThis.__mixerLive ??= { stream: null, source: null, gain: null })
  const tuner = createLiveTuner({ rt, L, audio })
  const addTuner = () => tuner.attach().catch((err) => console.warn('live input: no pitch correction:', err))
  let starting: Promise<void> | null = null
  // the most recent note of each orbit, or notes in case of a chord, so that the next one can take over from it
  const latest = new Map<unknown, { time: number; voices: Voice[] }>()

  const ctxOf = () => strudel.audioController()?.audioContext
  const running = () => !!L.stream?.active && L.gain?.context === ctxOf()

  // a voice is one note: a gain node between the shared input and superdough's chain
  const fade = (voice: Voice, when: number) => {
    if (voice.done) return
    const ctx = voice.tap.context
    const end = Math.max(ctx.currentTime, Math.min(voice.end, when)) // a voice only ever ends earlier
    voice.end = end
    voice.tap.gain.cancelScheduledValues(end)
    voice.tap.gain.setTargetAtTime(0, end, FADE)
    clearTimeout(voice.timer)
    voice.timer = setTimeout(
      () => {
        // the fade has finished: free everything, on both sides of the tap
        voice.done = true
        try {
          voice.from.disconnect(voice.tap)
        } catch (_) {}
        try {
          voice.tap.disconnect()
        } catch (_) {}
        voice.onended?.()
      },
      (end - ctx.currentTime) * 1000 + 100,
    )
  }

  // called by superdough for every event: (audio time the note starts, event value, onended callback)
  const trigger: Strudel.SoundTrigger = (time, value, onended) => {
    const v = isControls(value) ? value : {}
    let chord = latest.get(v.orbit)
    const before = chord
    if (!chord || Math.abs(chord.time - time) > 0.001) chord = { time, voices: [] }
    const from = tuner.inputFor(v, chord.voices.length, time)
    if (!from) return // input not running: the note is silent
    const ctx = from.context
    const tap = ctx.createGain()
    tap.gain.value = 0
    tap.gain.setValueAtTime(0, time)
    tap.gain.linearRampToValueAtTime(1, time + FADE) // opens exactly when the note starts, without a click
    audio.nativeConnect.call(from, tap)
    const voice: Voice = { tap, from, end: Infinity, done: false, timer: undefined, onended }
    if (before !== chord) before?.voices.forEach((other) => fade(other, time)) // this note takes over from them
    chord.voices.push(voice)
    latest.set(v.orbit, chord)
    // superdough leaves it to the sound to end by itself
    if (typeof v.duration === 'number') fade(voice, time + v.duration)
    return {
      node: tap,
      nodes: { liveInput: tap },
      stop: (when?: number) => fade(voice, when ?? ctx.currentTime),
    }
  }

  const release = () => {
    tuner.release()
    try {
      L.source?.disconnect()
    } catch (_) {}
    try {
      L.gain?.disconnect()
    } catch (_) {}
    L.stream?.getTracks().forEach((t) => t.stop())
    L.stream = L.source = L.gain = null
    latest.clear()
  }

  // deviceId is optional, see mixer.liveInput.devices()
  const start = (deviceId?: string): Promise<void> => {
    if (starting) return starting
    if (running() && !deviceId) return Promise.resolve()
    starting = (async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('getUserMedia is unavailable')
      const ctx = ctxOf()
      if (!ctx) throw new Error('the superdough audio controller is not ready')
      release() // a new device, or a new audio context
      if (ctx.state === 'suspended') await ctx.resume()
      L.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          latency: 0, // the shortest that the device can do
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        },
        video: false,
      })
      const source: MediaStreamAudioSourceNode = ctx.createMediaStreamSource(L.stream)
      L.source = source
      L.gain = ctx.createGain()
      L.gain.gain.value = boost()
      audio.nativeConnect.call(source, L.gain)
      await addTuner()
    })()
      .catch((err) => {
        release()
        throw err
      })
      .finally(() => {
        starting = null
      })
    return starting
  }

  // turning it on or off is remembered, also across page reloads
  const remember = (on: boolean) => {
    M.mic = on
    prefs.save()
  }
  // before everything else, so that the pitch of a quiet voice is found too
  const boost = () => 10 ** (M.micBoost / 20)
  const setBoost = (dB: number) => {
    if (!Number.isFinite(dB)) return console.warn('live input: the boost has to be a number, in dB')
    M.micBoost = Math.min(40, Math.max(-40, dB))
    prefs.save()
    L.gain?.gain.setTargetAtTime(boost(), L.gain.context.currentTime, 0.02)
  }
  const turnOn = (deviceId?: string) => start(deviceId).then(() => remember(true))
  const turnOff = () => {
    release()
    remember(false)
  }

  if (running()) addTuner() // it was running before this version of the prebake

  strudel.registerSound('liveinput', trigger, { type: 'synth', prebake: true })

  mixer.liveInput = {
    start: turnOn,
    stop: turnOff,
    toggle: () => (running() ? turnOff() : turnOn().catch((err) => console.warn('live input:', err))),
    setBoost,
    status: () => ({ running: running(), starting: !!starting, boost: M.micBoost }),
    devices: async () =>
      (await navigator.mediaDevices.enumerateDevices())
        .filter((d) => d.kind === 'audioinput')
        .map((d) => ({ id: d.deviceId, label: d.label })),
  }

  // a real teardown closes the microphone, a re-install keeps it open
  rt.onCleanup(() => {
    if (!rt.reinstalling) release()
  })

  // start by itself only if it was left on, and never prompt for the microphone on page load
  navigator.permissions
    ?.query({ name: 'microphone' })
    .then((p) => (M.mic && p.state === 'granted' ? start() : undefined))
    .catch(() => {})
}
