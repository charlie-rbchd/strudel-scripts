import type { Component, Ui } from './shared'
import { extensions, type Status } from '../../shared/extensions'
import type { State } from '../state'
import type { FillGrid } from '../types'
import { type Fills, GRIDS } from '../fills'
import { CYCLES } from '../quantize'
import type { Keyboard } from '../keyboard'
import type { Gating } from '../audio'
import type { Recorder } from '../recorder'

// Mode line, one fixed-height row like vim's
export function createModeLine({
  ui,
  M,
  fills,
  keyboard,
  audio,
  recorder,
}: {
  ui: Ui
  M: State
  fills: Fills
  keyboard: Keyboard
  audio: Gating
  recorder: Recorder
}): Component {
  const el = ui.box(`
    display:flex; justify-content:flex-end; align-items:center; gap:12px;
    flex:1; min-width:0; height:22px; white-space:nowrap; color:var(--mx-dim);
  `)
  el.dataset.r = 'mode'
  const setHtml = ui.htmlSetter(el)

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
    const { launchQuant, fillGrid } = M.picked
    const fill = fillGrid
      ? `${fills.otherLabel()} ${menu(GRIDS.map(gridText), gridText(fillGrid))}`
      : fills.isUsed() && `${fills.otherLabel()} ${gridText([M.fillQuant, M.fillSteps])}`
    const launch =
      launchQuant !== undefined
        ? `launch ${menu(CYCLES.map(launchText), launchText(launchQuant))}`
        : M.launchQuant && `launch ${launchText(M.launchQuant)}`
    // Those of other features, such as the live input, come first: they change more, and move what is on their left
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
      ${item(hint, 'color:var(--mx-fg); margin-right:auto; min-width:0; overflow:hidden; text-overflow:ellipsis')}
      <span style="display:flex; gap:12px; align-items:center; flex:none">
        ${statuses.map((x) => item(`<span style="color:var(--mx-alert)">●</span> ${status(x)}`, 'color:var(--mx-fg)')).join('')}
        ${item(restore, '', 'title="Alt+Shift+R restores"')}
        ${item(launch || '', 'color:var(--mx-fg);')}
        ${item(fill || '', fillGrid ? 'color:var(--mx-fg);' : '')}
        ${item(`-- ${M.mode.toUpperCase()} --`, modeCss)}
      </span>`)
  }
  return { el, render }
}
