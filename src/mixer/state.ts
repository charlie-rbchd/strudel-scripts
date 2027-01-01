import type { Mixes } from './mixes'
import type { FillGrid, FillQuant, KnobSpec, Mix, Mode, Snapshot, View } from './types'

export type Mark = 'mute' | 'solo' | null
export type Hold = 'mute' | 'solo' | 'open'

export interface KnobLink extends KnobSpec {
  leader: string
  label: string
}

// Settings that don't apply yet, so that going through some of them doesn't set anything off
export interface Picked {
  view?: View
  launchQuant?: number
  fillGrid?: FillGrid
}

// Changes that are queued: until alt is released after alt+P, until a boundary when quantized
export interface Staged {
  muted: Set<string>
  soloed: Set<string>
  params: Record<string, number> | null // set when a revert, restore or scene recall is queued
  presses: Record<string, number> // of buttons, on top of those
  restore: Active | null // set when a restore is queued
  scene: number | null // set when a scene recall is queued
  over: number | null // set when a morph is queued: how many cycles it takes
  at: number | null // the cycle they land on, once it is known
}

// The active scene, and what it holds: one that was never stored can't be looked up
export interface Active {
  scene: number
  saved: Mix
}

// Storing a scene also makes it the active one: which one it was, and what was active before
export interface Stored {
  scene: number
  before: Active
}

// On the way to a scene
export interface Morph {
  scene: number
  restore: Active | null // set when it goes to what was there before
  from: Record<string, number> // the knobs that move, and where they were
  to: Mix
  begin: number // cycle
  end: number
  since?: number // when the first one began, if it replaced others
  landed: boolean // whether it has its mutes and solos
}

// The same, moved by hand
export interface Fader {
  scene: number // on the right
  restore: Active | null
  to: Mix
  active: Active // on the left
  from: Mix
  moves: string[] // the knobs it moves
  pos: number // from 0, on the left, to 1
  at: 0 | 1 // the end it was at last, whose mutes and solos you hear
}

export interface ChainStep {
  scene: number
  glide: boolean // whether it morphs into it
  cycles: number // how long it lasts
}
// Where a chain is, also while it is paused
export interface Place {
  index: number // the last step that had its turn, or -1 before the first
  now: ChainStep | null // the same, also after you took it out
  left: number // cycles
  to: ChainStep | null // where it goes next, if you chose that
}
export const atStart = (): Place => ({ index: -1, now: null, left: 0, to: null })
// A chain that goes on by itself
export interface Playing {
  at: number | null // the cycle on which the next step starts, or null while nothing plays
  isResuming: boolean // at that cycle, the step that it is in goes on
}

// where a whole mix landed, such as a scene
export interface Landing {
  at: Strudel.Time
  n: number // how many came before it
}

export interface State {
  tracks: string[] // track keys in order of appearance (alt+1 = first)
  knobs: Record<string, KnobSpec & { def: number }> // by name
  links: KnobLink[] // declared by the last evaluation
  marks: Record<string, Mark> // by track key: the marker the code declared last evaluation
  hold: Record<string, Hold> // by track key: momentary override while a key is held
  pressed: Record<string, number> // the same for buttons, by name
  orbitOf: Record<string, number> // by track key
  nextOrbit: number // first auto-assigned orbit
  freeOrbits: number[] // auto orbits released by deleted tracks, reused before allocating new ones
  live: Mix // what you're editing
  held: { scene: number; base: Mix; morph: Morph | null } | null // a scene that lasts while its key is down, and what to go back to
  saved: Mix // mirror of the active scene
  prev: (Mix & { active: Active }) | null // what was there just before the last recall, revert or restore
  staged: Staged | null
  morph: Morph | null
  fader: Fader | null // instead of a morph
  steps: ChainStep[] // the chain of the current pattern, also while it doesn't play
  place: Place
  chain: Playing | null // null while it is paused
  arrived: boolean // a whole mix landed, which perScene() has yet to see
  landings: Landing[]
  selected: string | null // name of the knob the keyboard controls, or the fader
  lastKnob: string | null // that was selected before the fader
  scenes: Record<number, Snapshot> // by slot: the current bank (mirrored in localStorage)
  scene: number // active slot
  bankId: string | null // pattern id the loaded bank belongs to
  // one level of undo for changes to the bank, and to the chain if that came from a file as well
  sceneUndo: {
    at: number
    bank: string | null
    scenes: Record<number, Snapshot>
    stored: Stored | null
    steps: ChainStep[] | null
  } | null
  undoneAt: number // when alt+Z was last used, by performance.now(). It doesn't go back to changes from before.
  mode: Mode
  picked: Picked // with alt+B, alt+G and alt+H, until alt is released
  preparing: boolean // alt+P was pressed, and alt is still held: changes wait for its release
  launchQuant: number // queued changes land on a multiple of this many cycles, 0 = off
  morphLen: number // cycles, 0 = by hand
  fillQuant: FillQuant
  fillSteps: number // slots per cycle in step mode
  view: View // what the dock shows
  prefsLoaded: boolean // prefs are read from localStorage once per page load
}

// State: survives re-evaluation
// The one place that lists every field. Updated in place: patterns evaluated earlier keep a
// reference to this object, so it must never be replaced.
export function createState({ mixes }: { mixes: Mixes }): State {
  const defaults = (): State => ({
    tracks: [],
    knobs: {},
    links: [],
    marks: {},
    hold: {},
    pressed: {},
    orbitOf: {},
    nextOrbit: 20,
    freeOrbits: [],
    live: mixes.empty(),
    held: null,
    saved: mixes.empty(),
    prev: null,
    staged: null,
    morph: null,
    fader: null,
    steps: [],
    place: atStart(),
    chain: null,
    arrived: false,
    landings: [],
    selected: null,
    lastKnob: null,
    scenes: {},
    scene: 1,
    bankId: null,
    sceneUndo: null,
    undoneAt: 0,
    mode: 'immediate',
    picked: {},
    preparing: false,
    launchQuant: 0,
    morphLen: 4,
    fillQuant: 'cycle',
    fillSteps: 16,
    view: 'full',
    prefsLoaded: false,
  })

  const M = (globalThis.__mixerState ??= defaults())
  const d = defaults()
  // the state may come from another version of the prebake, so don't trust its fields
  const fields = M as unknown as Record<string, unknown>
  for (const [k, v] of Object.entries(d)) fields[k] ??= v // fill in whatever is missing
  for (const k in fields) if (!(k in d)) delete fields[k] // drop fields that no longer exist
  M.live = { ...mixes.empty(), ...M.live } // the nested mixes get the same treatment
  M.saved = { ...mixes.empty(), ...M.saved }
  if (M.prev) M.prev = { ...mixes.empty(), ...M.prev, active: M.prev.active ?? { scene: M.scene, saved: M.saved } }
  // holds belong to key handlers of the previous install
  M.hold = {}
  if (M.held) M.live = M.held.base
  M.held = null
  M.preparing = false
  M.picked = {}
  return M
}
