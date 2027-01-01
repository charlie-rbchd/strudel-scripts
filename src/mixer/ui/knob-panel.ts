import { isFaderSelected } from '../fader'
import { type Component, type Ui, viewOf } from './shared'
import type { KnobLink, State } from '../state'
import type { Mixer } from '../types'
import type { Mutes } from '../mutes'
import type { Buttons } from '../buttons'
import type { Actions } from '../actions'
import type { Knobs } from '../knobs'
import type { KnobKeys } from '../knob-keys'
import type { All } from '../all'
import type { Fills } from '../fills'
import { trackLabel, trackStatus } from './track-status'
import { createDials, type Dials } from './dials'
import { createKnobGroup, type KnobGroup } from './knob-group'

const AWAY = 4 // numbers of tracks that fit between the arrows, for each row of dials
const EDGE = 5 // pixels, of a group around its dials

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

// Knob panel, keeps the groups and dials in step with the tracks and the declared knobs. The groups are next to each
// other, and scroll sideways when they don't fit. Without the knobs, the tracks get narrower instead.
export function createKnobPanel({
  ui,
  M,
  mixer,
  mutes,
  buttons,
  actions,
  knobs,
  knobKeys,
  all,
  fills,
}: {
  ui: Ui
  M: State
  mixer: Mixer
  mutes: Mutes
  buttons: Buttons
  actions: Actions
  knobs: Knobs
  knobKeys: KnobKeys
  all: All
  fills: Fills
}): Component {
  const dials = createDials({ ui, M, mixer, buttons, actions, knobs, all })
  // the dock ignores the mouse but for what takes clicks
  const el = ui.box('display:flex; gap:4px; max-width:100%; pointer-events:auto; user-select:none;')
  const strip = ui.box(`
    position:relative; min-width:0;
    overflow-x:auto; overflow-y:hidden; scrollbar-width:none; overscroll-behavior-x:contain;
  `)
  strip.dataset.r = 'groups'
  el.addEventListener('mousedown', (e) => e.preventDefault()) // the editor keeps the focus, and with it its shortcuts
  // For what is out of sight on each side: they stand out when a knob there has changed, and a click goes there. Both are
  // on the right, so that the first group stays in line with the tracks.
  const createEdge = (text: string, direction: number) => {
    const edge = ui.box(`
      ${ui.ON_CODE} display:none; align-items:center; padding:0 3px; flex:none; font-size:26px; line-height:1; cursor:pointer;
    `)
    edge.textContent = text
    edge.addEventListener('click', () => (strip.scrollLeft += direction * 0.8 * strip.clientWidth))
    const show = (isNeeded: boolean, hidden: string[]) => {
      const isChanged = hidden.some(dials.isChanged)
      edge.style.display = isNeeded ? 'flex' : 'none'
      edge.style.visibility = hidden.length ? 'visible' : 'hidden' // keeps its place, so that nothing moves
      edge.style.color = isChanged ? ui.CHANGED : 'var(--mx-fg)'
      edge.style.fontWeight = isChanged ? 'bold' : ''
    }
    return { edge, show }
  }
  const [before, after] = [createEdge('‹', -1), createEdge('›', 1)]
  // in between, the numbers of the tracks that are out of sight, in a single column unless there are too many
  const away = ui.box(`
    display:none; grid-auto-flow:column; gap:2px; min-width:20px;
    font-size:10px; font-weight:bold; text-align:center;
  `)
  away.dataset.r = 'away'
  const setAway = ui.htmlSetter(away)
  const awayTrack = (track: string) => {
    const { heard, pending } = trackStatus(M, mutes, track)
    const { bg, fg } = ui.STATUS[heard]
    return `<div style="
      width:20px; padding:2px 0; border-radius:3px; background:${bg}; color:${fg};
      outline:${pending ? '1px dashed var(--mx-fg)' : 'none'}; outline-offset:-1px;
    ">${trackLabel(M.tracks.indexOf(track))}</div>`
  }
  const edges = ui.box(
    'display:flex; flex-direction:column; justify-content:center; align-items:center; gap:2px; flex:none;',
  )
  edges.append(before.edge, away, after.edge)
  el.append(strip, edges)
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

  // the code can make a button of a dial
  const keyOf = (name: string) => (buttons.is(name) ? `b:${name}` : `k:${name}`)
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

    const selected = isFaderSelected(M) ? null : knobs.selected()
    const outlined = selected !== null && all.isOn() ? all.sameAs(selected) : [selected]
    const knob = (name: string): Item => {
      const key = keyOf(name)
      return {
        key,
        draw() {
          const dial = ensure(knobDials, key, () => (buttons.is(name) ? dials.button(name) : dials.knob(name)))
          dial.render({ number: knobKeys.numberOf(name), selected: outlined.includes(name) })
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
    // tracks without knobs, in their place among the others
    M.tracks.forEach((track, i) => {
      if (layout[i]?.group !== track) layout.splice(i, 0, { group: track, items: [] })
    })
    return layout
  }

  // where each dial is on the strip. It only changes with the knobs, and reading it is slow.
  let places: { name: string; left: number; right: number }[] = []
  let headers: Map<string | null, number> = new Map() // the middle of each group
  const isAway = (track: string) => {
    const middle = headers.get(track) ?? 0
    return middle < strip.scrollLeft || middle > strip.scrollLeft + strip.clientWidth
  }
  let lastWidth = 0
  const measure = () => {
    lastWidth = strip.scrollWidth
    places = knobs.order().flatMap((name) => {
      const dial = knobDials.get(keyOf(name))?.el
      return dial ? [{ name, left: dial.offsetLeft, right: dial.offsetLeft + dial.offsetWidth }] : []
    })
    headers = new Map([...knobGroups].map(([group, { el }]) => [group, el.offsetLeft + el.offsetWidth / 2]))
  }
  // follows the selection when it moves, and otherwise stays where you scrolled to
  let lastSelected: string | null = null
  const follow = () => {
    const selected = knobs.selected()
    if (selected === lastSelected) return
    lastSelected = selected
    const place = places.find(({ name }) => name === selected)
    if (!place) return
    if (place.left < strip.scrollLeft) strip.scrollLeft = place.left - EDGE
    else if (place.right > strip.scrollLeft + strip.clientWidth)
      strip.scrollLeft = place.right + EDGE - strip.clientWidth
  }

  let lastSig = ''
  const render = () => {
    const layout = layoutNow()
    const isFull = viewOf(M) === 'full' && layout.some(({ items }) => items.length)
    const rows = layout.some(({ items }) => items.length > 1) ? 2 : 1
    const keys = new Set(layout.flatMap((x) => x.items.map((it) => it.key)))
    prune(knobDials, keys)
    prune(followerDials, keys)
    prune(knobGroups, new Set(layout.map((x) => x.group)))
    const drawn = layout.map(({ group, items }) => {
      const frame = ensure(knobGroups, group, () => createKnobGroup({ ui, M, mutes, knobs, fills, actions, group }))
      frame.render({ isFull })
      return { frame, els: items.map((it) => it.draw()) }
    })

    // only move elements when the structure changed, so an active drag isn't disturbed
    const sig = JSON.stringify(layout.map((x) => [x.group, x.items.map((it) => it.key)]))
    const isNew = sig !== lastSig
    lastSig = sig
    if (isNew)
      drawn.forEach(({ frame, els }) => {
        frame.place(els)
        strip.appendChild(frame.el)
      })

    strip.style.display = isFull ? 'flex' : 'grid'
    strip.style.gap = isFull ? '8px' : '6px'
    strip.style.gridTemplateColumns = `repeat(${M.tracks.length}, minmax(0, 72px))`
    if (!isFull) {
      lastWidth = 0 // measures again when the knobs are back
      lastSelected = null // and goes to the selected one
      away.style.display = 'none'
      before.show(false, [])
      after.show(false, [])
      return
    }

    if (isNew || strip.scrollWidth !== lastWidth) measure()
    follow()
    const [from, to] = [strip.scrollLeft, strip.scrollLeft + strip.clientWidth]
    const isNeeded = lastWidth > el.clientWidth
    away.style.display = isNeeded ? 'grid' : 'none'
    if (isNeeded) {
      const tracks = M.tracks.filter(isAway)
      away.style.gridTemplateRows = `repeat(${Math.min(AWAY * rows, tracks.length)}, auto)`
      setAway(tracks.map(awayTrack).join(''))
    }
    const namesOf = (hidden: typeof places) => hidden.map(({ name }) => name)
    before.show(isNeeded, namesOf(places.filter((place) => place.left < from - 1)))
    after.show(isNeeded, namesOf(places.filter((place) => place.right > to + 1)))
  }
  return { el, render }
}
