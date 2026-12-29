import type { FeatureContext } from '../feature'
import { installStrum } from './strum'

// Functions for patterns, which work with any sound
export function installPatterns(rt: FeatureContext) {
  installStrum(rt)
}
