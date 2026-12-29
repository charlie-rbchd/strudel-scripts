import type { FeatureContext } from '../feature'
import { installChaos } from './chaos'
import { installMutate } from './mutate'
import { installStrum } from './strum'

// Functions and signals for patterns, which work with any sound
export function installPatterns(rt: FeatureContext) {
  installStrum(rt)
  installMutate(rt)
  installChaos(rt)
}
