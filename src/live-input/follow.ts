import type { FeatureContext } from '../feature'
import { extend } from '../shared/extensions'
import { following, levelSignal, type Word, wordOf } from '../shared/follow'
import type { createTuner } from './tuner'

// The input as a control: signals that follow how loud and how high you sing.
// levelOf() of the patterns can follow it as well, and takes it from here.
export function installFollow({ rt, tuner }: { rt: FeatureContext; tuner: ReturnType<typeof createTuner> }) {
  const { heard, notesOf } = tuner
  const NAME = 'liveinput'
  rt.onCleanup(extend('inputLevel', { level: (name) => (name === NAME ? heard.level : undefined) }))
  globalThis.inputLevel = (min, max, curve) =>
    levelSignal('inputLevel', 'level:' + NAME, () => heard.level, min, max, curve)

  globalThis.pitchOf = (name, scale) => {
    if (wordOf(name) !== NAME) throw new Error(`pitchOf only follows '${NAME}', as the code knows the notes of a track`)
    // mini notation can be in the scale, so it is a pattern too
    const scales = scale === undefined ? undefined : reify(scale)
    const scaleAt = (time: Strudel.Time | number) => scales?.queryArc(time, time)[0]?.value
    let notes = scales && notesOf(scaleAt(0))
    let last = 0 // so that a held note stays where it is once you stop
    const read = () => {
      const { pitch } = heard
      if (pitch) last = notes === undefined ? pitch : closest(pitch, notes, last)
      return last
    }
    const pat = signal((time) => {
      notes = scales && notesOf(scaleAt(time))
      return heard.pitch ? read() : undefined
    }).filterValues((v) => v !== undefined)
    return following(pat, 'pitch:' + [scaleAt(0)].flat(9).join(':'), read)
  }
  globalThis.inputPitch = (scale) => pitchOf(NAME, scale)

  rt.onCleanup(() => {
    if (rt.reinstalling) return
    Reflect.deleteProperty(globalThis, 'pitchOf')
    Reflect.deleteProperty(globalThis, 'inputLevel')
    Reflect.deleteProperty(globalThis, 'inputPitch')
  })
}

// The closest note of a scale, given as a bit for each of the twelve. The one it was on has a little advantage, or it
// would flicker between two.
export function closest(pitch: number, notes: number, last: number) {
  const distance = (note: number) => Math.abs(note - pitch) - (note === last ? 0.15 : 0)
  return Array.from({ length: 14 }, (_, i) => Math.floor(pitch) - 6 + i)
    .filter((note) => (notes >> (((note % 12) + 12) % 12)) & 1)
    .reduce((best, note) => (distance(note) < distance(best) ? note : best), Infinity)
}

declare global {
  var inputLevel: (min?: number, max?: number, curve?: Word) => Pattern
  var pitchOf: (name: Word, scale?: string | Pattern) => Pattern
  var inputPitch: (scale?: string | Pattern) => Pattern
}
