import { database } from '../shared/database'

// The files of the takes, by number. In IndexedDB, since localStorage is too small for sound.
const use = database('live-input', 'takes')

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
