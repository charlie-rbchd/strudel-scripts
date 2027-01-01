import type { FeatureContext } from '../feature'
import { installLetters } from './letters'
import { createNoteRecorder } from './note-recorder'
import { installPlayer } from './player'

// jam(): a track that you play yourself, and that can become code
export function installJam(rt: FeatureContext) {
  const recorder = createNoteRecorder()
  installLetters(rt, installPlayer(rt, recorder), recorder)
}
