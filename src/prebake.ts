// *ੈ✩‧₊˚༺☆༻*ੈ✩‧₊˚
// My own prebake: every feature, and the settings I like. The features don't depend on this file.
import './entries/strudel-fixes'
import './entries/vim-clipboard'
import './entries/theme'
import './entries/live-input'
import './entries/mixer'

// a steeper gain curve than Strudel's: this changes how loud every pattern is
setGainCurve((x) => Math.pow(x, 2))
