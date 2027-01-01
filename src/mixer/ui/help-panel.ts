import type { Binding } from '../../shared/extensions'
import type { Component, Ui } from './shared'
import type { Keyboard } from '../keyboard'
import { DELETE, ENTER, SHIFT } from '../../shared/hint'

// Help panel, generated from the keymap
export function createHelpPanel({ ui, keyboard }: { ui: Ui; keyboard: Keyboard }): Component {
  const { esc, mix } = ui
  const el = ui.box(`
    display:none; box-sizing:border-box; text-align:left; padding:8px 12px;
    border-radius:8px; color:var(--mx-fg);
    background:${mix('var(--mx-fg)', 12)}; border:1px solid ${mix('var(--mx-fg)', 22)};
  `)
  const key = (label: string) => `<b style="font-weight:500">${esc(label)}</b>`
  const more = ([label, doc]: [string, string]) =>
    `<span>${key(label)} <span style="color:var(--mx-dim)">${esc(doc)}</span></span>`
  const row = (b: Binding) => `
    <div style="display:grid; grid-template-columns:70px 1fr; gap:14px; padding:2px 0; break-inside:avoid">
      ${key(b.label)}
      <div style="display:flex; flex-wrap:wrap; gap:2px 14px">
        <span>${esc(b.doc)}</span>${(b.more ?? []).map(more).join('')}
      </div>
    </div>`
  const list = () => `
    <div style="color:var(--mx-dim); margin-bottom:4px">every shortcut is alt + … · hold a letter, or tap it to keep it on · in momentary mode, hold the last key · ${SHIFT} shift · ${DELETE} delete · ${ENTER} enter</div>
    <div style="columns:2 340px; column-gap:28px">${[keyboard.DIGIT, ...keyboard.bindings()].map(row).join('')}</div>`

  let shown = false
  const render = () => {
    const on = keyboard.helpShown()
    if (on === shown) return
    shown = on
    if (on) el.innerHTML = list()
    el.style.display = on ? 'block' : 'none'
  }
  return { el, render }
}
