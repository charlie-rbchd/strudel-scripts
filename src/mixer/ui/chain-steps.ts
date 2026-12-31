import type { Component, Ui } from './shared'
import type { Chain } from '../chain'

const SHOWN = 8 // steps

// The chain of scenes, while it plays or while you make it. The step that plays fills up.
export function createChainSteps({ ui, chain }: { ui: Ui; chain: Chain }): Component {
  const el = ui.box('display:none; gap:4px; align-items:center; flex:none; color:var(--mx-dim);')
  el.dataset.r = 'chain'
  const setHtml = ui.htmlSetter(el)

  const render = () => {
    const view = chain.view()
    el.style.display = view ? 'flex' : 'none'
    if (!view) return
    const { steps, index, done, isNew } = view
    // those around the one that plays, or the last ones that you made
    const first = Math.max(0, Math.min((index ?? steps.length) - 3, steps.length - SHOWN))
    const step = ({ scene, glide }: (typeof steps)[number], i: number) => {
      const isOn = i + first === index
      const filled = `${isOn ? Math.round(done * 100) : 0}%`
      return `
        <span style="
          min-width:22px; padding:1px 0; border-radius:3px; text-align:center; box-sizing:border-box;
          border:1px solid ${isOn ? 'var(--mx-fg)' : 'var(--mx-dim)'}; color:${isOn ? 'var(--mx-fg)' : 'var(--mx-dim)'};
          background:linear-gradient(to right, ${ui.mix('var(--mx-fg)', 35)} ${filled}, transparent ${filled});
        ">${glide ? '↗' : ''}${scene}</span>`
    }
    const shown = steps.slice(first, first + SHOWN)
    setHtml(`
      <span style="margin-right:4px">chain</span>
      ${first > 0 ? '…' : ''}${shown.map(step).join('')}${first + SHOWN < steps.length ? '…' : ''}${isNew ? '_' : ''}`)
  }
  return { el, render }
}
