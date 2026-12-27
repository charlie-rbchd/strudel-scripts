// IndexedDB, for what is too large for localStorage. Each database has one store, and is only open while it is used.
const open = (name: string, store: string) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(store)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

// `fn` makes requests, and returns a function that gives the result once they are done
export const database =
  (name: string, store: string) =>
  async <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => () => T): Promise<T> => {
    const db = await open(name, store)
    try {
      return await new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode)
        const result = fn(transaction.objectStore(store))
        transaction.oncomplete = () => resolve(result())
        transaction.onerror = transaction.onabort = () => reject(transaction.error)
      })
    } finally {
      db.close()
    }
  }
