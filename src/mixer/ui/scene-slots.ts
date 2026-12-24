import type { Component, Ui } from './shared'
import type { State } from '../state'

// Scene slots, filled = solid, active = solid outline, queued recall = dashed outline
export function createSceneSlots({ ui, M }: { ui: Ui; M: State }): Component {
  const el = ui.box('display:flex;gap:4px;justify-content:flex-end;align-items:center;color:var(--mx-dim);')
  const setHtml = ui.htmlSetter(el)

  const slot = (i: number) => {
    const filled = !!M.scenes[i]
    const outline =
      M.staged?.scene === i
        ? '2px dashed var(--mx-fg)'
        : i === M.scene
          ? '2px solid var(--mx-fg)'
          : '2px solid transparent'
    const css =
      'width:18px;padding:2px 0;border-radius:3px;text-align:center;' +
      'background:' +
      (filled ? ui.mix('var(--mx-fg)', 30) : 'transparent') +
      ';' +
      'color:' +
      (filled ? 'var(--mx-fg)' : 'var(--mx-dim)') +
      ';' +
      'outline:' +
      outline +
      ';'
    return '<span style="' + css + '">' + i + '</span>'
  }

  const render = () => {
    const used = Object.keys(M.scenes).map(Number)
    const n = Math.min(9, Math.max(4, M.scene, ...used))
    setHtml('scene ' + Array.from({ length: n }, (_, i) => slot(i + 1)).join(''))
  }
  return { el, render }
}
