// The files of the takes, by number. In IndexedDB, since localStorage is too small for sound.
const STORE = 'takes'

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('live-input', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

async function use<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => () => T): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode)
      const result = fn(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(result())
      transaction.onerror = transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

export const saveTake = (n: number, file: Blob | undefined) =>
  use('readwrite', (store) => {
    if (file) store.put(file, n)
    else store.delete(n)
    return () => {}
  })

export const loadTakes = () =>
  use('readonly', (store) => {
    const [names, files] = [store.getAllKeys(), store.getAll()]
    return () => names.result.map((n, i): [number, Blob] => [Number(n), files.result[i]])
  })
