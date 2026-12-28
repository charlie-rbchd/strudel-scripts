import type { Binding } from '../../shared/extensions'
import type { Component, Ui } from './shared'
import type { Keyboard } from '../keyboard'

// Help panel, generated from the keymap
export function createHelpPanel({ ui, keyboard }: { ui: Ui; keyboard: Keyboard }): Component {
  const { esc, mix } = ui
  const el = ui.box(`
    display:none; grid-template-columns:auto 1fr; gap:4px 14px; max-width:600px; box-sizing:border-box; text-align:left; padding:8px 12px;
    border-radius:8px; color:var(--mx-fg);
    background:${mix('var(--mx-fg)', 12)}; border:1px solid ${mix('var(--mx-fg)', 22)};
  `)
  const key = (label: string) => `<b style="font-weight:500">${esc(label)}</b>`
  // `more` only wraps in between two keys
  const more = ([label, doc]: [string, string]) =>
    `<span style="white-space:nowrap">${key(label)} <span style="color:var(--mx-dim)">${esc(doc)}</span></span>`
  const row = (b: Binding) => `
    ${key(b.label)}
    <div style="display:flex; flex-wrap:wrap; gap:2px 14px">
      <span>${esc(b.doc)}</span>${(b.more ?? []).map(more).join('')}
    </div>`
  const list = () => `
    <div style="grid-column:1/3; color:var(--mx-dim)">every shortcut is alt + … · in momentary mode, hold the last key</div>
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
