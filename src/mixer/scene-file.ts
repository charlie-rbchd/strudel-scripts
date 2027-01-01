import { LONGEST, MOST_STEPS } from './chain'
import type { ChainStep } from './state'
import type { Snapshot } from './types'

// A file with the scenes of a pattern and its chain, to keep or to take to another computer
type Scenes = Record<number, Snapshot>

const KIND = 'strudel-scripts scenes'

export const toFile = (scenes: Scenes, chain: ChainStep[]) =>
  JSON.stringify({ kind: KIND, version: 1, scenes, chain }, null, 2) + '\n'

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isNames = (x: unknown): x is string[] => Array.isArray(x) && x.every((name) => typeof name === 'string')
const isParams = (x: unknown): x is Record<string, number> => isObject(x) && Object.values(x).every(Number.isFinite)

const isWithin = (x: unknown, most: number): x is number => Number.isInteger(x) && Number(x) >= 1 && Number(x) <= most
function readChain(chain: unknown): ChainStep[] {
  if (!Array.isArray(chain) || chain.length > MOST_STEPS) throw new Error('damaged')
  return chain.map((step: unknown) => {
    if (!isObject(step)) throw new Error('damaged')
    const { scene, glide, cycles } = step
    if (!isWithin(scene, 9) || !isWithin(cycles, LONGEST) || typeof glide !== 'boolean') throw new Error('damaged')
    return { scene, glide, cycles }
  })
}

// Throws when it isn't such a file. A part of it could be worse than nothing, so it is all or nothing.
export function fromFile(text: string): { scenes: Scenes; chain: ChainStep[] } {
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch (e) {}
  if (!isObject(file) || file.kind !== KIND || !isObject(file.scenes)) throw new Error('not a file with scenes')
  if (file.version !== 1) throw new Error('made by a newer version')
  const scenes = Object.entries(file.scenes).map(([slot, scene]): [string, Snapshot] => {
    if (!/^[1-9]$/.test(slot) || !isObject(scene)) throw new Error('damaged')
    const { muted, soloed, params } = scene
    if (!isNames(muted) || !isNames(soloed) || !isParams(params)) throw new Error('damaged')
    return [slot, { muted, soloed, params }]
  })
  if (!scenes.length) throw new Error('empty')
  return { scenes: Object.fromEntries(scenes), chain: readChain(file.chain ?? []) } // older files have no chain
}

// the names in the scenes that the code doesn't have
export function unknownNames(scenes: Scenes, tracks: string[], knobs: string[]) {
  const all = Object.values(scenes)
  const missing = (names: string[], known: string[]) => [...new Set(names)].filter((name) => !known.includes(name))
  return {
    tracks: missing(
      all.flatMap((s) => [...s.muted, ...s.soloed]),
      tracks,
    ),
    knobs: missing(
      all.flatMap((s) => Object.keys(s.params)),
      knobs,
    ),
  }
}
