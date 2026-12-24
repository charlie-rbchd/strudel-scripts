import type { FeatureContext } from '../feature'
import type { Mixer } from './types'
import { createMixes } from './mixes'
import { createState } from './state'
import { createPrefs } from './prefs'
import { createEvaluation } from './evaluation'
import { createMutes } from './mutes'
import { createSession } from './session'
import { createScenes } from './scenes'
import { createKnobs } from './knobs'
import { createFills } from './fills'
import { createAudio } from './audio'
import { createLiveInput } from './live-input'
import { createTracks } from './tracks'
import { createKeyboard } from './keyboard'
import { createOverlay } from './ui/overlay'
import { createDiagnostics } from './diagnostics'

// Elektron-style performance mixer.
// This is the only place that knows how the pieces connect.
// todo(cha): live knobs change in superdough
export function installPerformanceMixer(rt: FeatureContext) {
  // Order matters only where a factory needs another's result at creation time.
  // Features reach each other at runtime through `mixer`, so there are no cycles.
  const mixes = createMixes()
  const M = createState({ mixes })
  const mixer = (globalThis.mixer = {} as Mixer)
  const prefs = createPrefs(M)
  const evaluation = createEvaluation({ rt })
  const mutes = createMutes({ M, mixer, evaluation })
  const session = createSession({ M, mixer, mixes, mutes, prefs })
  createScenes({ M, mixer, mixes, session, evaluation })
  const knobs = createKnobs({ M, mixer, evaluation })
  const fills = createFills({ rt, M, mixer, prefs, evaluation })
  const audio = createAudio({ rt, M, mutes, evaluation })
  createLiveInput({ rt, M, mixer, prefs, audio })
  createTracks({ M, mixer, mutes, audio, fills, evaluation })
  const keyboard = createKeyboard({ rt, M, mixer, mutes, session, knobs, fills })
  createOverlay({ rt, M, mixer, prefs, mutes, knobs, keyboard, fills })
  createDiagnostics({ rt, M, audio, mixer })
}
