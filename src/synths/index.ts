import type { FeatureContext } from '../feature'
import * as strudel from '../shared/strudel'
import { installDco } from './dco'
import { createGlide } from './glide'
import { dco } from './oscillator'
import { resonator } from './resonator'
import { installResonators } from './resonators'
import { installStrum } from './strum'

// Sounds of our own: `dco`, and the plucked and struck ones. Their notes can slide from one to the next, and
// chords can be strummed.
export function installSynths(rt: FeatureContext) {
  if (!globalThis.registerSound || !globalThis.registerControl) return
  const glide = createGlide()
  globalThis.registerControl('glide')
  installDco(rt, glide)
  installResonators(rt, glide)
  installStrum(rt)

  // ahead of the first note, once the prebake has run, since it can have settings for the audio
  const timeout = setTimeout(() => {
    const context = strudel.audioController()?.audioContext
    if (!context?.audioWorklet) return
    ;[dco, resonator].forEach((x) => x.prepare(context).catch((err) => console.warn('synths:', err)))
  })
  rt.onCleanup(() => {
    clearTimeout(timeout)
    Reflect.deleteProperty(Pattern.prototype, 'glide')
  })
}
