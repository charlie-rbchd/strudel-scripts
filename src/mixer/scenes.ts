import type { State } from './state'
import type { Mixer } from './types'
import type { Mixes } from './mixes'
import type { MixStore } from './mix-store'
import type { Evaluation } from './evaluation'
import * as strudel from '../shared/strudel'

type Bank = State['scenes']
type Banks = Record<string, Bank> // by pattern id

// Scenes: one bank per pattern, keyed by the repl's active pattern id
export function createScenes({
  M,
  mixer,
  mixes,
  store,
  evaluation,
}: {
  M: State
  mixer: Mixer
  mixes: Mixes
  store: MixStore
  evaluation: Evaluation
}) {
  const { toSnap, fromSnap } = mixes
  const SCENES_KEY = 'mixer-scenes'

  const readBanks = (): Banks => {
    try {
      return JSON.parse(localStorage.getItem(SCENES_KEY) || '{}') || {}
    } catch (e) {
      return {}
    }
  }
  const writeBanks = (banks: Banks) => {
    try {
      localStorage.setItem(SCENES_KEY, JSON.stringify(banks))
    } catch (e) {
      console.warn('mixer: could not save scenes', e)
    }
  }
  const currentBankId = () => strudel.activePatternId() || 'default'

  const persist = () => {
    const banks = readBanks()
    banks[M.bankId ?? 'default'] = M.scenes
    writeBanks(banks)
  }
  // one level of undo for scene clears, kept per bank
  const remember = (what: string) => {
    M.sceneUndo = { bank: M.bankId, scenes: JSON.parse(JSON.stringify(M.scenes)), what }
    M.clearedAt = performance.now()
  }

  // load the bank of the pattern that is active now (no-op if it is already loaded)
  const sync = () => {
    const id = currentBankId()
    if (id === M.bankId) return
    const first = M.bankId === null
    M.bankId = id
    M.scenes = readBanks()[id] ?? {}
    M.scene = 1
    if (!first) store.forget()
    if (M.scenes[1]) store.setSaved(fromSnap(M.scenes[1]))
  }

  // banks of patterns that were deleted in the repl are removed
  const prune = () => {
    const patterns = strudel.userPatternIds()
    if (!patterns.length) return
    const banks = readBanks()
    let changed = false
    Object.keys(banks).forEach((id) => {
      if (id !== 'default' && id !== M.bankId && !patterns.includes(id)) {
        delete banks[id]
        changed = true
      }
    })
    if (changed) writeBanks(banks)
  }

  sync()
  prune()
  // activePattern is only updated once the evaluation has run, so read it afterwards
  evaluation.onSettled(sync)

  // Momentary mode: the latest key that is still down decides which scene you hear
  let holds: { source: string; scene: number }[] = []
  const hold = (source: string, scene: number) => {
    if (!M.scenes[scene]) return
    holds.push({ source, scene })
    store.enter(scene)
  }
  const release = (source: string) => {
    if (!holds.some((h) => h.source === source)) return
    holds = holds.filter((h) => h.source !== source)
    if (!M.held) return // something else ended it, such as a revert
    const last = holds.at(-1)
    if (!last) store.leave()
    else if (last.scene !== M.held.scene) store.enter(last.scene)
  }
  const releaseAll = () => holds.map((h) => h.source).forEach(release)

  Object.assign(mixer, {
    save() {
      store.save()
      M.scenes[M.scene] = toSnap(M.saved)
      M.sceneUndo = null
      persist()
    },
    recallScene: (n) => store.now(() => store.queueScene(n)),
    prepareScene: store.queueScene,
    storeScene(n) {
      M.scene = n
      mixer.save()
    },
    clearScene(n) {
      if (!M.scenes[n]) return // empty slot: nothing to clear
      remember('scene ' + n)
      delete M.scenes[n]
      persist()
    },
    clearScenes() {
      if (!Object.keys(M.scenes).length) return
      remember('all scenes')
      M.scenes = {}
      persist()
    },
    undoClear() {
      const u = M.sceneUndo
      if (!u || u.bank !== M.bankId) return
      M.scenes = u.scenes
      M.sceneUndo = null
      persist()
    },
  } satisfies Partial<Mixer>)

  return { hold, release, releaseAll }
}

export type Scenes = ReturnType<typeof createScenes>
