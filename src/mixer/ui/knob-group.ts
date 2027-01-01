import type { Component, Ui } from './shared'
import type { State } from '../state'
import type { Mutes } from '../mutes'
import type { Knobs } from '../knobs'
import type { Fills } from '../fills'
import type { Actions } from '../actions'
import { trackLabel, trackStatus } from './track-status'
import { DIAL_WIDTH } from './dials'

export interface KnobGroup extends Component<{ isFull: boolean }> {
  place(dials: HTMLElement[]): void // puts dials in the group, in order
}

const ROWS = 2 // of dials, whatever their number, so that the code keeps the rest of the height

// Knob group, a frame with dials. Its header is the track they belong to, which can also be there without dials. A click
// mutes it, and with shift solos it.
export function createKnobGroup({
  ui,
  M,
  mutes,
  knobs,
  fills,
  actions,
  group,
}: {
  ui: Ui
  M: State
  mutes: Mutes
  knobs: Knobs
  fills: Fills
  actions: Actions
  group: string | null
}): KnobGroup {
  const { box, mix, esc, htmlSetter, STATUS } = ui
  const CLIP = 'overflow:hidden; white-space:nowrap; text-overflow:ellipsis;'
  const el = box('border-radius:8px; box-sizing:border-box; flex:none;')
  const head = box(`
    text-align:center; padding:4px; border-radius:4px; outline-offset:-2px;
    box-sizing:border-box; width:0; min-width:100%; /* a long name doesn't make the group wider */
  `)
  const setHead = htmlSetter(head)
  // as its digit
  const MOUSE = `track ${group}`
  const press = ({ shiftKey }: PointerEvent) => {
    const track = knobs.trackOf(group)
    if (track !== null) actions.track(M.tracks.indexOf(track) + 1, shiftKey ? 'soloed' : 'muted', MOUSE)
  }
  ui.onPress(head, press, () => actions.release(MOUSE))
  const inner = box('gap:2px; margin-top:2px; justify-content:center;')
  el.append(head, inner)

  const render = ({ isFull }: { isFull: boolean }) => {
    const track = knobs.trackOf(group)
    const status = track === null ? null : trackStatus(M, mutes, track)
    const name = track === null ? (group ?? 'global') : `${trackLabel(M.tracks.indexOf(track))} ${track}`
    const line2 =
      track !== null && status?.pending
        ? `${status.heard} → ${status.queued}`
        : track === null
          ? ''
          : fills.label(track)
    setHead(`
      <div style="${CLIP} font-weight:bold">${esc(name)}${status?.dirty ? ' •' : ''}</div>
      <div style="${CLIP} font-size:10px">${line2 || '&nbsp;'}</div>`)
    head.dataset.r = track === null ? '' : 'track'
    head.title = group ?? ''
    head.style.cursor = track === null ? '' : 'pointer'
    head.style.background = status ? STATUS[status.heard].bg : 'transparent'
    head.style.color = status ? STATUS[status.heard].fg : 'var(--mx-dim)'
    head.style.outline = status?.pending ? '2px dashed var(--mx-fg)' : 'none'

    // only the tracks: nothing but their headers
    el.style.display = isFull || track !== null ? '' : 'none'
    el.style.padding = isFull ? '4px' : '0'
    el.style.minWidth = isFull ? '80px' : '0' // room for a name above a single dial
    inner.style.display = isFull ? 'grid' : 'none'

    // the group of a silent track looks disabled, but can still be read, and its knobs still turn
    const isSilent = status?.heard === 'mute' || status?.heard === 'off'
    el.style.background = !isFull ? 'none' : isSilent ? 'var(--mx-bg)' : mix('var(--mx-fg)', 12)
    el.style.border = isFull ? `1px solid ${mix('var(--mx-fg)', 22)}` : 'none'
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
