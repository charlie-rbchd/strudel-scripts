import type { State } from './state'
import type { Mixer } from './types'
import type { MixStore } from './mix-store'
import type { Buttons } from './buttons'
import type { Knobs } from './knobs'
import type { Quantize } from './quantize'

// Knobs that turn together, by the same share of their range
interface Turn {
  from: Record<string, number> // their positions before it
  moved: number // since then. A knob at its end waits there, so turning back brings the differences back.
  values: Record<string, number> // what it made of them
}

// All: one turn for the same knob of every track, while its key is down
export function createAll({
  M,
  mixer,
  store,
  buttons,
  knobs,
  quantize,
}: {
  M: State
  mixer: Mixer
  store: MixStore
  buttons: Buttons
  knobs: Knobs
  quantize: Quantize
}) {
  const { live, saved, def, toPos, fromPos, clamp01, trackOf, groupOf, short, order } = knobs
  let isOn = false
  const turns = new Map<string, Turn>() // by the names of the knobs
  const held = new Set<string>() // knobs that go back when the key is let go

  // also of muted tracks, but not of master or of a group that is no track
  const isOfTrack = (name: string) => trackOf(groupOf(name)) !== null && !buttons.is(name)
  const sameAs = (name: string) =>
    isOfTrack(name) ? order().filter((other) => isOfTrack(other) && short(other) === short(name)) : [name]

  const write = (name: string, value: number, isHeld: boolean) => {
    if (!isHeld) return mixer.set(name, value)
    M.pressed[name] = value
    held.add(name)
  }
  const turn = (name: string, by: number, isHeld = false) => {
    const names = sameAs(name)
    const key = names.join('\n')
    let turn = turns.get(key)
    // something else moved them in the meantime, such as a scene
    if (!turn || names.some((n) => live(n) !== turn!.values[n]))
      turn = { from: Object.fromEntries(names.map((n) => [n, toPos(n, live(n))])), moved: 0, values: {} }
    if (isOn) turns.set(key, turn)
    const { from, values } = turn
    const positions = Object.values(from)
    // until the last one is at its end
    turn.moved = Math.min(1 - Math.min(...positions), Math.max(-Math.max(...positions), turn.moved + by))
    for (const n of names) {
      values[n] = fromPos(n, clamp01(from[n] + turn.moved))
      write(n, values[n], isHeld)
    }
  }
  const snap = (name: string, isHeld: boolean) => sameAs(name).forEach((n) => write(n, saved(n), isHeld))

  // what is held goes back: on the boundary with launch quantization, as that is where the drop is
  const release = () => {
    const back: Record<string, number> = {}
    for (const n of held) {
      const value = M.pressed[n]
      delete M.pressed[n]
      if (!M.knobs[n] || value === undefined || !quantize.active()) continue
      const before = M.staged?.presses[n] ?? M.live.params[n] ?? def(n) // it may still be on its way back
      if (value === before) continue
      mixer.set(n, value)
      back[n] = before
    }
    held.clear()
    turns.clear()
    if (!Object.keys(back).length) return
    store.queue((s) => Object.assign(s.presses, back))
    if (M.staged!.at === null) store.landOn(quantize.next())
  }

  Object.assign(mixer, {
    nudgeAll(name, by) {
      if (M.knobs[name]) turn(name, by)
    },
  } satisfies Partial<Mixer>)

  return {
    isOn: () => isOn,
    down() {
      isOn = true
    },
    up() {
      isOn = false
      release()
    },
    release,
    sameAs,
    select: (dir: number) => knobs.select(dir, (name) => sameAs(name)[0]), // those that turn together count as one
    turn,
    snap,
  }
}

export type All = ReturnType<typeof createAll>
