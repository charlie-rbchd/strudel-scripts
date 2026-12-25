import type { FeatureContext } from '../feature'
import type { Mixer } from './types'
import { createMixes } from './mixes'
import { createMixStore } from './mix-store'
import { createState } from './state'
import { createPrefs } from './prefs'
import { createEvaluation } from './evaluation'
import { createQuantize } from './quantize'
import { createMutes } from './mutes'
import { createSession } from './session'
import { createScenes } from './scenes'
import { createKnobs } from './knobs'
import { createLiveKnobs } from './live-knobs'
import { createFills } from './fills'
import { createAudio } from './audio'
import { createLiveInput } from './live-input'
import { createTrackKeys } from './track-keys'
import { createTracks } from './tracks'
import { createActions } from './actions'
import { createKeyboard } from './keyboard'
import { createOverlay } from './ui/overlay'
import { createOutputWatch } from './output-watch'
import { createDiagnostics } from './diagnostics'

// Elektron-style performance mixer.
// This is the only place that knows how the pieces connect.
export function installPerformanceMixer(rt: FeatureContext) {
  // Order matters only where a factory needs another's result at creation time.
  // Features reach each other at runtime through `mixer`, so there are no cycles.
  const mixes = createMixes()
  const M = createState({ mixes })
  const store = createMixStore({ M, mixes })
  const mixer = (globalThis.mixer = {} as Mixer)
  const prefs = createPrefs(M)
  const evaluation = createEvaluation({ rt })
  const quantize = createQuantize({ rt, M, mixer, store, prefs })
  const mutes = createMutes({ M, mixer, store, evaluation })
  const session = createSession({ M, mixer, store, mutes, prefs, quantize })
  const scenes = createScenes({ M, mixer, mixes, store, evaluation })
  const audio = createAudio({ rt, M, mutes, evaluation, quantize })
  const liveKnobs = createLiveKnobs({ rt, M, quantize, audio })
  const knobs = createKnobs({ M, mixer, store, evaluation, quantize, liveKnobs })
  const fills = createFills({ rt, M, mixer, prefs, evaluation })
  createLiveInput({ rt, M, mixer, prefs, audio })
  const trackKeys = createTrackKeys({ M, store, evaluation, persistScenes: scenes.persist })
  const tracks = createTracks({ M, mixer, store, mutes, audio, fills, evaluation, quantize, trackKeys })
  evaluation.hookPlaying((pat) => liveKnobs.apply(tracks.mute(pat)))
  const actions = createActions({ M, mixer, store, mutes, session, knobs, fills, quantize })
  const keyboard = createKeyboard({ rt, M, mixer, actions, knobs, quantize })
  createOverlay({ rt, M, mixer, prefs, mutes, knobs, keyboard, fills })
  const output = createOutputWatch({ rt })
  createDiagnostics({ rt, M, audio, output, mixer })
}
