import { database } from '../shared/database'
import { today } from '../shared/files'

// Where a recording is while it goes on: in IndexedDB, in parts of a few seconds, so that a crash only loses the last.

const SECONDS = 2 // of a part
export const KEEP = 60_000 // ms after it was saved, since the browser still reads the parts for the download
const use = database('mixer-recording', 'parts')

// what is recorded at once: the mix, and maybe each track
interface Tape {
  tracks?: string[] // that are on it, or none for the mix
  from: number // the frame at which it starts to sound
}
interface Part extends Partial<Tape> {
  rate: number
  day: string // that it was made
  samples: Blob
  tape?: number // the mix is the first, without a number
}
export interface Sound {
  tracks?: string[]
  parts: Blob[]
}
export interface Recorded {
  rate: number
  day: string
  sounds: Sound[] // the mix first. All of them start at the same time.
  remove(): void
}
export interface Unsaved extends Recorded {
  seconds: number
}

const lockOf = (id: number) => 'mixer-recording-' + id
const all = (id: number) => IDBKeyRange.bound([id, 0], [id, Infinity])
const partsOf = (id: number) =>
  use('readonly', (store) => {
    const request = store.getAll(all(id)) as IDBRequest<Part[]>
    return () => request.result
  })
const silence = (bytes: number) => {
  const block = new Blob([new ArrayBuffer(Math.min(bytes, 2 ** 20))]) // the same one again and again, as it can be an hour
  const count = Math.floor(bytes / 2 ** 20)
  return bytes ? [...Array<Blob>(count).fill(block), block.slice(0, bytes - count * 2 ** 20)] : []
}
const SAVED = -1 // instead of the number of a part: tells that the rest can go, should the page close before it does
const removeAll = (id: number) =>
  use('readwrite', (store) => {
    store.delete(IDBKeyRange.bound([id, SAVED], [id, Infinity]))
    return () => {}
  }).catch(() => {})
const waiting = new Map<number, ReturnType<typeof setTimeout>>()
const removeLater = (id: number, then?: () => void) => {
  const mark = use('readwrite', (store) => {
    store.put(true, [id, SAVED])
    return () => {}
  })
  mark.catch(() => {})
  clearTimeout(waiting.get(id)) // asked again: it is still needed for as long
  waiting.set(
    id,
    setTimeout(() => {
      waiting.delete(id)
      void removeAll(id).then(then)
    }, KEEP),
  )
}

export function createSafe(rate: number, channels: number) {
  const id = Date.now()
  const day = today()
  const frame = 4 * channels // bytes
  const tapes: {
    written: Promise<Blob | null>[] // the parts, or null for those that are on disk
    write(): void
    sound(onDisk: () => Promise<Part[]>): Promise<Sound | null>
  }[] = []
  // tells other tabs, and the next run of the prebake, that this one isn't lost. Gone with the page.
  let unlock = () => {}
  void navigator.locks?.request(lockOf(id), () => new Promise<void>((resolve) => (unlock = resolve)))

  return {
    // `late` is how many frames after the others it starts
    tape(tracks?: Set<string>, late = 0) {
      const tape = tapes.length
      let from = late
      let held: Float32Array[] = []
      let frames = 0
      const written: Promise<Blob | null>[] = []
      const about = (): Tape => ({ tracks: tracks && [...tracks], from })
      const write = () => {
        if (!held.length) return
        const samples = new Blob(held as Float32Array<ArrayBuffer>[])
        const key = [id, written.length, ...(tape ? [tape] : [])]
        const part: Part = { rate, day, samples, ...(tape ? { tape } : {}), ...about() }
        held = []
        frames = 0
        const done = use('readwrite', (store) => {
          store.put(part, key)
          return () => null
        })
        written.push(done.catch(() => samples)) // no storage, or it is full: keep it in memory
      }
      // the whole of it, in order
      const sound = async (onDisk: () => Promise<Part[]>) => {
        if (tracks && !written.length) return null // it never played
        const kept = await Promise.all(written)
        const saved = kept.includes(null) ? (await onDisk()).filter((part) => (part.tape ?? 0) === tape) : []
        const parts = kept.map((part) => part ?? saved.shift()!.samples)
        return { tracks: about().tracks, parts: [...silence(from * frame), ...parts] }
      }
      tapes.push({ written, write, sound })
      return (samples: Float32Array) => {
        // the silence before the first sound is only counted
        if (!held.length && !written.length && samples.every((x) => x === 0)) from += samples.length / channels
        else {
          held.push(samples)
          frames += samples.length / channels
          if (frames >= SECONDS * rate) write()
        }
      }
    },
    async sounds() {
      const sounds: (Sound | null)[] = []
      let parts: Promise<Part[]> | undefined // read once for all of them
      tapes.forEach(({ write }) => write())
      await Promise.all(tapes.flatMap(({ written }) => written))
      for (const { sound } of tapes) sounds.push(await sound(() => (parts ??= partsOf(id))))
      return sounds.filter((x) => !!x)
    },
    remove: () => removeLater(id, unlock),
  }
}

// The latest recording that wasn't saved and isn't going on in another tab
export async function findUnsaved(channels: number): Promise<Unsaved | undefined> {
  const keys = await use('readonly', (store) => {
    const request = store.getAllKeys()
    return () => request.result as [number, number, number?][]
  })
  const { held = [] } = (await navigator.locks?.query()) ?? {}
  const going = new Set(held.map(({ name }) => name))
  const lost = keys.filter(([id]) => !going.has(lockOf(id)))
  const saved = new Set(lost.filter(([, n]) => n === SAVED).map(([id]) => id))
  saved.forEach((id) => void removeAll(id))
  const id = Math.max(...lost.map(([id]) => id).filter((id) => !saved.has(id)))
  if (id === -Infinity) return
  const found = await partsOf(id)
  const { rate, day } = found[0]
  const frame = 4 * channels
  const tapes = new Map<number, Part[]>()
  found.forEach((part) => tapes.set(part.tape ?? 0, [...(tapes.get(part.tape ?? 0) ?? []), part]))
  const sounds = [...tapes]
    .sort(([a], [b]) => a - b)
    .map(([, parts]): Sound => {
      const { tracks, from = 0 } = parts.at(-1)! // the latest knows all of its tracks
      return { tracks, parts: [...silence(from * frame), ...parts.map(({ samples }) => samples)] }
    })
  const seconds = sounds[0].parts.reduce((sum, { size }) => sum + size, 0) / frame / rate
  return { rate, day, seconds, sounds, remove: () => removeLater(id) }
}
