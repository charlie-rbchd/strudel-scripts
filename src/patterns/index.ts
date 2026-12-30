import type { FeatureContext } from '../feature'
import { installChaos } from './chaos'
import { installMutate } from './mutate'
import { installOpen } from './open'
import { installStrum } from './strum'
import { installTie } from './tie'
import { installTrail } from './trail'

// Functions and signals for patterns, which work with any sound
export function installPatterns(rt: FeatureContext) {
  installStrum(rt)
  installMutate(rt)
  installOpen(rt)
  installTie(rt)
  installTrail(rt)
  installChaos(rt)
}
