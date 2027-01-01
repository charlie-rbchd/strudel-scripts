import type { FeatureContext } from '../../feature'
import type { State } from '../state'
import { followingView, type Mixer, VIEWS } from '../types'
import type { Prefs } from '../prefs'
import type { Mutes } from '../mutes'
import type { Buttons } from '../buttons'
import type { Actions } from '../actions'
import type { Knobs } from '../knobs'
import type { KnobKeys } from '../knob-keys'
import type { All } from '../all'
import type { Keyboard } from '../keyboard'
import type { Chain } from '../chain'
import type { Fills } from '../fills'
import type { Gating } from '../audio'
import type { Recorder } from '../recorder'
import { codePane, keepCursorInView } from '../../shared/strudel'
import { type Component, createUi, viewOf } from './shared'
import { createThemeSync } from './theme-sync'
import { createSceneSlots } from './scene-slots'
import { createChainSteps } from './chain-steps'
import { createFaderSlot } from './fader'
import { createModeLine } from './mode-line'
import { createHelpPanel } from './help-panel'
import { createKnobPanel } from './knob-panel'

// Dock: mounts the components and redraws them every frame
export function createDock({
  rt,
  M,
  mixer,
  prefs,
  mutes,
  buttons,
  knobs,
  knobKeys,
  all,
  actions,
  keyboard,
  chain,
  fills,
  audio,
  recorder,
}: {
  rt: FeatureContext
  M: State
  mixer: Mixer
  prefs: Prefs
  mutes: Mutes
  buttons: Buttons
  knobs: Knobs
  knobKeys: KnobKeys
  all: All
  actions: Actions
  keyboard: Keyboard
  chain: Chain
  fills: Fills
  audio: Gating
  recorder: Recorder
}) {
  const ui = createUi()
  const components: Record<string, Component> = {
    help: createHelpPanel({ ui, keyboard }),
    knobs: createKnobPanel({ ui, M, mixer, mutes, buttons, actions, knobs, knobKeys, all, fills }),
    scenes: createSceneSlots({ ui, M, actions }),
    chain: createChainSteps({ ui, chain, keyboard }),
    fader: createFaderSlot({ ui, M, actions, chain, keyboard }),
    mode: createModeLine({ ui, M, mixer, fills, keyboard, audio, recorder, actions }),
  }
  const dock = ui.box(`
    position:absolute; z-index:11; left:0; right:0; bottom:0;
    display:flex; flex-direction:column; gap:8px; align-items:flex-start; pointer-events:none;
    font-size:12px; line-height:1.2; font-family:var(--mx-font,monospace);
  `)
  dock.id = 'mixer-dock'
  // Everything starts at the left, like the code: a bar along the bottom with the scenes and the mode line, and on it the
  // tracks with their knobs
  const panels = ui.box('position:relative; align-self:stretch; padding:8px 12px 0;')
  Object.assign(components.help.el.style, { position: 'absolute', left: '12px', right: '12px', bottom: '0' }) // over the knobs
  panels.append(components.knobs.el, components.help.el)
  const bar = ui.box(`
    display:flex; gap:16px; align-items:center; align-self:stretch; padding:2px 12px;
    background:${ui.mix('var(--mx-fg)', 12)}; border-top:1px solid ${ui.mix('var(--mx-fg)', 22)};
  `)
  bar.append(components.scenes.el, components.chain.el, components.fader.el, components.mode.el)
  dock.append(panels, bar)

  // mounted inside the code pane, so it can never cover the settings panel
  const host = codePane() ?? document.body
  if (getComputedStyle(host).position === 'static') {
    host.style.position = 'relative' // so the dock's absolute position is relative to the pane
    rt.onCleanup(() => (host.style.position = ''))
  }
  host.appendChild(dock)
  rt.onCleanup(() => dock.remove())

  // the editor ends where the dock starts
  let room = 0
  const makeRoom = (height: number) => {
    if (height === room || host === document.body) return
    room = height
    keepCursorInView(() => (host.style.paddingBottom = height ? `${height}px` : ''))
  }
  rt.onCleanup(() => makeRoom(0))

  mixer.setView = (view) => {
    if (!VIEWS.includes(view)) return
    M.view = view
    prefs.save()
  }
  mixer.cycleView = () => mixer.setView(followingView(M.view))

  // one failing component must not stop the others, and only warns once
  const warned = new Set<string>()
  const attempt = (name: string, fn: () => void) => {
    try {
      fn()
    } catch (err) {
      if (!warned.has(name)) console.warn(`mixer dock, ${name}:`, err)
      warned.add(name)
    }
  }

  const syncTheme = createThemeSync(dock)
  let raf = 0
  let frame = 0
  const draw = () => {
    raf = requestAnimationFrame(draw)
    const isHidden = viewOf(M) === 'hidden'
    panels.style.display = isHidden ? 'none' : '' // the bar stays while you pick, as it shows what you pick
    dock.style.display = isHidden && !M.picked.view ? 'none' : 'flex'
    if (dock.style.display === 'none') return makeRoom(0)
    if (frame++ % 30 === 0) attempt('theme', syncTheme) // about twice a second
    const isHelp = keyboard.helpShown() // in place of the knobs, which leaves more room for the code
    components.knobs.el.style.display = isHelp ? 'none' : 'flex'
    for (const name in components) if (name !== 'knobs' || !isHelp) attempt(name, components[name].render) // they can't be measured while hidden
    makeRoom(dock.offsetHeight)
  }
  rt.onCleanup(() => cancelAnimationFrame(raf))
  draw()
}
