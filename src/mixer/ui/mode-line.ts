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
    setHtml(`
      ${hint && `<span style="color:var(--mx-fg)">${hint}</span>`}
      <span style="display:flex; gap:10px; align-items:center; flex:none">
        <span style="width:5ch; color:#e74c3c">${mic}</span>
        <span style="width:2ch; text-align:center" title="Alt+Shift+R restores">${restore}</span>
        <span style="min-width:10ch; text-align:right; color:var(--mx-fg)">${launch}</span>
        <span style="min-width:10ch; text-align:right">${fill}</span>
        <span style="min-width:16ch; text-align:right; ${modeCss}">-- ${M.mode.toUpperCase()} --</span>
      </span>`)
  }
  return { el, render }
}
