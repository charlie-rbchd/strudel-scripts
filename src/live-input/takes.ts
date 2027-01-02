import { clearHint, createMessages, DELETE, inCycles, UNDO } from '../shared/hint'
import type { FeatureContext } from '../feature'
import type { Input } from '.'
import { capture, prepareCapture, type Capture } from '../shared/capture'
import { isControls } from '../shared/controls'
import { extensions, type ArmBinding } from '../shared/extensions'
import { choose, downloadAll, wav } from '../shared/files'
import * as strudel from '../shared/strudel'
import { loadTakes, saveTake } from './take-store'
import { LEAD } from './tuner'

// Takes: the live input, or the tracks that are soloed, recorded in time with the pattern, as sounds that Strudel's
// sampler plays. The live input is recorded before the pitch correction, which then works on them as it does on that.
// Tracks are recorded before the effects on the whole mix, which are on the take as well when it plays.

const FADE = 0.003 // seconds at both ends, so that they don't click
const ATTACK = 0.0005 // and at the start of a track, which may be a drum

export const nameOf = (n: number) => 'take' + n
const slotOf = (n: number) => Number.isInteger(n) && n >= 1 && n <= 9

interface Recording {
  n: number
  tracks: string[] // that it records, or none for the live input
  context?: BaseAudioContext
  start: number // audio time
  end: number
  capture?: Capture
  canceled: boolean
}

type Changes = [n: number, file: Blob | undefined][] // no file clears the take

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
  latency: () => number // seconds by which the live input is behind what you hear
  save: () => void // the settings
}) {
  const takes = new Map<number, Blob>()
  const urls = new Map<number, string>() // each keeps its file in memory until it is let go
  let recording: Recording | null = null
  let last: { at: number; replaced: Changes } | null = null // the last change, until it is undone
  let clears = false // the next digit clears a take
  const { say, latest } = createMessages()
  const length = () => L.takeLen ?? 4 // cycles
  const soloed = () => extensions().find((x) => x.soloed)?.soloed!() ?? []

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

  // Strudel has its own copy of a sound that it loaded, so what plays goes on
  const letGo = (n: number) => {
    if (urls.has(n)) URL.revokeObjectURL(urls.get(n)!)
    urls.delete(n)
  }
  const put = (n: number, file: Blob) => {
    letGo(n)
    takes.set(n, file)
    const url = URL.createObjectURL(file)
    urls.set(n, url)
    strudel.registerSound(nameOf(n), triggerFor(url), { type: 'take' })
    // so that it is ready for its first note. Only while there is audio, as the browser needs a click or a key for that.
    if (strudel.audioController()?.audioContext?.state === 'running')
      globalThis.getSampleBufferSource?.({ s: nameOf(n) }, [url]).catch(() => {})
  }
  const drop = (n: number) => {
    letGo(n)
    takes.delete(n)
    globalThis.soundMap?.setKey(nameOf(n), undefined)
  }
  const change = async (files: Changes) => {
    last = { at: performance.now(), replaced: files.map(([n]) => [n, takes.get(n)]) }
    files.forEach(([n, file]) => (file ? put(n, file) : drop(n)))
    await Promise.all(files.map(([n, file]) => saveTake(n, file))).catch((err) => {
      console.warn('live input: the takes only stay like this until you reload the page:', err)
    })
  }

  // --- recording one

  const cancel = () => {
    if (!recording) return
    say(`take ${recording.n} canceled`)
    recording.canceled = true
    void recording.capture?.stopAt(0)
    recording = null
  }

  // the input is gone. A recording that didn't start yet may be what is opening it.
  const lost = () => {
    if (recording?.capture && !recording.tracks.length) cancel()
  }

  // what a recording listens to, and how much later that is than what you hear
  const sourceOf = async ({ tracks }: Recording) => {
    if (tracks.length) {
      const mix = strudel.audioController()?.output?.channelMerger
      if (!mix || !strudel.scheduler()) throw new Error('nothing plays')
      return { source: mix, latency: 0, channels: 2 }
    }
    await turnOn()
    const { gain } = L
    if (!gain) throw new Error('the live input is not running')
    return { source: gain, latency: latency(), channels: 1 }
  }
  // from the next cycle that is a multiple of its length, so that it plays where it was sung
  const record = async (n: number, cycles = length()) => {
    if (!slotOf(n)) return console.warn('live input: takes go from 1 to 9')
    const again = recording?.n === n
    cancel()
    if (again) return
    const r: Recording = { n, tracks: soloed(), start: Infinity, end: Infinity, canceled: false }
    recording = r
    try {
      const { source, latency, channels } = await sourceOf(r)
      const context = (r.context = source.context)
      await prepareCapture(context)
      if (r.canceled) return
      const s = strudel.scheduler()
      const first = s && Math.ceil((strudel.heardNow(s) + 0.02 * s.cps) / cycles) * cycles
      r.start = s ? strudel.heardAt(s, first!) : context.currentTime + 0.05
      r.end = r.start + cycles / strudel.cps()
      const blocks: Float32Array[] = []
      r.capture = capture(source, { channels, start: r.start + latency, onSamples: (block) => blocks.push(block) })
      await r.capture.stopAt(r.end + latency)
      if (r.canceled) return
      recording = null
      const rate = context.sampleRate
      const samples = new Float32Array(blocks.reduce((sum, block) => sum + block.length, 0))
      blocks.reduce((at, block) => (samples.set(block, at), at + block.length), 0)
      const fades = [r.tracks.length ? ATTACK : FADE, FADE].map((seconds) => Math.round(seconds * rate) * channels)
      for (let i = 0; i < samples.length; i++) {
        const frame = i - (i % channels)
        const left = samples.length - channels - frame
        samples[i] *= Math.min(1, frame / fades[0], left / fades[1])
      }
      await change([[n, wav([samples], { channels, rate })]])
      say(`s("${nameOf(n)}") is ready`)
    } catch (err) {
      if (recording === r) recording = null
      console.warn('live input: could not record a take:', err)
      say('could not record, see the console')
    }
  }

  // --- the rest

  const undo = async () => {
    if (!last) return
    const { replaced } = last
    const done = change(replaced)
    last = null
    await done
    say(replaced.map(([n, file]) => `take ${n} is ${file ? 'back' : 'gone'}`).join(', '))
  }
  const clear = async (...numbers: number[]) => {
    const there = numbers.filter((n) => takes.has(n))
    if (!there.length) return say('no take to clear')
    await change(there.map((n) => [n, undefined]))
    say(there.length > 1 ? 'all takes cleared' : `take ${there[0]} cleared`, UNDO)
  }
  const clearAll = () => clear(...takes.keys())
  // a file for each, named as importing them expects
  const exportAll = () => {
    if (!takes.size) return say('no takes to export')
    const typeOf = (file: Blob) => (file instanceof File && /\.\w+$/.exec(file.name)?.[0]) || '.wav'
    downloadAll([...takes].map(([n, file]) => [nameOf(n) + typeOf(file), file]))
    say('takes exported')
  }
  // Files called take1 to take9 go where they say, and others where there is room
  const importFiles = async () => {
    const files = await choose('audio/*', true)
    const added = new Map<number, Blob>()
    for (const file of files) {
      const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !takes.has(n) && !added.has(n))
      const n = Number(/^take([1-9])\b/i.exec(file.name)?.[1] ?? free)
      if (slotOf(n)) added.set(n, file)
    }
    if (added.size) await change([...added])
    const left = files.length - added.size
    const names = [...added.keys()].map((n) => `s("${nameOf(n)}")`)
    say(
      [names.length && 'ready: ' + names.join(' '), left && `no room for ${left} of the files`]
        .filter(Boolean)
        .join(', '),
    )
  }
  const setLength = (cycles: number) => {
    L.takeLen = Math.min(64, Math.max(1, Math.round(cycles) || 1))
    save()
  }

  loadTakes()
    .then((all) => all.forEach(([n, file]) => !takes.has(n) && put(n, file)))
    .catch(() => {}) // no storage: they last until the page is reloaded
  rt.onCleanup(cancel)
  rt.onCleanup(() => [...urls.keys()].forEach(letGo))

  const clearStep = () => {
    if (clears) void clearAll() // the second time
    clears = !clears
  }
  const keepAll = () => {
    clears = false
  }
  const arm: ArmBinding = {
    code: 'KeyT',
    label: 'T',
    doc: 'takes',
    more: [
      ['+1-9', 'record the input or what is soloed, again to cancel'],
      ['- =', 'how many cycles'],
      ['+Delete', 'clear (twice = all)'],
      ['+E', 'export'],
      ['+I', 'import'],
    ],
    hint: () =>
      clears
        ? clearHint('takes')
        : {
            title: 'TAKE',
            keys: [
              ['1-9', `record ${soloed().join(' + ') || 'the input'}`],
              ['- =', inCycles(length())],
              [DELETE, 'clear'],
              ['E', 'export'],
              ['I', 'import'],
            ],
          },
    digit(n) {
      const clearing = clears
      clears = false
      if (n > 0) return clearing ? clear(n) : record(n)
    },
    keys: {
      Minus: () => setLength(length() / 2),
      Equal: () => setLength(length() * 2),
      Backspace: clearStep,
      Delete: clearStep,
      KeyE: exportAll,
      KeyI: () => void importFiles(),
    },
    repeats: ['Minus', 'Equal'],
    up: keepAll,
    reset: keepAll,
    stray: keepAll, // any other key cancels a pending clear
    message: latest,
  }

  return {
    arm,
    undo: () => last && { at: last.at, run: undo },
    lost,
    cancel,
    // for the mode line
    status() {
      if (!recording) return ''
      const { n, tracks, context, start, end } = recording
      const now = context?.currentTime ?? 0
      const take = [`take ${n}`, ...(tracks.length ? [`of ${tracks.join(' + ')}`] : [])].join(' ')
      const cycles = (seconds: number) => (Math.max(0, seconds) * strudel.cps()).toFixed(1)
      if (start === Infinity) return take
      return now < start ? `${take} in ${cycles(start - now)}` : `${take}: ${cycles(end - now)} left`
    },
    api: {
      recordTake: record,
      setTakeLen: setLength,
      clearTake: (n: number) => clear(n),
      clearTakes: clearAll,
      undoTake: undo,
      exportTakes: exportAll,
      importTakes: importFiles,
      takes: () => [...takes.keys()].sort(),
    },
  }
}

export type Takes = ReturnType<typeof createTakes>
