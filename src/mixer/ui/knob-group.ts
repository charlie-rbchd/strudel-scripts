import type { Component, Ui } from './shared'
import type { State } from '../state'
import type { Mutes } from '../mutes'
import type { Knobs } from '../knobs'
import type { TrackLabel } from './track-grid'
import { DIAL_WIDTH } from './dials'

export interface KnobGroup extends Component {
  place(dials: HTMLElement[]): void // puts dials in the group, in order
}

const ROWS = 2 // of dials, whatever their number, so that the code keeps the rest of the height

// Knob group, a titled frame that takes the state of its track
export function createKnobGroup({
  ui,
  M,
  mutes,
  knobs,
  trackLabel,
  group,
}: {
  ui: Ui
  M: State
  mutes: Mutes
  knobs: Knobs
  trackLabel: TrackLabel
  group: string | null
}): KnobGroup {
  const { box, mix, setText, STATUS } = ui
  const el = box(`
    border:1px solid ${mix('var(--mx-fg)', 22)};
    border-radius:8px; padding:4px; box-sizing:border-box; flex:none;
  `)
  const head = box(`
    font-size:11px; font-weight:bold; text-align:center; padding:2px 6px; border-radius:4px;
    margin-bottom:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
    box-sizing:border-box; width:0; min-width:100%; /* a long name doesn't make the group wider */
  `)
  const inner = box('display:grid; gap:2px;')
  el.append(head, inner)

  const render = () => {
    const track = knobs.trackOf(group)
    const st = track ? mutes.status(track, M.live) : null
    setText(head, group === null ? 'global' : track ? `${trackLabel(M.tracks.indexOf(track))} ${group}` : group)
    head.title = group ?? ''
    head.style.background = st ? STATUS[st].bg : 'transparent'
    head.style.color = st ? STATUS[st].fg : 'var(--mx-dim)'
    // the group of a silent track looks disabled, but can still be read, and its knobs still turn
    const isSilent = st === 'mute' || st === 'off'
    el.style.background = isSilent ? 'var(--mx-bg)' : mix('var(--mx-fg)', 12)
    inner.style.setProperty('--mx-fg', isSilent ? 'var(--mx-dim)' : '')
    inner.style.setProperty('--mx-dial', isSilent ? '0.35' : '')
    inner.style.setProperty('--mx-value', isSilent ? 'normal' : '')
  }
  return {
    el,
    render,
    place(els) {
      els.forEach((n) => inner.appendChild(n))
      inner.style.gridTemplateColumns = `repeat(${Math.ceil(inner.children.length / ROWS)}, ${DIAL_WIDTH}px)`
    },
  }
}
