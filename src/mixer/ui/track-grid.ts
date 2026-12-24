import type { Component, Ui } from './shared'
import type { State } from '../state'
import type { Mutes } from '../mutes'
import type { Fills } from '../fills'

export type TrackLabel = (index: number) => string

interface TrackGrid extends Component {
  trackLabel: TrackLabel
}

// Track grid
export function createTrackGrid({ ui, M, mutes, fills }: { ui: Ui; M: State; mutes: Mutes; fills: Fills }): TrackGrid {
  const { esc, mix, STATUS, CHANGED } = ui
  const COLS = 9
  const CELL = 'box-sizing:border-box;border-radius:4px;'
  const CLIP = 'overflow:hidden;white-space:nowrap;text-overflow:ellipsis;'
  const el = ui.box('')
  const setHtml = ui.htmlSetter(el)

  // the digit that addresses a track: 1-9, then T1-T9
  const trackLabel = (i: number) => (i < 9 ? String(i + 1) : i < 18 ? 'T' + (i - 8) : '·')

  const trackCell = (k: string, i: number) => {
    const target = M.staged ?? M.live
    const heard = mutes.status(k, M.live)
    const queued = mutes.status(k, target)
    const pending = heard !== queued
    const dirty = target.muted.has(k) !== M.saved.muted.has(k) || target.soloed.has(k) !== M.saved.soloed.has(k)
    const line2 = pending ? esc(heard) + ' → ' + esc(queued) : fills.fillSeen.has(k) ? fills.label(k) : '&nbsp;'
    const css =
      CELL +
      'padding:4px;text-align:center;overflow:hidden;' +
      'background:' +
      STATUS[heard].bg +
      ';color:' +
      STATUS[heard].fg +
      ';' +
      'outline:' +
      (pending ? '2px dashed var(--mx-fg)' : '2px solid transparent') +
      ';'
    return (
      '<div style="' +
      css +
      '">' +
      '<div style="' +
      CLIP +
      'font-weight:bold">' +
      trackLabel(i) +
      ' ' +
      esc(k) +
      (dirty ? ' <span style="color:' + CHANGED + '">•</span>' : '') +
      '</div>' +
      '<div style="' +
      CLIP +
      'font-size:10px">' +
      line2 +
      '</div>' +
      '</div>'
    )
  }
  // a slot without a track, showing the number the next track there would get
  const emptyCell = (i: number) =>
    '<div style="' +
    CELL +
    'padding:3px;text-align:center;font-weight:bold;color:var(--mx-dim);' + // 3px + border = a track's 4px
    'background:' +
    mix('var(--mx-fg)', 8) +
    ';border:1px solid ' +
    mix('var(--mx-fg)', 22) +
    '">' +
    trackLabel(i) +
    '</div>'

  const render = () => {
    const n = M.tracks.length
    const cols = Math.max(1, Math.min(COLS, n))
    const empty = (cols - (n % cols)) % cols // completes the last row, always 0 while there is only one
    setHtml(
      '<div style="display:grid;grid-template-columns:repeat(' +
        cols +
        ',72px);gap:6px">' +
        M.tracks.map(trackCell).join('') +
        Array.from({ length: empty }, (_, j) => emptyCell(n + j)).join('') +
        '</div>',
    )
  }
  return { el, render, trackLabel }
}
