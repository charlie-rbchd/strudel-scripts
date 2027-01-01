import type { Component, Ui } from './shared'
import type { Chain } from '../chain'

// The chain of scenes, which is dimmed while it doesn't play. Each step is as wide as its scene lasts, and
// the one that plays fills up.
const NARROWEST = 22 // px, for its number
const PER_CYCLE = 3 // px on top of that, or less to stay within the most
const WIDEST = 340 // px, all of them together
export function createChainSteps({ ui, chain }: { ui: Ui; chain: Chain }): Component {
  const el = ui.box('display:none; gap:3px; align-items:center; flex:none; color:var(--mx-dim);')
  el.dataset.r = 'chain'
  const setHtml = ui.htmlSetter(el)

  const render = () => {
    const view = chain.view()
    el.style.display = view ? 'flex' : 'none'
    if (!view) return
    const { steps, index, done, next, isOn: isPlaying } = view
    const total = steps.reduce((sum, { cycles }) => sum + cycles, 0)
    const perCycle = Math.min(PER_CYCLE, (WIDEST - NARROWEST * steps.length) / total)
    const step = ({ scene, glide, cycles }: (typeof steps)[number], i: number) => {
      const isOn = i === index
      const filled = `${isOn ? Math.round(done * 100) : 0}%`
      return `
        <span style="
          width:${Math.round(NARROWEST + cycles * perCycle)}px; padding:1px 0; white-space:nowrap; border-radius:3px; text-align:center; box-sizing:border-box;
          border:1px solid ${isOn ? 'var(--mx-fg)' : 'var(--mx-dim)'}; color:${isOn ? 'var(--mx-fg)' : 'var(--mx-dim)'};
          background:linear-gradient(to right, ${ui.mix('var(--mx-fg)', 35)} ${filled}, transparent ${filled});
        ">${glide ? '↗' : ''}${scene}</span>`
    }
    el.style.opacity = isPlaying ? '1' : '.5'
    setHtml(`
      <span style="margin-right:4px">chain</span>
      ${steps.map(step).join('')}${next ? `<span>_<span style="margin-left:3px; font-size:.8em; opacity:.75">${next}</span></span>` : ''}`)
  }
  return { el, render }
}
