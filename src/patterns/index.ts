import type { FeatureContext } from '../feature'
import { installMutate } from './mutate'
import { installStrum } from './strum'

// Functions for patterns, which work with any sound
export function installPatterns(rt: FeatureContext) {
  installStrum(rt)
  installMutate(rt)
}
