import type { State, Stored } from './state'
import type { Mixer } from './types'
import type { Mixes } from './mixes'
import type { MixStore } from './mix-store'
import type { Evaluation } from './evaluation'
import * as strudel from '../shared/strudel'
import { fromFile, toFile, unknownNames } from './scene-file'
import { choose, download, today } from '../shared/files'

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
  // one level of undo for changes to the bank, kept per bank
  const remember = (stored: Stored | null = null) => {
    M.sceneUndo = { at: performance.now(), bank: M.bankId, scenes: JSON.parse(JSON.stringify(M.scenes)), stored }
  }
  const canUndo = () => !!M.sceneUndo && M.sceneUndo.bank === M.bankId

  // what just happened, for the mode line
  const NOTICE_MS = 4000
  let said: { text: string; at: number; undo: boolean } | null = null
  const say = (text: string, undo = false) => {
    said = { text, undo, at: performance.now() }
  }
  const notice = () =>
    said && performance.now() - said.at < NOTICE_MS && (!said.undo || canUndo())
      ? { text: said.text, canUndo: said.undo }
      : null

  const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`
  // replace the bank with the one in a file
  const load = (text: string) => {
    const scenes = fromFile(text)
    remember()
    M.scenes = scenes
    if (scenes[M.scene]) store.setSaved(fromSnap(scenes[M.scene]))
    persist()
    const unknown = unknownNames(scenes, M.tracks, Object.keys(M.knobs))
    const names = [...unknown.tracks, ...unknown.knobs]
    // names from a file are for the console only, since the mode line is HTML
    if (names.length) console.warn('mixer: the code does not have these tracks and knobs of the scenes:', unknown)
    const rest = names.length ? ` · ${count(names.length, 'name')} not in the code, see the console` : ''
    say(`${count(Object.keys(scenes).length, 'scene')} imported${rest}`, true)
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
  let holds: { source: string; enter: () => void }[] = []
  const hold = (source: string, scene: number, enter: (scene: number) => void = store.enter) => {
    if (!M.scenes[scene]) return
    holds.push({ source, enter: () => enter(scene) })
    enter(scene)
  }
  const release = (source: string) => {
    if (!holds.some((h) => h.source === source)) return
    const wasLast = holds.at(-1)!.source === source
    holds = holds.filter((h) => h.source !== source)
    if (!M.held || !wasLast) return // or something else ended it, such as a revert
    const last = holds.at(-1)
    if (last) last.enter()
    else store.leave()
  }
  const releaseAll = () => holds.map((h) => h.source).forEach(release)

  Object.assign(mixer, {
    save: () => mixer.storeScene(M.scene),
    recallScene: (n) => store.now(() => store.queueScene(n)),
    prepareScene: store.queueScene,
    storeScene(n) {
      const before = { scene: M.scene, saved: M.saved }
      const old = M.scenes[n]
      store.save()
      M.scene = n
      const snap = toSnap(M.saved)
      if (JSON.stringify(snap) === JSON.stringify(old)) return
      remember({ scene: n, before })
      M.scenes[n] = snap
      persist()
      say(`scene ${n} ${old ? 'replaced' : 'stored'}`, true)
    },
    clearScene(n) {
      if (!M.scenes[n]) return // empty slot: nothing to clear
      remember()
      delete M.scenes[n]
      say('scene ' + n + ' cleared', true)
      persist()
    },
    clearScenes() {
      if (!Object.keys(M.scenes).length) return
      remember()
      M.scenes = {}
      say('all scenes cleared', true)
      persist()
    },
    undoClear() {
      const u = M.sceneUndo
      if (!u || !canUndo()) return
      M.scenes = u.scenes
      M.sceneUndo = null
      if (u.stored?.scene === M.scene) {
        M.scene = u.stored.before.scene
        store.setSaved(u.stored.before.saved)
      } else if (M.scenes[M.scene]) store.setSaved(fromSnap(M.scenes[M.scene]))
      say('scenes are as before')
      persist()
    },
    exportScenes() {
      if (!Object.keys(M.scenes).length) return say('no scenes to export')
      download(`scenes-${today()}.json`, new Blob([toFile(M.scenes)], { type: 'application/json' }))
      say('scenes exported')
    },
    async importScenes() {
      const [file] = await choose('.json,application/json')
      if (!file) return
      try {
        load(await file.text())
      } catch (err) {
        say('import failed: ' + (err as Error).message)
      }
    },
  } satisfies Partial<Mixer>)

  const undo = () => M.sceneUndo && { at: M.sceneUndo.at, run: canUndo() ? mixer.undoClear : null }
  return { hold, release, releaseAll, notice, undo }
}

export type Scenes = ReturnType<typeof createScenes>
