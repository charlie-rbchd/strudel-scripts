import type { Component, Ui } from './shared'
import type { State } from '../state'
import type { Mutes } from '../mutes'
import type { Knobs } from '../knobs'
import type { TrackLabel } from './track-grid'
import { DIAL_WIDTH } from './dials'

export interface KnobGroup extends Component {
  place(dials: HTMLElement[]): void // puts dials in the group, in order
  setColumns(most: number): void // how many dials go next to each other
}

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
    background:${mix('var(--mx-fg)', 12)}; border:1px solid ${mix('var(--mx-fg)', 22)};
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
    head.style.background = st ? STATUS[st].bg : 'transparent'
    head.style.color = st ? STATUS[st].fg : 'var(--mx-dim)'
    // the knobs of a silent track step back, but can still be read
    inner.style.setProperty('--mx-fg', st === 'mute' || st === 'off' ? 'var(--mx-dim)' : '')
  }
  return {
    el,
    render,
    place: (els) => els.forEach((n) => inner.appendChild(n)),
    setColumns(most) {
      const columns = Math.max(1, Math.min(most, inner.children.length))
      inner.style.gridTemplateColumns = `repeat(${columns}, ${DIAL_WIDTH}px)`
    },
  }
}
