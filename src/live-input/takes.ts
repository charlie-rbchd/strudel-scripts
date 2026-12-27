import type { FeatureContext } from '../feature'
import type { Input } from '.'
import { capture, prepareCapture, type Capture } from '../shared/capture'
import { isControls } from '../shared/controls'
import type { ArmBinding } from '../shared/extensions'
import { choose, download, today, wav, zip } from '../shared/files'
import * as strudel from '../shared/strudel'
import { loadTakes, saveTake } from './take-store'
import { LEAD } from './tuner'

// Takes: the live input, recorded in time with the pattern, as sounds that Strudel's sampler plays.
// They are recorded before the pitch correction, which then works on them as it does on the live input.

const FADE = 0.003 // seconds at both ends, so that they don't click

export const nameOf = (n: number) => 'take' + n
const slotOf = (n: number) => Number.isInteger(n) && n >= 1 && n <= 9

interface Recording {
  n: number
  start: number // audio time
  end: number
  capture?: Capture
  canceled: boolean
}

export function createTakes({
  rt,
  L,
  tuner,
  turnOn,
  latency,
  save,
}: {
  rt: FeatureContext
  L: Input
  tuner: ReturnType<typeof import('./tuner').createTuner>
  turnOn: () => Promise<void> // the live input
  latency: () => number | undefined // of the input
  save: () => void // the settings
}) {
  const takes = new Map<number, Blob>()
  let recording: Recording | null = null
  let replaced: { n: number; file: Blob | undefined } | null = null
  let said = { text: '', until: 0 }
  const say = (text: string) => {
    said = { text, until: performance.now() + 4000 }
  }
  const length = () => L.takeLen ?? 4 // cycles

  // --- playing them

  const chords = new Map<unknown, { time: number; notes: number }>() // the latest of each orbit
  const triggerFor =
    (url: string): Strudel.SoundTrigger =>
    async (time, value, onended = () => {}) => {
      const v = isControls(value) ? value : {}
      const play = globalThis.onTriggerSample
      const context = strudel.audioController()?.audioContext
      if (!play || !context) return
      if (!tuner.isTuned(v)) return play(time, v, onended, [url])
      // a note is where the voice goes, and doesn't change how fast the take plays
      const { note, freq, ...rest } = v
      await tuner.prepare(context)
      // early, so that its pitch is known by the time it is heard, unless it is too late for that
      const lead = time - LEAD > context.currentTime + 0.005 ? LEAD : 0
      const handle = await play(time - lead, rest, () => setTimeout(done, (lead + 0.1) * 1000), [url])
      if (!handle) return
      const before = chords.get(v.orbit)
      const notes = before && Math.abs(before.time - time) < 0.001 ? before.notes : 0
      chords.set(v.orbit, { time, notes: notes + 1 })
      const singer = tuner.forNote({ ...rest, note, freq }, handle.node, { n: notes, lead })
      const done = () => {
        singer.release()
        onended()
      }
      return { ...handle, node: singer.node }
    }

  const put = (n: number, file: Blob) => {
    takes.set(n, file)
    const url = URL.createObjectURL(file)
    strudel.registerSound(nameOf(n), triggerFor(url), { type: 'take' })
    // so that it is ready for its first note. Only while there is audio: this would open it.
    if (L.gain) globalThis.getSampleBufferSource?.({ s: nameOf(n) }, [url]).catch(() => {})
  }
  const keep = async (n: number, file: Blob) => {
    replaced = { n, file: takes.get(n) }
    put(n, file)
    await saveTake(n, file).catch((err) => {
      console.warn('live input: the take is only kept until you reload the page:', err)
    })
  }

  // --- recording one

  const cancel = () => {
    if (!recording) return
    recording.canceled = true
    void recording.capture?.stopAt(0)
    recording = null
  }

  // the input is gone. A recording that didn't start yet may be what is opening it.
  const lost = () => {
    if (recording?.capture) cancel()
  }

  // from the next cycle that is a multiple of its length, so that it plays where it was sung
  const record = async (n: number, cycles = length()) => {
    if (!slotOf(n)) return console.warn('live input: takes go from 1 to 9')
    const again = recording?.n === n
    cancel()
    if (again) return say(`take ${n} canceled`)
    const r: Recording = { n, start: Infinity, end: Infinity, canceled: false }
    recording = r
    try {
      await turnOn()
      const { gain } = L
      if (!gain) throw new Error('the live input is not running')
      const { context } = gain
      await prepareCapture(context)
      if (r.canceled) return
      const s = strudel.scheduler()
      const first = s && Math.ceil((strudel.heardNow(s) + 0.02 * s.cps) / cycles) * cycles
      r.start = s ? strudel.heardAt(s, first!) : context.currentTime + 0.05
      r.end = r.start + cycles / strudel.cps()
      // what you sing goes with what you hear, which is late, and then takes a moment to come in
      const late = ((context as AudioContext).outputLatency || 0) + (latency() ?? 0)
      const blocks: Float32Array[] = []
      r.capture = capture(gain, { channels: 1, start: r.start + late, onSamples: (block) => blocks.push(block) })
      await r.capture.stopAt(r.end + late)
      if (r.canceled) return
      recording = null
      const rate = context.sampleRate
      const samples = new Float32Array(blocks.reduce((sum, block) => sum + block.length, 0))
      blocks.reduce((at, block) => (samples.set(block, at), at + block.length), 0)
      const fade = Math.round(FADE * rate)
      for (let i = 0; i < fade && i < samples.length; i++) {
        samples[i] *= i / fade
        samples[samples.length - 1 - i] *= i / fade
      }
      await keep(n, wav([samples], { channels: 1, rate }))
      say(`s("${nameOf(n)}") is ready`)
    } catch (err) {
      if (recording === r) recording = null
      console.warn('live input: could not record a take:', err)
      say('could not record, see the console')
    }
  }

  // --- the rest

  const undo = async () => {
    if (!replaced?.file) return say('no take to bring back')
    const { n, file } = replaced
    await keep(n, file)
    say(`the previous take ${n} is back`)
  }
  const exportAll = async () => {
    if (!takes.size) return say('no takes to export')
    const files = [...takes].sort(([a], [b]) => a - b)
    const typeOf = (file: Blob) => (file instanceof File && /\.\w+$/.exec(file.name)?.[0]) || '.wav'
    download(`takes-${today()}.zip`, await zip(files.map(([n, f]) => ({ name: nameOf(n) + typeOf(f), content: f }))))
    say('takes exported')
  }
  // Files called take1 to take9 go where they say, and others where there is room
  const importFiles = async () => {
    const files = await choose('audio/*', true)
    const added: number[] = []
    for (const file of files) {
      const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !takes.has(n))
      const n = Number(/^take([1-9])\b/i.exec(file.name)?.[1] ?? free)
      if (!slotOf(n)) return say(`no room for ${files.length - added.length} of the files`)
      await keep(n, file)
      added.push(n)
    }
    if (added.length) say('ready: ' + added.map((n) => `s("${nameOf(n)}")`).join(' '))
  }
  const setLength = (cycles: number) => {
    L.takeLen = Math.min(64, Math.max(1, Math.round(cycles) || 1))
    save()
  }

  loadTakes()
    .then((all) => all.forEach(([n, file]) => !takes.has(n) && put(n, file)))
    .catch(() => {}) // no storage: they last until the page is reloaded
  rt.onCleanup(cancel)

  const arm: ArmBinding = {
    code: 'KeyV',
    label: 'V',
    doc: 'voice takes: +1-9 record, again to cancel · - = how many cycles · +Z bring back the one it replaced · +E export · +I import',
    hint: () => `<b>TAKE</b> press 1-9 to record ${length()} cycles, - = to change`,
    digit: (n) => (n > 0 ? record(n) : undefined),
    keys: {
      Minus: () => setLength(length() / 2),
      Equal: () => setLength(length() * 2),
      KeyZ: () => void undo(),
      KeyE: () => void exportAll(),
      KeyI: () => void importFiles(),
    },
    toast: () => (performance.now() < said.until ? said.text : null),
  }

  return {
    arm,
    lost,
    // for the mode line
    status() {
      if (!recording) return ''
      const now = L.gain?.context.currentTime ?? 0
      const { n, start, end } = recording
      const cycles = (seconds: number) => (Math.max(0, seconds) * strudel.cps()).toFixed(1)
      if (start === Infinity) return `take ${n}`
      return now < start ? `take ${n} in ${cycles(start - now)}` : `TAKE ${n}: ${cycles(end - now)} left`
    },
    api: {
      recordTake: record,
      setTakeLen: setLength,
      undoTake: undo,
      exportTakes: exportAll,
      importTakes: importFiles,
      takes: () => [...takes.keys()].sort(),
    },
  }
}

export type Takes = ReturnType<typeof createTakes>
