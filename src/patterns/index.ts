import type { FeatureContext } from '../feature'
import { addToReference } from '../shared/reference'
import { PATTERN_DOCS } from './reference'
import { installBranch } from './branch'
import { installChaos } from './chaos'
import { installLevelOf } from './level-of'
import { installMutate } from './mutate'
import { installOpen } from './open'
import { installPitchOf } from './pitch-of'
import { installRandomLfo } from './random-lfo'
import { installStrum } from './strum'
import { installTie } from './tie'
import { installTrail } from './trail'

// Functions, signals and LFO shapes for patterns, which work with any sound
export function installPatterns(rt: FeatureContext) {
  installStrum(rt)
  installMutate(rt)
  installBranch(rt)
  installOpen(rt)
  installTie(rt)
  installTrail(rt)
  installChaos(rt)
  installRandomLfo(rt)
  installLevelOf(rt)
  installPitchOf(rt)
  addToReference(rt, PATTERN_DOCS)
}
