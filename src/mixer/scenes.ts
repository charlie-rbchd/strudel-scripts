import { atStart, type ChainStep, type State, type Stored } from './state'
import type { Mixer } from './types'
import type { Mixes } from './mixes'
import type { MixStore } from './mix-store'
import type { Evaluation } from './evaluation'
import type { Keep } from './keep'
import * as strudel from '../shared/strudel'
import { fromFile, toFile, unknownNames } from './scene-file'
import { createPatternStore, NO_ID } from './pattern-store'
import { choose, download, today } from '../shared/files'

// Scenes: one bank per pattern, keyed by the id the repl gives it
export function createScenes({
  M,
  mixer,
  mixes,
  store,
  evaluation,
  keep,
}: {
  M: State
  mixer: Mixer
  mixes: Mixes
  store: MixStore
  evaluation: Evaluation
  keep: Keep
}) {
  const { toSnap, fromSnap } = mixes
  const banks = createPatternStore<State['scenes']>('mixer-scenes', 'scenes')
  const persist = () => banks.set(M.bankId ?? NO_ID, M.scenes)
  // one level of undo for changes to the bank, kept per bank
  const remember = (stored: Stored | null = null, steps: ChainStep[] | null = null) => {
    const scenes = JSON.parse(JSON.stringify(M.scenes))
    M.sceneUndo = { at: performance.now(), bank: M.bankId, scenes, stored, steps }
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
  const replaceChain = (steps: ChainStep[]) => {
    mixer.pauseChain()
    M.steps = steps
    M.place = atStart()
  }
  // replace the bank and the chain with those in a file
  const load = (text: string) => {
    const { scenes, chain } = fromFile(text)
    remember(null, M.steps)
    M.scenes = scenes
    replaceChain(chain)
    if (scenes[M.scene]) store.setSaved(fromSnap(scenes[M.scene]))
    persist()
    const unknown = unknownNames(scenes, M.tracks, Object.keys(M.knobs))
    const names = [...unknown.tracks, ...unknown.knobs]
    // names from a file are for the console only, since the mode line is HTML
    if (names.length) console.warn('mixer: the code does not have these tracks and knobs of the scenes:', unknown)
    const rest = names.length ? ` · ${count(names.length, 'name')} not in the code, see the console` : ''
    say(`${count(Object.keys(scenes).length, 'scene')}${chain.length ? ' and a chain' : ''} imported${rest}`, true)
  }

  // Load the scenes of a pattern, and what was heard when it was last open (no-op if it is already loaded)
  const open = (id: string | null, otherwise: () => void) => {
    id ||= NO_ID
    if (id === M.bankId) return
    keep.save() // of the one before it
    M.bankId = id
    M.scenes = banks.get(id) ?? {}
    M.scene = 1
    store.forget()
    if (M.scenes[1]) store.setSaved(fromSnap(M.scenes[1]))
    if (!keep.bringBack()) otherwise()
  }

  open(strudel.activePatternId(), keep.startOver)
  banks.prune(M.bankId)
  keep.prune(M.bankId)
  // before its first note
  evaluation.onReady(() => open(strudel.openPatternId(), keep.startOver))
  // Strudel gives a new pattern, or an example that you changed, its id once it plays. It is still the same one, so
  // what you hear goes on.
  evaluation.onSettled(() => open(strudel.openPatternId(), () => {}))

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
      if (u.steps) replaceChain(u.steps)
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
      download(`scenes-${today()}.json`, new Blob([toFile(M.scenes, M.steps)], { type: 'application/json' }))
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
