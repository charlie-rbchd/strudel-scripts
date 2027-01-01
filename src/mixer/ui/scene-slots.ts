import type { Component, Ui } from './shared'
import type { State } from '../state'
import type { Actions } from '../actions'

// Scene slots, filled = solid, active = solid outline, queued or on its way = dashed outline, held = inverted. A click goes to one.
export function createSceneSlots({ ui, M, actions }: { ui: Ui; M: State; actions: Actions }): Component {
  const el = ui.box(`
    display:flex; gap:4px; align-items:center; flex:none; color:var(--mx-dim); padding:4px 0;
    pointer-events:auto; user-select:none;
  `)
  const setHtml = ui.htmlSetter(el)

  // On all of them, as each is drawn again when it changes
  const MOUSE = 'scene slot'
  const end = () => actions.release(MOUSE)
  el.addEventListener('mousedown', (e) => e.preventDefault()) // the editor keeps the focus
  el.addEventListener('pointerdown', (e) => {
    const slot = e.target instanceof Element && e.target.closest<HTMLElement>('[data-scene]')
    if (e.button !== 0 || !slot) return
    el.setPointerCapture(e.pointerId)
    actions.recallScene(Number(slot.dataset.scene), MOUSE)
  })
  el.addEventListener('pointermove', (e) => !(e.buttons & 1) && end()) // the release can go elsewhere
  el.addEventListener('pointerup', end)
  el.addEventListener('pointercancel', end)

  const slot = (i: number) => {
    const otherEnd = M.fader && (M.fader.at === 0 ? M.fader.scene : M.fader.active.scene)
    const filled = !!M.scenes[i]
    const outline =
      (M.staged?.restore?.scene ?? M.staged?.scene) === i || (M.morph?.scene === i && !M.morph.landed) || otherEnd === i
        ? '2px dashed var(--mx-fg)'
        : i === M.scene
          ? '2px solid var(--mx-fg)'
          : '2px solid transparent'
    const held = M.held?.scene === i
    return `
      <span data-scene="${i}" style="
        ${filled ? 'cursor:pointer;' : ''} width:18px; padding:2px 0; border-radius:3px; text-align:center;
        background:${held ? 'var(--mx-fg)' : filled ? 'var(--mx-stored)' : 'transparent'};
        color:${held ? 'var(--mx-bg)' : filled ? 'var(--mx-stored-text)' : 'var(--mx-dim)'};
        outline:${outline}; ${i === 1 ? 'margin-left:5px;' : '' /* the outline takes room from the label */}
      ">${i}</span>`
  }

  const render = () => {
    const used = Object.keys(M.scenes).map(Number)
    const n = Math.min(9, Math.max(4, M.scene, ...used))
    setHtml(`scene ${Array.from({ length: n }, (_, i) => slot(i + 1)).join('')}`)
  }
  return { el, render }
}
