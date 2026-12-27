import type { Component, Ui } from './shared'
import { extensions, type Status } from '../../shared/extensions'
import type { State } from '../state'
import type { Fills } from '../fills'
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
    height:22px; white-space:nowrap; color:var(--mx-dim);
  `)
  const setHtml = ui.htmlSetter(el)

  const render = () => {
    const { launchQuant, fillGrid } = M.picked
    const [quant, steps] = fillGrid ?? [M.fillQuant, M.fillSteps]
    const grid = quant === 'step' ? `1/${steps}` : 'cycle'
    const fill = fillGrid || M.tracks.some((k) => fills.fillSeen.has(k)) ? `fill ${grid}` : ''
    const launch =
      launchQuant !== undefined ? `launch ${launchQuant || 'off'}` : M.launchQuant ? `launch ${M.launchQuant}` : ''
    const picked = (is: boolean) => (is ? 'outline:1px dashed; outline-offset:2px;' : '') // as for what is queued
    // a take, the recording, then the microphone
    const statuses = [
      ...extensions().map((x) => x.countdown?.() || []),
      recorder.status() || [],
      ...extensions().map((x) => x.status?.(audio.isSilent) ?? []),
    ].flat()
    const status = (x: Status) =>
      typeof x === 'string' ? ui.esc(x) : `${ui.esc(x.text)} <span style="opacity:.5">${ui.esc(x.faint)}</span>`
    const restore = M.prev ? '⟲' : ''
    const modeCss = M.mode === 'immediate' ? '' : 'color:var(--mx-fg); font-weight:500;'
    const hint = keyboard.hint()
    const item = (text: string, css = '', attributes = '') =>
      text && `<span style="${css}" ${attributes}>${text}</span>`
    setHtml(`
      ${item(hint, 'color:var(--mx-fg)')}
      <span style="display:flex; gap:12px; align-items:center; flex:none">
        ${statuses.map((x) => item(`<span style="color:#e74c3c">●</span> ${status(x)}`)).join('')}
        ${item(restore, '', 'title="Alt+Shift+R restores"')}
        ${item(launch, 'color:var(--mx-fg);' + picked(launchQuant !== undefined))}
        ${item(fill, picked(!!fillGrid))}
        ${item(`-- ${M.mode.toUpperCase()} --`, modeCss)}
      </span>`)
  }
  return { el, render }
}
