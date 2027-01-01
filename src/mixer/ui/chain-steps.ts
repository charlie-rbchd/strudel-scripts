import type { Component, Ui } from './shared'
import type { Chain } from '../chain'
import type { Keyboard } from '../keyboard'

// The chain of scenes, which is dimmed while it is paused. Each step is as wide as its scene lasts, and
// the one that plays fills up. A click goes to one.
const NARROWEST = 20 // px, for its number
const PER_CYCLE = 1.5 // px on top of that, or less to stay within the most
const WIDEST = 280 // px, all of them together
export function createChainSteps({ ui, chain, keyboard }: { ui: Ui; chain: Chain; keyboard: Keyboard }): Component {
  const el = ui.box(
    'display:none; gap:3px; align-items:center; flex:none; color:var(--mx-dim); pointer-events:auto; user-select:none;',
  )
  el.dataset.r = 'chain'
  const setHtml = ui.htmlSetter(el)

  // not a click, as the steps are drawn again all the time
  el.addEventListener('pointerdown', (e) => {
    const step = e.target instanceof Element && e.target.closest<HTMLElement>('[data-step]')
    if (step && e.button === 0) chain.pick(Number(step.dataset.step))
  })
  el.addEventListener('mousedown', (e) => e.preventDefault()) // the editor keeps the focus

  // how long the selected one lasts, or the next one that you add here
  const length = (cycles: number, isSelected: boolean) =>
    `<span>${isSelected ? '' : keyboard.isShiftDown() ? '↗_' : '_'}<span style="margin-left:3px; font-size:.8em; opacity:.75">${cycles}</span></span>`

  const render = () => {
    const view = chain.view()
    el.style.display = view ? 'flex' : 'none'
    if (!view) return
    const { steps, now, target, selected, done, cursor, isOn: isPlaying } = view
    const total = steps.reduce((sum, { cycles }) => sum + cycles, 0)
    const perCycle = Math.min(PER_CYCLE, (WIDEST - NARROWEST * steps.length) / total)
    const step = (it: (typeof steps)[number], i: number) => {
      const { scene, glide, cycles } = it
      const isOn = it === now
      const color = isOn || it === target || it === selected ? 'var(--mx-fg)' : 'var(--mx-dim)'
      const filled = `${isOn ? Math.round(done * 100) : 0}%`
      return `
        <span data-step="${i}" style="
          cursor:pointer; width:${Math.round(NARROWEST + cycles * perCycle)}px; padding:1px 0; white-space:nowrap; border-radius:3px; text-align:center; box-sizing:border-box;
          border:1px ${it === target ? 'dashed' : 'solid'} ${color}; color:${color};
          ${it === selected ? 'outline:1px solid var(--mx-fg); outline-offset:1px;' : ''}
          background:linear-gradient(to right, ${ui.mix('var(--mx-fg)', 35)} ${filled}, transparent ${filled});
        ">${glide ? '↗' : ''}${scene}</span>${cursor?.after === i ? length(cursor.cycles, !!selected) : ''}`
    }
    el.style.opacity = isPlaying ? '1' : '.5'
    setHtml(`
      <span style="margin-right:4px">chain</span>
      ${cursor?.after === -1 ? length(cursor.cycles, false) : ''}${steps.map(step).join('')}`)
  }
  return { el, render }
}
