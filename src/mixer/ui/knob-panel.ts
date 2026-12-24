import type { Component, Ui } from './shared'
import type { KnobLink, State } from '../state'
import type { Mixer } from '../types'
import type { Mutes } from '../mutes'
import type { Knobs } from '../knobs'
import type { TrackLabel } from './track-grid'
import { createDials, type Dials } from './dials'
import { createKnobGroup, type KnobGroup } from './knob-group'

type ByKey<C> = Map<string, C>

// a dial in a group
interface Item {
  key: string
  draw(): HTMLElement // brings the dial up to date, creating it if needed
}
interface Group {
  group: string | null
  items: Item[]
}

// Knob panel, keeps the groups and dials in step with the declared knobs
export function createKnobPanel({
  ui,
  M,
  mixer,
  mutes,
  knobs,
  trackLabel,
}: {
  ui: Ui
  M: State
  mixer: Mixer
  mutes: Mutes
  knobs: Knobs
  trackLabel: TrackLabel
}): Component {
  const dials = createDials({ ui, M, mixer, knobs })
  // the overlay ignores the mouse, only the knobs take clicks
  const el = ui.box(`
    display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end;
    pointer-events:auto; user-select:none;
  `)
  const knobDials: ByKey<ReturnType<Dials['knob']>> = new Map()
  const followerDials: ByKey<ReturnType<Dials['follower']>> = new Map()
  const knobGroups: Map<string | null, KnobGroup> = new Map() // by name, null = global

  const ensure = <Key, C extends Component<never>>(map: Map<Key, C>, key: Key, make: () => C): C => {
    const existing = map.get(key)
    if (existing) return existing
    const made = make()
    map.set(key, made)
    return made
  }
  const prune = <Key, C extends Component<never>>(map: Map<Key, C>, keep: Set<Key>) =>
    map.forEach((c, key) => {
      if (keep.has(key)) return
      c.el.remove()
      map.delete(key)
    })

  // what should be on screen, in display order
  const layoutNow = (): Group[] => {
    const byLeader = new Map<string, KnobLink[]>()
    M.links.forEach((l) => byLeader.set(l.leader, [...(byLeader.get(l.leader) ?? []), l]))
    const followers = (leader: string): Item[] =>
      (byLeader.get(leader) ?? []).map((link, i) => {
        const key = `f:${leader}#${i}`
        return {
          key,
          draw() {
            const dial = ensure(followerDials, key, dials.follower)
            dial.render({ link })
            return dial.el
          },
        }
      })

    const selected = knobs.selected()
    let count = 0
    const knob = (name: string): Item => {
      const key = `k:${name}`
      const index = count++
      return {
        key,
        draw() {
          const dial = ensure(knobDials, key, () => dials.knob(name))
          dial.render({ index, selected: name === selected })
          return dial.el
        },
      }
    }
    const layout: Group[] = knobs
      .groups()
      .map(({ group, names }) => ({ group, items: names.flatMap((name) => [knob(name), ...followers(name)]) }))

    // followers whose leader knob doesn't exist go to the global group, showing '?'
    const orphans = [...byLeader.keys()].filter((n) => !M.knobs[n]).flatMap(followers)
    if (orphans.length) {
      const global = layout.find((x) => x.group === null)
      if (global) global.items.push(...orphans)
      else layout.push({ group: null, items: orphans })
    }
    return layout
  }

  let lastSig = ''
  const render = () => {
    const layout = layoutNow()
    const keys = new Set(layout.flatMap((x) => x.items.map((it) => it.key)))
    prune(knobDials, keys)
    prune(followerDials, keys)
    prune(knobGroups, new Set(layout.map((x) => x.group)))
    const drawn = layout.map(({ group, items }) => {
      const frame = ensure(knobGroups, group, () => createKnobGroup({ ui, M, mutes, knobs, trackLabel, group }))
      frame.render()
      return { frame, els: items.map((it) => it.draw()) }
    })

    // only move elements when the structure changed, so an active drag isn't disturbed
    const sig = JSON.stringify(layout.map((x) => [x.group, x.items.map((it) => it.key)]))
    if (sig === lastSig) return
    lastSig = sig
    drawn.forEach(({ frame, els }) => {
      frame.place(els)
      el.appendChild(frame.el)
    })
  }
  return { el, render }
}
