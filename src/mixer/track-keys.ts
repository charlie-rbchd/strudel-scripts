import type { Mark, State } from './state'
import type { MixStore } from './mix-store'
import type { Evaluation } from './evaluation'
import { blocksOf, type Block } from './source'
import * as strudel from './strudel'

// Track keys: what mutes, solos and scenes know a track by.
//
// A named track has its name. The unnamed ones get a number, which stays with their code when blocks are
// added, removed or moved around them. When a name changes but the code doesn't, what is stored under the
// old name moves to the new one. In doubt, nothing moves.

export interface Known {
  key: string
  code: string
  body: string
  gone?: boolean // not in the code now, but a mix or a scene still has something about it
}
export interface Found extends Block {
  key: string
}
export interface Move {
  from: string
  to: string
  knobs: boolean // the names of its knobs changed along with it
}

// '_name' / 'name_' -> muted, 'S$' -> solo ('S' only counts when followed by $,
// so a track called Snare: isn't mistaken for a solo)
export const parseId = (id: unknown): { name: unknown; mark: Mark } => {
  if (typeof id !== 'string') return { name: id, mark: null }
  if (id.startsWith('_')) return { name: id.slice(1), mark: 'mute' }
  if (id.endsWith('_')) return { name: id.slice(0, -1), mark: 'mute' }
  if (id.startsWith('S$')) return { name: id.slice(1), mark: 'solo' }
  return { name: id, mark: null }
}
const nameOf = (id: string) => String(parseId(id).name)
const isUnnamed = (name: unknown) => name === undefined || name === '' || name === '$'
const isNumbered = (key: string) => /^\$\d+$/.test(key)

// the lowest number that no track has
const freeKey = (taken: Set<string>) => {
  let n = 0
  while (taken.has('$' + n)) n++
  taken.add('$' + n)
  return '$' + n
}

// the longest list of pairs that are the same and in the same order in both
function inOrder<A, B>(as: A[], bs: B[], same: (a: A, b: B) => boolean): [number, number][] {
  const best = Array.from({ length: as.length + 1 }, () => Array<number>(bs.length + 1).fill(0))
  for (let a = as.length - 1; a >= 0; a--)
    for (let b = bs.length - 1; b >= 0; b--)
      best[a][b] = same(as[a], bs[b]) ? best[a + 1][b + 1] + 1 : Math.max(best[a + 1][b], best[a][b + 1])
  const pairs: [number, number][] = []
  for (let a = 0, b = 0; a < as.length && b < bs.length;) {
    if (same(as[a], bs[b])) pairs.push([a++, b++])
    else if (best[a + 1][b] >= best[a][b + 1]) a++
    else b++
  }
  return pairs
}

// Gives each block of the new code a key, by what the tracks of the code before it were.
export function matchTracks(known: Known[], blocks: Block[]): { found: Found[]; moves: Move[] } {
  const before = known.filter((k) => !k.gone)
  const keys: (string | undefined)[] = blocks.map(({ id }) => (isUnnamed(nameOf(id)) ? undefined : nameOf(id)))
  const named = keys.map((key) => key !== undefined)
  const left = new Set(known.filter((k) => !keys.includes(k.key))) // tracks that nothing in the new code is yet
  const take = (i: number, k: Known) => {
    keys[i] = k.key
    left.delete(k)
  }

  // unnamed blocks with the same code: first those in the same order, then those that moved or came back
  const pairs = inOrder(before, blocks, (k, b) =>
    isUnnamed(nameOf(b.id)) ? isNumbered(k.key) && k.code === b.code : k.key === nameOf(b.id),
  )
  pairs.forEach(([k, b]) => named[b] || take(b, before[k]))
  blocks.forEach((b, i) => {
    const same = keys[i] === undefined && [...left].find((k) => isNumbered(k.key) && k.code === b.code)
    if (same) take(i, same)
  })

  // blocks that got a name, lost it or changed it: only when one went, and one with the same code came
  const moves: (Omit<Move, 'to'> & { i: number })[] = []
  const isNew = (i: number) => keys[i] === undefined || (named[i] && !known.some((k) => k.key === keys[i]))
  const alike = (k: Known, b: Block) => k.code === b.code || k.body === b.body
  const came = blocks.map((_, i) => i).filter(isNew)
  came.forEach((i) => {
    const from = [...left].filter((k) => alike(k, blocks[i]))
    if (from.length !== 1 || came.filter((j) => alike(from[0], blocks[j])).length !== 1) return
    moves.push({ from: from[0].key, i, knobs: from[0].code !== blocks[i].code })
  })
  moves.forEach(({ from }) => left.forEach((k) => k.key === from && left.delete(k)))
  const moved = new Set(moves.map(({ i }) => i))

  // unnamed blocks whose code was edited: they are still between the same neighbors
  blocks.forEach((_, i) => {
    if (keys[i] !== undefined || moved.has(i)) return
    const after = pairs.filter(([, b]) => b < i).at(-1)?.[0] ?? -1
    const until = pairs.find(([, b]) => b > i)?.[0] ?? before.length
    const at = before.findIndex((k, j) => j > after && j < until && isNumbered(k.key) && left.has(k))
    if (at < 0) return
    take(i, before[at])
    pairs.push([at, i])
    pairs.sort((x, y) => x[1] - y[1])
  })

  const taken = new Set([...known.map((k) => k.key), ...keys.filter((k) => k !== undefined)])
  const found = blocks.map((b, i) => ({ ...b, key: keys[i] ?? freeKey(taken) }))
  return { found, moves: moves.map(({ i, ...move }) => ({ ...move, to: found[i].key })) }
}

export function createTrackKeys({
  M,
  store,
  evaluation,
  persistScenes,
}: {
  M: State
  store: MixStore
  evaluation: Evaluation
  persistScenes: () => void
}) {
  const STORAGE_KEY = 'mixer-tracks'
  type Stored = Record<string, Known[]> // by pattern id, like the scenes

  const read = (): Stored => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}
    } catch (e) {
      return {}
    }
  }
  const write = (known: Known[]) => {
    const all = { ...read(), [M.bankId ?? 'default']: known }
    const patterns = strudel.userPatternIds()
    const exists = (id: string) => id === 'default' || id === M.bankId || !patterns.length || patterns.includes(id)
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(Object.fromEntries(Object.entries(all).filter(([id]) => exists(id)))),
      )
    } catch (e) {
      console.warn('mixer: could not save the tracks', e)
    }
  }

  let known: Known[] = []
  let found: Found[] = [] // of the evaluation that is running
  let used = new Set<Found>() // those that were registered
  let taken = new Set<string>()
  let moves: Move[] = []

  // Until the code has run without an error, the old names are still playing. So the new ones get a copy.
  const undo = () => {
    moves.forEach(({ to, knobs }) => {
      store.dropTrack(to, knobs)
      delete M.marks[to]
    })
    moves = []
  }

  evaluation.onStart(() => {
    undo() // the evaluation before this one didn't get to finish
    const id = strudel.openPatternId() || 'default'
    known = read()[id] ?? []
    const result = matchTracks(known, blocksOf(strudel.code(), nameOf))
    found = result.found
    used = new Set()
    taken = new Set([...known, ...found].map((k) => k.key))
    if (id !== M.bankId) return // another pattern: its scenes aren't loaded yet
    moves = result.moves.filter(({ to }) => !store.mentions(to))
    moves.forEach(({ from, to, knobs }) => {
      store.copyTrack(from, to, knobs)
      if (M.marks[from] !== undefined) M.marks[to] = M.marks[from]
    })
  })
  evaluation.onFailed(undo)
  evaluation.onSettled(() => {
    if (!M.tracks.length) return undo() // nothing was declared: don't forget everything
    moves.forEach(({ from, knobs }) => {
      store.dropTrack(from, knobs)
      delete M.marks[from]
    })
    if (moves.length) persistScenes()
    moves = []
    const now = [...used].map(({ key, code, body }): Known => ({ key, code, body }))
    const gone = known.filter((k) => !M.tracks.includes(k.key))
    gone.forEach(({ key }) => {
      if (isNumbered(key) && !store.mentions(key)) delete M.marks[key] // its number can be given to another
    })
    write([...now, ...gone.filter((k) => store.mentions(k.key)).map((k) => ({ ...k, gone: true }))])
  })

  return {
    // the key of a track that is being registered
    keyFor(id: unknown) {
      const { name, mark } = parseId(id)
      const unnamed = isUnnamed(name)
      const block = found.find((b) => b.id === id && !used.has(b))
      if (block) used.add(block)
      return { key: block?.key ?? (unnamed ? freeKey(taken) : String(name)), mark, name: unnamed ? '$' : name }
    },
  }
}

export type TrackKeys = ReturnType<typeof createTrackKeys>
