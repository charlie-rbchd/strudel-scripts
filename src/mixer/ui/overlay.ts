import type { FeatureContext } from '../../feature'
import type { State } from '../state'
import type { Mixer } from '../types'
import type { Prefs } from '../prefs'
import type { Mutes } from '../mutes'
import type { Knobs } from '../knobs'
import type { Keyboard } from '../keyboard'
import type { Fills } from '../fills'
import type { Gating } from '../audio'
import type { Recorder } from '../recorder'
import { codePane } from '../../shared/strudel'
import { type Component, createUi } from './shared'
import { createThemeSync } from './theme-sync'
import { createTrackGrid } from './track-grid'
import { createSceneSlots } from './scene-slots'
import { createModeLine } from './mode-line'
import { createHelpPanel } from './help-panel'
import { createKnobPanel } from './knob-panel'

// Overlay: mounts the components and redraws them every frame
export function createOverlay({
  rt,
  M,
  mixer,
  prefs,
  mutes,
  knobs,
  keyboard,
  fills,
  audio,
  recorder,
}: {
  rt: FeatureContext
  M: State
  mixer: Mixer
  prefs: Prefs
  mutes: Mutes
  knobs: Knobs
  keyboard: Keyboard
  fills: Fills
  audio: Gating
  recorder: Recorder
}) {
  const ui = createUi()
  const tracks = createTrackGrid({ ui, M, mutes, fills })
  const components: Record<string, Component> = {
    help: createHelpPanel({ ui, keyboard }),
    knobs: createKnobPanel({ ui, M, mixer, mutes, knobs, trackLabel: tracks.trackLabel }), // group headers show track numbers
    tracks,
    scenes: createSceneSlots({ ui, M }),
    mode: createModeLine({ ui, M, fills, keyboard, audio, recorder }),
  }
  const overlay = ui.box(`
    position:absolute; z-index:11; left:0; right:0; bottom:0;
    display:flex; flex-direction:column; gap:8px; align-items:flex-start; pointer-events:none;
    font-size:12px; line-height:1.2; font-family:var(--mx-font,monospace);
  `)
  overlay.id = 'mixer-overlay'
  // Everything starts at the left, like the code: a bar along the bottom with the scenes and the mode line, and on it the
  // tracks and then the knobs, which take the rest of the width
  const panels = ui.box(`
    display:flex; gap:12px; align-items:flex-end; align-self:stretch; padding:0 12px;
  `)
  panels.append(components.tracks.el, components.knobs.el)
  const bar = ui.box(`
    display:flex; gap:16px; align-items:center; align-self:stretch; padding:2px 12px;
    background:${ui.mix('var(--mx-fg)', 12)}; border-top:1px solid ${ui.mix('var(--mx-fg)', 22)};
  `)
  bar.append(components.scenes.el, components.mode.el)
  components.help.el.style.marginLeft = '12px'
  overlay.append(components.help.el, panels, bar)

  // mounted inside the code pane, so it can never cover the settings panel
  const host = codePane() ?? document.body
  if (getComputedStyle(host).position === 'static') {
    host.style.position = 'relative' // so the overlay's absolute position is relative to the pane
    rt.onCleanup(() => (host.style.position = ''))
  }
  host.appendChild(overlay)
  rt.onCleanup(() => overlay.remove())

  const applyHidden = () => {
    overlay.style.display = M.hidden ? 'none' : 'flex'
  }
  applyHidden()
  mixer.toggleOverlay = () => {
    M.hidden = !M.hidden
    applyHidden()
    prefs.save()
  }

  // one failing component must not stop the others, and only warns once
  const warned = new Set<string>()
  const attempt = (name: string, fn: () => void) => {
    try {
      fn()
    } catch (err) {
      if (!warned.has(name)) console.warn(`mixer overlay, ${name}:`, err)
      warned.add(name)
    }
  }

  const syncTheme = createThemeSync(overlay)
  let raf = 0
  let frame = 0
  const draw = () => {
    raf = requestAnimationFrame(draw)
    if (M.hidden) return
    if (frame++ % 30 === 0) attempt('theme', syncTheme) // about twice a second
    for (const name in components) attempt(name, components[name].render)
  }
  rt.onCleanup(() => cancelAnimationFrame(raf))
  draw()
}
