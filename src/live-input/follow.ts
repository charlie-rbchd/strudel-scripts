import type { FeatureContext } from '../feature'
import { extend } from '../shared/extensions'
import { following, levelSignal, type Word } from '../shared/follow'
import type { createTuner } from './tuner'

// The input as a control: signals that follow how loud and how high you sing.
// levelOf() and pitchOf() of the patterns follow it as well, and take it from here.
export function installFollow({ rt, tuner }: { rt: FeatureContext; tuner: ReturnType<typeof createTuner> }) {
  const { heard, notesOf } = tuner
  const NAME = 'liveinput'
  globalThis.inputLevel = (min, max, curve) =>
    levelSignal('inputLevel', 'level:' + NAME, () => heard.level, min, max, curve)

  globalThis.inputPitch = (scale) => {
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

  rt.onCleanup(
    extend('heard', { level: (name) => (name === NAME ? heard.level : undefined), pitch: globalThis.inputPitch }),
  )
  rt.onCleanup(() => {
    if (rt.reinstalling) return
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
  var inputPitch: (scale?: string | Pattern) => Pattern
}
