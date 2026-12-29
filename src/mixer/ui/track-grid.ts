import type { Component, Ui } from './shared'
import type { State } from '../state'
import { morphOf } from '../morph'
import type { Mutes } from '../mutes'
import type { Fills } from '../fills'

export type TrackLabel = (index: number) => string

interface TrackGrid extends Component {
  trackLabel: TrackLabel
}

// Track grid
export function createTrackGrid({ ui, M, mutes, fills }: { ui: Ui; M: State; mutes: Mutes; fills: Fills }): TrackGrid {
  const { esc, mix, STATUS } = ui
  const COLS = 4 // narrow, so that the knobs next to it have room
  const CELL = 'box-sizing:border-box; border-radius:4px; text-align:center;'
  const CLIP = 'overflow:hidden; white-space:nowrap; text-overflow:ellipsis;'
  const el = ui.box('flex:none;')
  el.dataset.r = 'tracks'
  const setHtml = ui.htmlSetter(el)

  // the digit that addresses a track: 1-9, then T1-T9
  const trackLabel = (i: number) => (i < 9 ? String(i + 1) : i < 18 ? `T${i - 8}` : '·')

  const trackCell = (k: string, i: number) => {
    const target = M.staged ?? morphOf(M)?.to ?? M.live
    const heard = mutes.status(k, M.live)
    const queued = mutes.status(k, target)
    const pending = heard !== queued
    const dirty = target.muted.has(k) !== M.saved.muted.has(k) || target.soloed.has(k) !== M.saved.soloed.has(k)
    const name = `${trackLabel(i)} ${esc(k)}${dirty ? ` •` : ''}`
    const line2 = pending ? `${heard} → ${queued}` : fills.fillSeen.has(k) ? fills.label(k) : '&nbsp;'
    return `
      <div style="
        ${CELL} padding:4px; overflow:hidden;
        background:${STATUS[heard].bg}; color:${STATUS[heard].fg};
        outline:${pending ? '2px dashed var(--mx-fg)' : '2px solid transparent'};
      ">
        <div style="${CLIP} font-weight:bold">${name}</div>
        <div style="${CLIP} font-size:10px">${line2}</div>
      </div>`
  }
  // a slot without a track, showing the number the next track there would get
  // (3px of padding and 1px of border make up a track's 4px)
  const emptyCell = (i: number) => `
      <div style="
        ${CELL} padding:3px; font-weight:bold; color:var(--mx-dim);
        background:${mix('var(--mx-fg)', 8)}; border:1px solid ${mix('var(--mx-fg)', 22)};
      ">${trackLabel(i)}</div>`

  const render = () => {
    const n = M.tracks.length
    const cols = Math.max(1, Math.min(COLS, n))
    const empty = (cols - (n % cols)) % cols // completes the last row, always 0 while there is only one
    setHtml(`
      <div style="display:grid; grid-template-columns:repeat(${cols},72px); gap:6px">
        ${M.tracks.map(trackCell).join('')}
        ${Array.from({ length: empty }, (_, j) => emptyCell(n + j)).join('')}
      </div>`)
  }
  return { el, render, trackLabel }
}
