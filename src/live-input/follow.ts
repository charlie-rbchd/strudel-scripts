import type { FeatureContext } from '../feature'
import { extend } from '../shared/extensions'
import { following } from '../shared/follow'
import type { Input } from './index'
import type { createTuner } from './tuner'

// What levelOf(), trigBy() and pitchOf() of the patterns follow: how loud and how high you sing
export function installFollow({
  rt,
  L,
  tuner,
}: {
  rt: FeatureContext
  L: Input
  tuner: ReturnType<typeof createTuner>
}) {
  const { heard, notesOf } = tuner
  const pitch = (scale?: string | Pattern) => {
    // mini notation can be in the scale, so it is a pattern too
    const scales = scale === undefined ? undefined : reify(scale)
    const scaleAt = (time: Strudel.Time | number) => scales?.queryArc(time, time)[0]?.value
    let notes = scales && notesOf(scaleAt(0))
    let last = 0 // so that a held note stays where it is once you stop
    const read = () => {
      const sung = heard.pitch
      if (sung) last = notes === undefined ? sung : closest(sung, notes, last)
      return last
    }
    const pat = signal((time) => {
      notes = scales && notesOf(scaleAt(time))
      return heard.pitch ? read() : undefined
    }).filterValues((v) => v !== undefined)
    return following(pat, 'pitch:' + [scaleAt(0)].flat(9).join(':'), read)
  }

  rt.onCleanup(
    extend('heard', {
      level: (name) => (name === 'liveinput' ? heard.level : undefined),
      source: (name) => (name === 'liveinput' ? L.gain : undefined),
      pitch,
    }),
  )
}

// The closest note of a scale, given as a bit for each of the twelve. The one it was on has a little advantage, or it
// would flicker between two.
export function closest(pitch: number, notes: number, last: number) {
  const distance = (note: number) => Math.abs(note - pitch) - (note === last ? 0.15 : 0)
  return Array.from({ length: 14 }, (_, i) => Math.floor(pitch) - 6 + i)
    .filter((note) => (notes >> (((note % 12) + 12) % 12)) & 1)
    .reduce((best, note) => (distance(note) < distance(best) ? note : best), Infinity)
}
