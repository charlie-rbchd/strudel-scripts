// *ੈ✩‧₊˚༺☆༻*ੈ✩‧₊˚
import { installClipboard } from './clipboard'
import { installFeature } from './feature'
import { installPerformanceMixer } from './mixer'
import { installTheme } from './theme'

// todo(cha): realtime auto-tune effect

// sane defaults
setGainCurve((x) => Math.pow(x, 2))

// the names key each feature's cleanup function on globalThis, so keep them stable
installFeature('vimSystemClipboard', installClipboard)
installFeature('themeOverrides', installTheme)
installFeature('mixer', installPerformanceMixer)
