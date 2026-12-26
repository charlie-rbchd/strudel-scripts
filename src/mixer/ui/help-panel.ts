import type { Component, Ui } from './shared'
import type { Keyboard } from '../keyboard'

// Help panel, generated from the keymap
export function createHelpPanel({ ui, keyboard }: { ui: Ui; keyboard: Keyboard }): Component {
  const { esc, mix } = ui
  const el = ui.box(`
    display:none; grid-template-columns:auto 1fr; gap:3px 14px; text-align:left; padding:8px 12px;
    border-radius:8px; color:var(--mx-fg);
    background:${mix('var(--mx-fg)', 12)}; border:1px solid ${mix('var(--mx-fg)', 22)};
  `)
  const row = (b: { label: string; doc: string }) => `
    <b style="font-weight:500">${esc(b.label)}</b>
    <span>${esc(b.doc)}</span>`
  const list = () => `
    <div style="grid-column:1/3; color:var(--mx-dim)">every shortcut is alt + …</div>
    ${[keyboard.DIGIT, ...keyboard.bindings()].map(row).join('')}`

  let shown = false
  const render = () => {
    const on = keyboard.helpShown()
    if (on === shown) return
    shown = on
    if (on) el.innerHTML = list()
    el.style.display = on ? 'grid' : 'none'
  }
  return { el, render }
}
