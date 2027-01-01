import { afterEach, beforeEach, vi } from 'vitest'

// As much of IndexedDB as src/shared/database.ts uses, in memory, since jsdom has none. And the files that are downloaded
// or chosen, which jsdom can't do either.

type Key = string | number | number[]
interface Range {
  from: number[]
  to: number[]
}
const compare = (a: Key, b: Key): number => {
  if (!Array.isArray(a) || !Array.isArray(b)) return a < b ? -1 : a > b ? 1 : 0
  return a.slice(0, b.length).map((x, i) => x - b[i]).find((x) => x) ?? a.length - b.length // prettier-ignore
}
const isIn = (key: Key, range: Key | Range) =>
  typeof range === 'object' && 'from' in range
    ? compare(key, range.from) >= 0 && compare(key, range.to) <= 0
    : compare(key, range) === 0

type Entries = [Key, unknown][]
function storeOf(all: Entries, done: (() => void)[]) {
  const find = (range?: Key | Range) => all.filter(([key]) => range === undefined || isIn(key, range))
  const remove = (range: Key | Range) => find(range).forEach((entry) => all.splice(all.indexOf(entry), 1))
  const request = (result: unknown) => {
    const made: { result: unknown; onsuccess?: () => void } = { result }
    done.push(() => made.onsuccess?.())
    return made
  }
  return {
    get: (key: Key) => request(find(key)[0]?.[1]),
    getAll: (range?: Range) => request(find(range).map(([, value]) => value)),
    getAllKeys: () => request(find().map(([key]) => key)),
    delete: remove,
    put(value: unknown, key: Key) {
      remove(key)
      all.push([key, value])
      all.sort(([a], [b]) => compare(a, b))
    },
  }
}

const stores = new Map<string, Entries>()
// what is in a database
export const stored = (name: string) => stores.get(name) ?? []
let isBroken = false
export const breakStorage = () => (isBroken = true)

const open = (name: string) => {
  const request: Record<string, any> = {}
  queueMicrotask(() => {
    if (isBroken) {
      request.error = new Error('no storage')
      return request.onerror()
    }
    const isNew = !stores.has(name)
    if (isNew) stores.set(name, [])
    request.result = {
      createObjectStore: () => {},
      close: () => {},
      transaction() {
        const done: (() => void)[] = []
        const transaction: Record<string, any> = { objectStore: () => storeOf(stores.get(name)!, done) }
        queueMicrotask(() => {
          for (const fn of done) fn()
          transaction.oncomplete()
        })
        return transaction
      },
    }
    if (isNew) request.onupgradeneeded()
    request.onsuccess()
  })
  return request
}

export const downloads: string[] = [] // their names
export const files = new Map<string, Blob>() // by address
export let chosen: File[] = []
export const choose = (...names: File[]) => (chosen = names)

export function useStorage() {
  beforeEach(() => {
    stores.clear()
    files.clear()
    isBroken = false
    downloads.length = 0
    chosen = []
    let count = 0
    vi.stubGlobal('indexedDB', { open })
    vi.stubGlobal('IDBKeyRange', { bound: (from: number[], to: number[]): Range => ({ from, to }) })
    URL.createObjectURL = (file) => {
      files.set(`blob:${++count}`, file as Blob)
      return `blob:${count}`
    }
    URL.revokeObjectURL = (url) => void files.delete(url)
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', { value: chosen })
      this.onchange?.(new Event('change'))
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
}
// everything that waits for storage is done
export const settled = async () => {
  for (let i = 0; i < 100; i++) await Promise.resolve()
}
