import type { Ui } from './shared'
import type { State } from '../state'
import type { Mixer } from '../types'
import type { Mutes } from '../mutes'
import type { Knobs } from '../knobs'
import type { TrackLabel } from './track-grid'
import { createDials } from './dials'
import { createKnobGroup } from './knob-group'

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
}) {
  const dials = createDials({ ui, M, mixer, knobs })
  const el = ui.box(
    'display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;' + 'pointer-events:auto;user-select:none;', // only the knobs take clicks
  )
  const dialOf = new Map() // item key -> dial
  const groupOf = new Map() // group name (null = global) -> knob group

  // what should be on screen, in display order: [{ group, items: [{ key, make, props }] }]
  const layoutNow = () => {
    const byLeader = new Map()
    M.links.forEach((l) => byLeader.set(l.leader, [...(byLeader.get(l.leader) ?? []), l]))
    const followers = (leader) =>
      (byLeader.get(leader) ?? []).map((link, i) => ({
        key: 'f:' + leader + '#' + i,
        make: () => dials.follower(),
        props: { link },
      }))

    const selected = knobs.selected()
    let index = 0
    const layout = knobs.groups().map(({ group, names }) => ({
      group,
      items: names.flatMap((name) => [
        { key: 'k:' + name, make: () => dials.knob(name), props: { index: index++, selected: name === selected } },
        ...followers(name),
      ]),
    }))

    // followers whose leader knob doesn't exist go to the global group, showing '?'
    const orphans = [...byLeader.keys()].filter((n) => !M.knobs[n]).flatMap(followers)
    if (orphans.length) {
      const global = layout.find((x) => x.group === null)
      if (global) global.items.push(...orphans)
      else layout.push({ group: null, items: orphans })
    }
    return layout
  }

  const ensure = (map, key, make) => {
    if (!map.has(key)) map.set(key, make())
    return map.get(key)
  }
  const prune = (map, keep) =>
    map.forEach((c, key) => {
      if (keep.has(key)) return
      c.el.remove()
      map.delete(key)
    })

  let lastSig = ''
  const render = () => {
    const layout = layoutNow()
    const items = layout.flatMap((x) => x.items)
    prune(dialOf, new Set(items.map((it) => it.key)))
    prune(groupOf, new Set(layout.map((x) => x.group)))
    items.forEach((it) => ensure(dialOf, it.key, it.make).render(it.props))
    layout.forEach(({ group }) =>
      ensure(groupOf, group, () => createKnobGroup({ ui, M, mutes, knobs, trackLabel, group })).render(),
    )

    // only move elements when the structure changed, so an active drag isn't disturbed
    const sig = JSON.stringify(layout.map((x) => [x.group, x.items.map((it) => it.key)]))
    if (sig === lastSig) return
    lastSig = sig
    layout.forEach((x) => {
      const g = groupOf.get(x.group)
      g.place(x.items.map((it) => dialOf.get(it.key).el))
      el.appendChild(g.el)
    })
  }
  return { el, render }
}
