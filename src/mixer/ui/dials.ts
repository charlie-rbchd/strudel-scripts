import type { Component, Ui } from './shared'
import type { KnobLink, State } from '../state'
import type { Mixer } from '../types'
import type { Knobs } from '../knobs'
import { morphOf } from '../morph'

export const DIAL_WIDTH = 58 // pixels, whatever its name, so that groups with as many knobs are as wide

interface KnobProps {
  number: number | undefined // that selects it, if it has one
  selected: boolean
}
interface FollowerProps {
  link: KnobLink // the knobLink declaration to show
}

// Dials, one per knob or knobLink
// Built once and updated in place, so a drag survives redraws.
export function createDials({ ui, M, mixer, knobs }: { ui: Ui; M: State; mixer: Mixer; knobs: Knobs }) {
  const { short, def, live, saved, toPos, fromPos, valIn, clamp01 } = knobs
  const { box, refs, setText, esc, mix, CHANGED } = ui
  const CELL = `
    display:flex; flex-direction:column; align-items:center; gap:1px;
    padding:3px 2px 1px; width:${DIAL_WIDTH}px; box-sizing:border-box;`
  const LABEL = 'font-size:10px; max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;'
  // a group sets --mx-dial and --mx-value for the knobs of a silent track
  const DIAL =
    'position:relative; width:36px; height:36px; border-radius:50%; box-sizing:border-box; opacity:var(--mx-dial, 1);'
  const NEEDLE = `
    position:absolute; left:calc(50% - 1px); top:3px; width:2px; height:15px;
    transform-origin:1px 15px; border-radius:1px;`
  const fmt = (v: number) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 100) / 100))
  const point = (needle: HTMLElement, pos: number) => {
    needle.style.transform = `rotate(${(pos * 2 - 1) * 135}deg)`
  }

  const makeDraggable = (dial: HTMLElement, name: string) => {
    let drag: { y: number; p: number } | null = null
    const end = () => {
      drag = null
    }
    dial.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      dial.setPointerCapture(e.pointerId)
      M.selected = name
      drag = { y: e.clientY, p: toPos(name, live(name)) }
    })
    dial.addEventListener('pointermove', (e) => {
      // the release can go elsewhere: to a context menu, or when the dial was moved on the page during the drag
      if (!(e.buttons & 1)) end()
      if (!drag || !M.knobs[name]) return
      const sens = e.shiftKey ? 1500 : 150 // px for the full travel; hold shift for fine
      mixer.set(name, fromPos(name, clamp01(drag.p + (drag.y - e.clientY) / sens)))
    })
    dial.addEventListener('pointerup', end)
    dial.addEventListener('pointercancel', end)
    dial.addEventListener('dblclick', () => mixer.set(name, saved(name))) // snap back to saved
  }

  const changeOf = (name: string) => {
    const now = live(name)
    const was = saved(name)
    const next = M.staged?.params ?? morphOf(M)?.to.params
    const target = next ? (next[name] ?? def(name)) : now
    return { now, was, target, pending: target !== now, dirty: now !== was }
  }
  // whether its dial shows a change, for when that can't be seen
  const isChanged = (name: string) => {
    const { pending, dirty } = changeOf(name)
    return pending || dirty
  }

  const knob = (name: string): Component<KnobProps> => {
    const el = box(`${CELL} color:var(--mx-fg); border-radius:4px;`)
    el.innerHTML = `
      <div data-r="label" title="${esc(name)}" style="${LABEL} color:var(--mx-dim)">${esc(name)}</div>
      <div data-r="dial" style="
        ${DIAL} background:${mix('var(--mx-fg)', 8)}; border:2px solid var(--mx-dim);
        cursor:ns-resize; touch-action:none;
      ">
        <div data-r="ghost" style="${NEEDLE} background:var(--mx-dim); opacity:0"></div>
        <div data-r="needle" style="${NEEDLE} background:var(--mx-fg)"></div>
      </div>
      <div data-r="val" style="font-weight:var(--mx-value, bold)"></div>
      <div data-r="was" style="
        font-size:10px; color:${CHANGED}; height:12px;
        width:100%; text-align:center;
        white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
      "></div>`
    const r = refs(el, 'label', 'dial', 'ghost', 'needle', 'val', 'was')
    makeDraggable(r.dial, name)

    const render = ({ number, selected }: KnobProps) => {
      const { now, was, target, pending, dirty } = changeOf(name)
      el.style.outline = selected ? '1px solid var(--mx-fg)' : '1px solid transparent'
      point(r.needle, toPos(name, now))
      point(r.ghost, toPos(name, pending ? target : was))
      r.ghost.style.opacity = dirty || pending ? '0.9' : '0'
      r.dial.style.borderColor = dirty || pending ? CHANGED : 'var(--mx-dim)'
      r.dial.style.borderStyle = pending ? 'dashed' : 'solid'
      setText(r.label, number ? `${number} ${short(name)}` : short(name))
      setText(r.val, fmt(now))
      setText(r.was, pending ? `→ ${fmt(target)}` : dirty ? `was ${fmt(was)}` : '')
    }
    return { el, render }
  }

  const follower = (): Component<FollowerProps> => {
    const el = box(`${CELL} color:var(--mx-dim); pointer-events:none;`) // looks and acts disabled
    // the empty last line matches a knob's 'was' line, so rows stay aligned
    el.innerHTML = `
      <div data-r="label" style="${LABEL}"></div>
      <div style="${DIAL} border:2px dashed var(--mx-dim)">
        <div data-r="needle" style="${NEEDLE} background:var(--mx-dim)"></div>
      </div>
      <div data-r="val" style="font-weight:var(--mx-value, bold)"></div>
      <div style="height:12px"></div>`
    const r = refs(el, 'label', 'needle', 'val')

    const render = ({ link }: FollowerProps) => {
      const hasLeader = !!M.knobs[link.leader]
      const pos = hasLeader ? toPos(link.leader, live(link.leader)) : 0
      point(r.needle, pos)
      setText(r.label, `↳ ${link.label}`)
      setText(r.val, hasLeader ? fmt(valIn(link, pos)) : '?') // '?' = leader knob doesn't exist
    }
    return { el, render }
  }

  return { knob, follower, isChanged }
}

export type Dials = ReturnType<typeof createDials>
