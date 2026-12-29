// *ੈ✩‧₊˚༺☆༻*ੈ✩‧₊˚
// My own prebake: every feature, and the settings I like. The features don't depend on this file.
import './entries/strudel-fixes'
import './entries/vim-clipboard'
import './entries/theme'
import './entries/live-input'
import './entries/mixer'
import './entries/synths'
import './entries/patterns'
import './entries/effects'
import './entries/master'
import { keepHydra } from './keep-hydra'

// a steeper gain curve than Strudel's: this changes how loud every pattern is
setGainCurve((x) => Math.pow(x, 2))

// Less delay between playing and hearing, for the live input. If the sound crackles, remove this.
// It works because nothing above opens the audio yet.
globalThis.AudioContext = class extends AudioContext {
  constructor(options?: AudioContextOptions) {
    super({ latencyHint: 0, ...options })
  }
}

keepHydra()
