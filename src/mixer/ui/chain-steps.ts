import type { Component, Ui } from './shared'
import type { Chain } from '../chain'
import type { Keyboard } from '../keyboard'

// The chain of scenes, which is dimmed while it is paused. Each step is as wide as its scene lasts, and
// the one that plays fills up. The selected one is inverted, as what you pick in the mode line. A click goes to one,
// and on the word before them, it plays or pauses the chain.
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
    if (e.button !== 0 || !(e.target instanceof Element)) return
    const step = e.target.closest<HTMLElement>('[data-step]')
    if (step) chain.pick(Number(step.dataset.step))
    else if (e.target.closest('[data-r=toggle]')) chain.toggle()
  })
  el.addEventListener('mousedown', (e) => e.preventDefault()) // the editor keeps the focus

  // how long the selected one lasts, or the next one that you add here
  const length = (cycles: number, isSelected: boolean) =>
    `<span>${isSelected ? '' : keyboard.isShiftDown() ? '↗_' : '_'}<span style="margin-left:3px; font-size:.8em; opacity:.75">${cycles}</span></span>`

  const render = () => {
    const view = chain.view(keyboard.isActive('KeyN'))
    el.style.display = view ? 'flex' : 'none'
    if (!view) return
    const { steps, now, target, selected, isEmpty, done, cursor, isOn: isPlaying } = view
    const total = steps.reduce((sum, { cycles }) => sum + cycles, 0)
    const perCycle = Math.min(PER_CYCLE, (WIDEST - NARROWEST * steps.length) / total)
    const step = (it: (typeof steps)[number], i: number) => {
      const { scene, glide, cycles } = it
      const isOn = it === now
      const isNext = it === target
      const isSelected = it === selected
      const line = isOn || isNext || isSelected ? 'var(--mx-fg)' : 'var(--mx-dim)'
      const back = isSelected ? 'var(--mx-fg)' : 'transparent'
      const fill = ui.mix('var(--mx-fg)', isSelected ? 65 : 35)
      const filled = `${isOn ? Math.round(done * 100) : 0}%`
      return `
        <span data-step="${i}" style="
          ${isEmpty(it) ? 'opacity:.4;' : 'cursor:pointer;'} width:${Math.round(NARROWEST + cycles * perCycle)}px; padding:1px 0; white-space:nowrap; border-radius:3px; text-align:center; box-sizing:border-box;
          border:1px ${isNext && !isSelected ? 'dashed' : 'solid'} ${line}; color:${isSelected ? 'var(--mx-bg)' : line};
          ${isNext && isSelected ? 'outline:1px dashed var(--mx-fg); outline-offset:1px;' : ''}
          background:linear-gradient(to right, ${fill} ${filled}, ${back} ${filled});
        ">${glide ? '↗' : ''}${scene}</span>${cursor?.after === i ? length(cursor.cycles, !!selected) : ''}`
    }
    el.style.opacity = isPlaying ? '1' : '.5'
    setHtml(`
      <span data-r="toggle" style="cursor:pointer; margin-right:1px; padding:3px 3px 3px 0">chain</span>
      ${cursor?.after === -1 ? length(cursor.cycles, false) : ''}${steps.map(step).join('')}`)
  }
  return { el, render }
}
