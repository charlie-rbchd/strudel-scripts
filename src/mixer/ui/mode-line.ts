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
import type { Hint } from '../../shared/hint'

// Parts in a row. Those that don't fit wrap to a second one, which is out of sight.
const ROW =
  'display:flex; flex-wrap:wrap; column-gap:12px; min-width:0; height:22px; line-height:22px; overflow:hidden;'
// The first one never wraps, so this is there for the settings. Its margin takes the gap back.
const FIRST = '<span style="height:22px; margin-left:-12px"></span>'
const CUT = 'max-width:100%; overflow:hidden; text-overflow:ellipsis;' // for what never wraps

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
  // What is going on is always at the same place on the left, and the settings at the right get the room that it leaves
  const el = ui.box('display:flex; gap:12px; flex:1; min-width:0; white-space:nowrap; color:var(--mx-dim);')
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
    const fill = fills.isUsed() && `${fills.otherLabel()} ${gridText([M.fillQuant, M.fillSteps])}`
    const launch = M.launchQuant && `launch ${launchText(M.launchQuant)}`
    // what you pick takes the place of the others
    const picking =
      (view && `view ${menu([...VIEWS], view)}`) ||
      (fillGrid && `${fills.otherLabel()} ${menu(GRIDS.map(gridText), gridText(fillGrid))}`) ||
      (launchQuant !== undefined && `launch ${menu(CYCLES.map(launchText), launchText(launchQuant))}`)
    // Those of other features, such as the live input, come first: they change more, and only move what is on their left
    const statuses = [...extensions().map((x) => x.status?.(audio.isSilent) ?? []), recorder.status() || []].flat()
    const status = (x: Status) =>
      typeof x === 'string'
        ? ui.esc(x)
        : `${ui.esc(x.text)} <span style="color:var(--mx-dim)">${ui.esc(x.faint)}</span>`
    const restore = M.prev ? '⟲' : ''
    const modeCss = M.mode === 'immediate' ? '' : 'color:var(--mx-fg); font-weight:500;'
    const item = (text: string, css = '', attributes = '') =>
      text && `<span style="${css}" ${attributes}>${text}</span>`
    const key = ([key, does]: [string, string]) =>
      item(`${ui.esc(key)} <span style="color:var(--mx-dim)">${ui.esc(does)}</span>`)
    const hint = ({ title = '', text = '', keys = [] }: Hint) =>
      item([title && `<b>${ui.esc(title)}</b>`, ui.esc(text)].filter(Boolean).join(' '), CUT) +
      ' ' +
      keys.map(key).join(' ')
    const always = statuses.map((x) => item(`<span style="color:var(--mx-alert)">●</span> ${status(x)}`)).join('')
    const mode = item(`-- ${M.mode.toUpperCase()} --`, modeCss)
    // from right to left, so that the mode is the last one to go
    const settings = [
      mode,
      item(
        restore,
        'pointer-events:auto; cursor:pointer; user-select:none; padding:0 4px; margin:0 -4px',
        'data-r="restore" title="Alt+Shift+R restores"',
      ),
      item(launch || '', 'color:var(--mx-fg)'),
      item(fill || ''),
    ].join('')
    setHtml(`
      <span data-r="hints" style="${ROW} color:var(--mx-fg)">${keyboard.hints().map(hint).join(' ')}</span>
      ${always && `<span style="${ROW} flex:none; margin-left:auto; color:var(--mx-fg)">${always}</span>`}
      ${
        picking
          ? `<span style="${ROW} flex:none; margin-left:auto">${item(picking, 'color:var(--mx-fg)')}${mode}</span>`
          : `<span data-r="settings" style="${ROW} flex-shrink:1e9; flex-direction:row-reverse; ${always ? '' : 'margin-left:auto'}">${FIRST}${settings}</span>`
      }`)
  }
  return { el, render }
}
