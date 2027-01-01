import type { FeatureContext } from '../feature'
import { addToReference } from '../shared/reference'
import { LIVE_INPUT_DOCS } from './reference'
import { isControls } from '../shared/controls'
import { extend } from '../shared/extensions'
import * as strudel from '../shared/strudel'
import { installFollow } from './follow'
import { loadPrefs, savePrefs } from './prefs'
import { createTakes } from './takes'
import { createTuner, NO_GATE, type Tuner } from './tuner'
import { installVocoder } from './vocoder-effect'

// The console API, globalThis.liveInput
export interface LiveInput {
  start(deviceId?: string): Promise<void>
  stop(): void
  toggle(): void
  setBoost(dB: number): void
  setGate(dB: number): void
  status(): { running: boolean; starting: boolean; boost: number; gate: number; latency?: number }
  devices(): Promise<{ id: string; label: string }[]>
  recordTake(n: number, cycles?: number): Promise<void>
  setTakeLen(cycles: number): void
  clearTake(n: number): Promise<void>
  clearTakes(): Promise<void>
  undoTake(): Promise<void>
  exportTakes(): void
  importTakes(): Promise<void>
  takes(): number[]
}

// What survives a re-evaluation: the microphone, shared by every note
export interface Input {
  stream: MediaStream | null
  source: MediaStreamAudioSourceNode | null
  gain: GainNode | null
  // behind the gain, for the notes that want their pitch corrected
  tuners?: Map<string, Tuner> | null
  ear?: AudioWorkletNode | null // tells which note is sung
  gateNode?: AudioWorkletNode | null // in front of the gain
  on: boolean // it was left on
  boost: number // dB
  gate?: number // dB, the level below which it is silent
  device?: string // the name of the one that was chosen, if any
  takeLen?: number // cycles that a take lasts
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
export function installLiveInput(rt: FeatureContext) {
  const FADE = 0.005 // seconds: attack, release, and the cut when a new note takes over
  // the stream outlives a prebake re-evaluation, so re-running it doesn't re-open the microphone
  const L = (globalThis.__liveInput ??= { stream: null, source: null, gain: null, ...loadPrefs() })
  const tuner = createTuner({ rt, L })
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
    from.connect(tap)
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
    takes.lost()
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

  const open = (device?: string) =>
    navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        latency: 0, // the shortest that the device can do
        ...(device ? { deviceId: { exact: device } } : {}),
      },
      video: false,
    })
  // By name, since the browser can give a device another id each time the page loads
  const findChosen = async () =>
    (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'audioinput' && d.label === L.device)
  // the device that was chosen before, or the default one while it isn't connected
  const openChosen = async () => {
    if (!L.device) return open()
    let chosen = await findChosen()
    if (chosen) return open(chosen.deviceId)
    const other = await open() // this may ask for permission, and without it, devices have no names
    chosen = await findChosen()
    if (!chosen) {
      console.warn(`live input: "${L.device}" is not there, so this is the default device`)
      return other
    }
    other.getTracks().forEach((t) => t.stop())
    return open(chosen.deviceId)
  }

  // deviceId is optional, see liveInput.devices(). It is remembered, until another one or 'default'.
  const start = (deviceId?: string): Promise<void> => {
    if (starting) return starting
    if (running() && !deviceId) return Promise.resolve()
    starting = (async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('getUserMedia is unavailable')
      const ctx = ctxOf()
      if (!ctx) throw new Error('the superdough audio controller is not ready')
      release() // a new device, or a new audio context
      if (ctx.state === 'suspended') await ctx.resume()
      if (deviceId) {
        const isDefault = deviceId === 'default'
        L.stream = await open(isDefault ? undefined : deviceId)
        L.device = isDefault ? undefined : L.stream.getAudioTracks()[0].label
      } else L.stream = await openChosen()
      const source: MediaStreamAudioSourceNode = ctx.createMediaStreamSource(L.stream)
      L.source = source
      L.gain = ctx.createGain()
      L.gain.gain.value = boost()
      source.connect(L.gain)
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
    L.on = on
    savePrefs(L)
  }
  // before everything else, so that the pitch of a quiet voice is found too
  const boost = () => 10 ** (L.boost / 20)
  const setBoost = (dB: number) => {
    if (!Number.isFinite(dB)) return console.warn('live input: the boost has to be a number, in dB')
    L.boost = Math.min(40, Math.max(-40, dB))
    savePrefs(L)
    L.gain?.gain.setTargetAtTime(boost(), L.gain.context.currentTime, 0.02)
  }
  const setGate = (dB: number) => {
    if (!Number.isFinite(dB)) return console.warn('live input: the gate has to be a number, in dB')
    L.gate = Math.min(0, Math.max(NO_GATE, dB))
    savePrefs(L)
    tuner.setGate()
  }
  const turnOn = (deviceId?: string) => start(deviceId).then(() => remember(true))
  const turnOff = () => {
    release()
    remember(false)
  }
  const inputLatency = () => L.stream?.getAudioTracks?.()[0]?.getSettings().latency // seconds
  // What you sing goes with what you hear, which is late, and then takes a moment to come in
  const latency = () => (ctxOf()?.outputLatency || 0) + (inputLatency() ?? 0)
  const takes = createTakes({ rt, L, tuner, turnOn, latency, save: () => savePrefs(L) })

  installFollow({ rt, L, tuner })
  installVocoder({ rt, L, tuner })

  if (running()) addTuner() // it was running before this version of the prebake

  strudel.registerSound('liveinput', trigger, { type: 'synth', prebake: true })

  const api: LiveInput = {
    start: turnOn,
    stop: turnOff,
    toggle: () => (running() ? turnOff() : turnOn().catch((err) => console.warn('live input:', err))),
    setBoost,
    setGate,
    status: () => ({
      running: running(),
      starting: !!starting,
      boost: L.boost,
      gate: L.gate ?? NO_GATE,
      latency: inputLatency(),
    }),
    devices: async () =>
      (await navigator.mediaDevices.enumerateDevices())
        .filter((d) => d.kind === 'audioinput')
        .map((d) => ({ id: d.deviceId, label: d.label })),
    ...takes.api,
  }

  globalThis.liveInput = api
  addToReference(rt, LIVE_INPUT_DOCS)
  rt.onCleanup(
    extend('live input', {
      status(isSilent) {
        // the countdown of a take is first, so that it doesn't move the microphone
        const take = takes.status()
        const { text, isSung } = tuner.pitch(isSilent)
        const mic = text && isSung ? { text: 'mic ' + text } : { text: 'mic', faint: text }
        return [take ? { text: take, stop: takes.cancel } : [], running() ? { ...mic, stop: turnOff } : []].flat()
      },
      arms: [takes.arm],
      undo: takes.undo,
      keys: {
        KeyM: { label: 'M', doc: 'toggle live input (the microphone, as s("liveinput"))', run: () => api.toggle() },
      },
      live: tuner.live,
      latency: (v) => (running() && (v.s === 'liveinput' || (v.vocoder && v.vocoderbus === undefined)) ? latency() : 0),
      diag: () => ({ inputLatency: inputLatency() }),
    }),
  )

  // a real teardown closes the microphone, a re-install keeps it open
  rt.onCleanup(() => {
    if (rt.reinstalling) return
    release()
    Reflect.deleteProperty(globalThis, 'liveInput')
    Reflect.deleteProperty(globalThis, '__liveInput')
  })

  // start by itself only if it was left on, and never prompt for the microphone on page load
  navigator.permissions
    ?.query({ name: 'microphone' })
    .then((p) => (L.on && p.state === 'granted' ? start() : undefined))
    .catch(() => {})
}
