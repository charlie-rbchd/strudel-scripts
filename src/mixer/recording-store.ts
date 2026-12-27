import { database } from '../shared/database'
import { today } from '../shared/files'

// Where a recording is while it goes on: in IndexedDB, in parts of a few seconds, so that a crash only loses the last.

const SECONDS = 2 // of a part
export const KEEP = 60_000 // ms after it was saved, since the browser still reads the parts for the download
const use = database('mixer-recording', 'parts')

interface Part {
  rate: number
  day: string // that it was made
  samples: Blob
}
export interface Unsaved {
  rate: number
  day: string
  seconds: number
  parts: Blob[]
  remove(): void
}

const lockOf = (id: number) => 'mixer-recording-' + id
const all = (id: number) => IDBKeyRange.bound([id, 0], [id, Infinity])
const partsOf = (id: number) =>
  use('readonly', (store) => {
    const request = store.getAll(all(id)) as IDBRequest<Part[]>
    return () => request.result
  })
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
  let held: Float32Array[] = []
  let frames = 0
  const written: Promise<Blob | null>[] = [] // the parts, or null for those that are on disk
  // tells other tabs, and the next run of the prebake, that this one isn't lost. Gone with the page.
  let unlock = () => {}
  void navigator.locks?.request(lockOf(id), () => new Promise<void>((resolve) => (unlock = resolve)))

  const write = () => {
    if (!held.length) return
    const samples = new Blob(held as Float32Array<ArrayBuffer>[])
    const key = [id, written.length]
    held = []
    frames = 0
    const done = use('readwrite', (store) => {
      store.put({ rate, day, samples } satisfies Part, key)
      return () => null
    })
    written.push(done.catch(() => samples)) // no storage, or it is full: keep it in memory
  }
  return {
    add(samples: Float32Array) {
      held.push(samples)
      frames += samples.length / channels
      if (frames >= SECONDS * rate) write()
    },
    // the whole of it, in order
    async parts(): Promise<Blob[]> {
      write()
      const kept = await Promise.all(written)
      const onDisk = kept.includes(null) ? await partsOf(id) : []
      return kept.map((part) => part ?? onDisk.shift()!.samples)
    },
    remove: () => removeLater(id, unlock),
  }
}

// The latest recording that wasn't saved and isn't going on in another tab
export async function findUnsaved(channels: number): Promise<Unsaved | undefined> {
  const keys = await use('readonly', (store) => {
    const request = store.getAllKeys()
    return () => request.result as [number, number][]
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
  const parts = found.map(({ samples }) => samples)
  const seconds = parts.reduce((sum, { size }) => sum + size, 0) / 4 / channels / rate
  return { rate, day, seconds, parts, remove: () => removeLater(id) }
}
