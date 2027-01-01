import type { Component, Ui } from './shared'
import { extensions, type Status } from '../../shared/extensions'
import type { State } from '../state'
import { type FillGrid, VIEWS } from '../types'
import { type Fills, GRIDS } from '../fills'
import { CYCLES } from '../quantize'
import type { Keyboard } from '../keyboard'
import type { Gating } from '../audio'
import type { Recorder } from '../recorder'
import type { Actions } from '../actions'

// Mode line, one fixed-height row like vim's
export function createModeLine({
  ui,
  M,
  fills,
  keyboard,
  audio,
  recorder,
  actions,
}: {
  ui: Ui
  M: State
  fills: Fills
  keyboard: Keyboard
  audio: Gating
  recorder: Recorder
  actions: Actions
}): Component {
  const el = ui.box(`
    display:flex; align-items:center; gap:12px;
    flex:1; min-width:0; height:22px; white-space:nowrap; color:var(--mx-dim);
  `)
  el.dataset.r = 'mode'
  const setHtml = ui.htmlSetter(el)
  // The only part that takes clicks. On all of it, as it is drawn again all the time.
  el.addEventListener('mousedown', (e) => e.preventDefault()) // the editor keeps the focus
  el.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && e.target instanceof Element && e.target.closest('[data-r=restore]')) actions.restore()
  })

  const launchText = (cycles: number) => String(cycles || 'off')
  const gridText = ([quant, steps]: FillGrid) => (quant === 'step' ? `1/${steps}` : 'cycle')
  // while you pick a setting: everything it can be, with the one you are at inverted
  const menu = (choices: string[], picked: string) =>
    choices
      .map((x) => {
        const css = x === picked ? 'background:var(--mx-fg); color:var(--mx-bg);' : 'color:var(--mx-dim);'
        return `<span style="padding:1px 4px; border-radius:3px; ${css}">${x}</span>`
      })
      .join(' ')

  const render = () => {
    const { launchQuant, fillGrid, view } = M.picked
    const fill = fillGrid
      ? `${fills.otherLabel()} ${menu(GRIDS.map(gridText), gridText(fillGrid))}`
      : fills.isUsed() && `${fills.otherLabel()} ${gridText([M.fillQuant, M.fillSteps])}`
    const launch =
      launchQuant !== undefined
        ? `launch ${menu(CYCLES.map(launchText), launchText(launchQuant))}`
        : M.launchQuant && `launch ${launchText(M.launchQuant)}`
    // Those of other features, such as the live input, come last: they change more, and move what is on their right
    const statuses = [...extensions().map((x) => x.status?.(audio.isSilent) ?? []), recorder.status() || []].flat()
    const status = (x: Status) =>
      typeof x === 'string'
        ? ui.esc(x)
        : `${ui.esc(x.text)} <span style="color:var(--mx-dim)">${ui.esc(x.faint)}</span>`
    const restore = M.prev ? '⟲' : ''
    const modeCss = M.mode === 'immediate' ? '' : 'color:var(--mx-fg); font-weight:500;'
    const hint = keyboard.hint()
    const item = (text: string, css = '', attributes = '') =>
      text && `<span style="${css}" ${attributes}>${text}</span>`
    setHtml(`
      <span style="display:flex; gap:12px; align-items:center; flex:none">
        ${item(`-- ${M.mode.toUpperCase()} --`, modeCss)}
        ${item(view ? `view ${menu([...VIEWS], view)}` : '', 'color:var(--mx-fg);')}
        ${item(fill || '', fillGrid ? 'color:var(--mx-fg);' : '')}
        ${item(launch || '', 'color:var(--mx-fg);')}
        ${item(restore, 'pointer-events:auto; cursor:pointer; user-select:none; padding:3px 4px; margin:0 -4px', 'data-r="restore" title="Alt+Shift+R restores"')}
        ${statuses.map((x) => item(`<span style="color:var(--mx-alert)">●</span> ${status(x)}`, 'color:var(--mx-fg)')).join('')}
      </span>
      ${item(hint, 'color:var(--mx-fg); min-width:0; overflow:hidden; text-overflow:ellipsis')}`)
  }
  return { el, render }
}
