import type { State } from './state'
import type { Mixer } from './types'
import type { Mixes } from './mixes'
import type { Session } from './session'
import type { Evaluation } from './evaluation'

type Bank = State['scenes']
type Banks = Record<string, Bank> // by pattern id

// Scenes: one bank per pattern, keyed by the repl's active pattern id
export function createScenes({
  M,
  mixer,
  mixes,
  session,
  evaluation,
}: {
  M: State
  mixer: Mixer
  mixes: Mixes
  session: Session
  evaluation: Evaluation
}) {
  const { empty, clone, toSnap, fromSnap } = mixes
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
  const currentBankId = () => sessionStorage.getItem('activePattern') || 'default'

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
    if (!first) M.prev = null // the previous snapshot belonged to the other pattern
    if (M.scenes[1]) M.saved = fromSnap(M.scenes[1])
    else if (!first) M.saved = empty()
  }

  // banks of patterns that were deleted in the repl are removed
  const prune = () => {
    let up: Record<string, unknown> | null
    try {
      up = JSON.parse(localStorage.getItem('strudel-settingsuserPatterns') || 'null')
    } catch (e) {
      return
    }
    if (!up || typeof up !== 'object' || !Object.keys(up).length) return
    const banks = readBanks()
    let changed = false
    Object.keys(banks).forEach((id) => {
      if (id !== 'default' && id !== M.bankId && !(id in up)) {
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

  Object.assign(mixer, {
    save() {
      M.saved = clone(M.live)
      M.scenes[M.scene] = toSnap(M.saved)
      M.sceneUndo = null
      persist()
    },
    recallScene(n) {
      const sn = M.scenes[n]
      if (!sn) return // empty slot: nothing happens
      M.staged = null
      M.prev = clone(M.live)
      M.live = fromSnap(sn)
      M.saved = fromSnap(sn)
      M.scene = n
    },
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
    prepareScene(n) {
      const sn = M.scenes[n]
      if (!sn) return
      const s = session.stage()
      s.muted = new Set(sn.muted)
      s.soloed = new Set(sn.soloed)
      s.params = { ...sn.params }
      s.scene = n
      s.save = false
      s.restore = false
    },
  } satisfies Partial<Mixer>)
}
