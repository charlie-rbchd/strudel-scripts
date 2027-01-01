import type { FeatureContext } from '../feature'
import { addToReference } from '../shared/reference'
import { MIXER_DOCS } from './reference'
import type { Mixer } from './types'
import { extend } from '../shared/extensions'
import { createMixes } from './mixes'
import { createMixStore } from './mix-store'
import { createState } from './state'
import { createPrefs } from './prefs'
import { createEvaluation } from './evaluation'
import { createQuantize } from './quantize'
import { createMutes } from './mutes'
import { createButtons } from './buttons'
import { createMorph } from './morph'
import { createChain } from './chain'
import { createAll } from './all'
import { createPerScene } from './per-scene'
import { createSession } from './session'
import { createKeep } from './keep'
import { createScenes } from './scenes'
import { createKnobs } from './knobs'
import { createKnobKeys } from './knob-keys'
import { createLiveKnobs } from './live-knobs'
import { createFills } from './fills'
import { createAudio } from './audio'
import { createTracks } from './tracks'
import { createActions } from './actions'
import { createKeyboard } from './keyboard'
import { createRecorder } from './recorder'
import { createDock } from './ui/dock'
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
  const buttons = createButtons({ rt, M, mixer, evaluation, quantize })
  const keep = createKeep({ rt, M, mixes, store })
  const scenes = createScenes({ M, mixer, mixes, store, evaluation, keep })
  const morph = createMorph({ rt, M, mixer, mixes, store, prefs, quantize })
  const chain = createChain({ rt, M, mixer, mixes, store, morph, quantize })
  const audio = createAudio({ rt, M, mutes, evaluation, quantize })
  const liveKnobs = createLiveKnobs({ rt, M, quantize, audio, buttons })
  const knobs = createKnobs({ M, mixer, store, evaluation, quantize, liveKnobs })
  const knobKeys = createKnobKeys({ M, mixer, knobs })
  const all = createAll({ M, mixer, store, buttons, knobs, quantize })
  const session = createSession({ M, mixer, store, mutes, buttons, all, scenes, morph, prefs, quantize })
  const fills = createFills({ rt, M, mixer, prefs, evaluation })
  rt.onCleanup(
    extend('mixer', {
      follow: liveKnobs.mark,
      fills: fills.applyOther,
      orbitsOf(track) {
        const name = mutes.resolve(track)
        return { name: name ?? `track ${track}`, orbits: name ? audio.orbitsFor(name) : [] }
      },
      tracksOn: audio.tracksOn,
      sendBack(v, control) {
        const name = liveKnobs.nameOf(v, control)
        if (name !== undefined) buttons.sendBack(name)
      },
      soloed: () => M.tracks.filter((key) => mutes.status(key, M.live) === 'solo'),
      inFills: (orbit) => new Set(audio.tracksOn(orbit).flatMap((key) => [...fills.controlsOf(key)])),
    }),
  )
  const perScene = createPerScene({ rt, M, store, audio })
  const tracks = createTracks({ M, mixer, store, mutes, audio, fills, perScene, evaluation, quantize })
  evaluation.hookPlaying((pat) => perScene.decide(fills.decide(liveKnobs.apply(tracks.mute(pat)))))
  const actions = createActions({
    M,
    mixer,
    store,
    mutes,
    buttons,
    scenes,
    morph,
    session,
    knobs,
    knobKeys,
    all,
    fills,
    quantize,
  })
  const recorder = createRecorder({ rt, mixer, audio })
  const keyboard = createKeyboard({ rt, M, mixer, actions, quantize, morph, scenes, chain, all, recorder })
  createDock({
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
  })
  const output = createOutputWatch({ rt })
  createDiagnostics({ rt, M, audio, output, mixer })
  addToReference(rt, MIXER_DOCS)
}
