import type { FeatureContext } from '../feature'
import { extensions } from '../shared/extensions'
import { type Word, wordOf } from '../shared/follow'

// pitchOf('liveinput', scale): the note that is sung, as a control. The live input knows it. The notes of a track are in
// the code already.
export function installPitchOf(rt: FeatureContext) {
  globalThis.pitchOf = (sound, scale) => {
    if (wordOf(sound) !== 'liveinput')
      throw new Error(`pitchOf only follows 'liveinput', as the code knows the notes of a track`)
    const pitch = extensions().find((x) => x.pitch)?.pitch
    if (!pitch) throw new Error('pitchOf needs live-input.js')
    return pitch(scale)
  }
  rt.onCleanup(() => {
    if (!rt.reinstalling) Reflect.deleteProperty(globalThis, 'pitchOf')
  })
}

declare global {
  var pitchOf: (sound: Word, scale?: string | Pattern) => Pattern
}
