import type { FeatureContext } from '../feature'
import { installLetters } from './letters'
import { createNoteRecorder } from './note-recorder'
import { installPlayer } from './player'

// played(): a track that you play yourself, and that can become code
export function installPlayed(rt: FeatureContext) {
  const recorder = createNoteRecorder()
  installLetters(rt, installPlayer(rt, recorder), recorder)
}
