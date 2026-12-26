import type { Component, Ui } from './shared'
import type { State } from '../state'
import type { Mixer } from '../types'
import type { Fills } from '../fills'
import type { Keyboard } from '../keyboard'

// Mode line, one fixed-height row like vim's
export function createModeLine({
  ui,
  M,
  mixer,
  fills,
  keyboard,
}: {
  ui: Ui
  M: State
  mixer: Mixer
  fills: Fills
  keyboard: Keyboard
}): Component {
  const el = ui.box(`
    display:flex; justify-content:flex-end; align-items:center; gap:12px;
    height:22px; white-space:nowrap; color:var(--mx-dim);
  `)
  const setHtml = ui.htmlSetter(el)

  const render = () => {
    const grid = M.fillQuant === 'step' ? `1/${M.fillSteps}` : 'cycle'
    const fill = M.tracks.some((k) => fills.fillSeen.has(k)) ? `fill ${grid}` : ''
    const launch = M.launchQuant ? `launch ${M.launchQuant}` : ''
    const mic = mixer.liveInput?.status().running ? '● mic' : ''
    const restore = M.prev ? '⟲' : ''
    const modeCss = M.mode === 'immediate' ? '' : 'color:var(--mx-fg); font-weight:500;'
    const hint = keyboard.hint()
    const item = (text: string, css = '', attributes = '') =>
      text && `<span style="${css}" ${attributes}>${text}</span>`
    setHtml(`
      ${item(hint, 'color:var(--mx-fg)')}
      <span style="display:flex; gap:12px; align-items:center; flex:none">
        ${item(mic, 'color:#e74c3c')}
        ${item(restore, '', 'title="Alt+Shift+R restores"')}
        ${item(launch, 'color:var(--mx-fg)')}
        ${item(fill)}
        ${item(`-- ${M.mode.toUpperCase()} --`, modeCss)}
      </span>`)
  }
  return { el, render }
}
