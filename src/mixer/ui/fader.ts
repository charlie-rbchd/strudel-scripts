import type { Component, Ui } from './shared'
import type { State } from '../state'
import type { Actions } from '../actions'
import type { Chain } from '../chain'
import type { Keyboard } from '../keyboard'
import { faderView, isFaderSelected, selectFader } from '../fader'
import { clamp01 } from '../../shared/range'

const WIDTH = 100 // pixels between its ends

// The fader between two scenes, while there is one. It shares its place with the chain. Built once and updated in place,
// so a drag survives redraws.
export function createFaderSlot({
  ui,
  M,
  actions,
  chain,
  keyboard,
}: {
  ui: Ui
  M: State
  actions: Actions
  chain: Chain
  keyboard: Keyboard
}): Component {
  const el = ui.box(`
    display:none; gap:8px; align-items:center; flex:none; padding:3px 6px; border-radius:4px;
    color:var(--mx-fg); font-weight:bold; pointer-events:auto; user-select:none;
  `)
  el.dataset.r = 'fader'
  const LINE = 'position:absolute; left:0; top:8px; height:2px; border-radius:1px;'
  el.innerHTML = `
    <span data-r="left"></span>
    <div data-r="rail" style="position:relative; width:${WIDTH}px; height:18px; cursor:ew-resize; touch-action:none">
      <div style="${LINE} width:100%; background:var(--mx-dim)"></div>
      <div data-r="done" style="${LINE} background:var(--mx-fg)"></div>
      <div data-r="handle" style="
        position:absolute; top:2px; width:8px; height:14px; margin-left:-4px; border-radius:2px; background:var(--mx-fg);
      "></div>
    </div>
    <span data-r="right"></span>`
  const r = ui.refs(el, 'left', 'rail', 'done', 'handle', 'right')

  let drag: { x: number; pos: number } | null = null
  const end = () => {
    drag = null
  }
  r.rail.addEventListener('pointerdown', (e) => {
    const view = faderView(M)
    if (e.button !== 0 || !view) return
    r.rail.setPointerCapture(e.pointerId)
    selectFader(M)
    drag = { x: e.clientX, pos: view.pos }
    actions.moveFader(view.pos) // the clock lets go of it
  })
  r.rail.addEventListener('pointermove', (e) => {
    if (!(e.buttons & 1)) end() // the release can go elsewhere
    if (!drag || !M.fader) return
    const width = e.shiftKey ? WIDTH * 10 : WIDTH // shift for fine, as for a dial
    actions.moveFader(clamp01(drag.pos + (e.clientX - drag.x) / width))
  })
  r.rail.addEventListener('pointerup', end)
  r.rail.addEventListener('pointercancel', end)
  r.rail.addEventListener('dblclick', () => actions.moveFader(0)) // snap back

  const render = () => {
    const view = chain.view(keyboard.isActive('KeyN')) ? null : faderView(M)
    el.style.display = view ? 'flex' : 'none'
    if (!view) return
    el.style.outline = isFaderSelected(M) ? '1px solid var(--mx-fg)' : '1px solid transparent'
    // back to the scene that you are in: from what you have now
    ui.setText(r.left, view.left === view.right ? 'now' : String(view.left))
    ui.setText(r.right, String(view.right))
    r.done.style.width = r.handle.style.left = `${view.pos * 100}%`
  }
  return { el, render }
}
