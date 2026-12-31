import type { FeatureContext } from '../feature'
import { isControls } from '../shared/controls'
import { wav } from '../shared/files'
import * as strudel from '../shared/strudel'
import { interleave, reels, type Reel } from './reels'

// The reels as sounds that Strudel's sampler plays, as they were last saved. The first is all of it, and those after it are its
// splices, so "pads:2" is the second one.

const FADE = 0.003 // seconds at the end, so that it doesn't click
const ATTACK = 0.0005 // and at the start, which may be a drum

const fileOf = ({ samples, rate }: Reel, from: number, to: number) => {
  const both = interleave(samples.map((data) => data.subarray(from, to)))
  const size = to - from
  const fade = (seconds: number, at: (i: number) => number) => {
    const length = Math.min(size, seconds * rate)
    for (let i = 0; i < length; i++) for (const c of [0, 1]) both[2 * at(i) + c] *= i / length
  }
  fade(ATTACK, (i) => i)
  fade(FADE, (i) => size - 1 - i)
  return wav([both], { channels: 2, rate })
}

const filesOf = (reel: Reel) => {
  const size = reel.samples[0].length
  const edges = [0, ...(reel.markers ?? []).map((x) => Math.round(x * size)), size]
  const splices = edges.slice(1).map((to, i) => fileOf(reel, edges[i], to))
  return [fileOf(reel, 0, size), ...(splices.length > 1 ? splices : [])]
}

export function installReelSounds(rt: FeatureContext) {
  const files = new Map<string, Promise<string[]>>() // their addresses, by reel, for those that were played
  const make = async (name: string) => {
    const reel = await reels.load(name)
    return reel ? filesOf(reel).map((file) => URL.createObjectURL(file)) : []
  }
  const triggerFor =
    (name: string): Strudel.SoundTrigger =>
    async (time, value, onended = () => {}) => {
      if (!files.has(name)) files.set(name, make(name))
      return globalThis.onTriggerSample?.(time, isControls(value) ? value : {}, onended, await files.get(name)!)
    }

  // Strudel makes a name lower case. A sound of its own, or one that you loaded, keeps its name.
  const keyOf = (name: string) => name.toLowerCase().replace(/\s+/g, '_')
  const isOurs = (name: string) => globalThis.soundMap?.get()[keyOf(name)]?.data?.type === 'reel'
  const add = (name: string) => {
    if (isOurs(name) || !globalThis.soundMap?.get()[keyOf(name)])
      strudel.registerSound(name, triggerFor(name), { type: 'reel' })
  }
  const remove = (name: string) => {
    files.delete(name)
    if (isOurs(name)) globalThis.soundMap!.setKey(keyOf(name), undefined)
  }
  const added = new Set<string>()
  // it was saved or cleared
  const changed = async (name: string) => {
    if (!(await reels.names()).includes(name)) return remove(name)
    if (!added.has(name)) add(name)
    added.add(name)
    const before = files.get(name)
    if (!before) return
    // what plays goes on with the one before until this one is there
    const urls = await make(name)
    await Promise.all(urls.map((_, n) => globalThis.getSampleBufferSource?.({ s: name, n }, urls).catch(() => {})))
    if (files.get(name) !== before) return
    files.set(name, Promise.resolve(urls))
    const old = await before
    setTimeout(() => old.forEach((url) => URL.revokeObjectURL(url)), 10_000)
  }
  reels.names().then(
    (names) => names.forEach((name) => (add(name), added.add(name))),
    () => {}, // no storage: then there are none
  )
  rt.onCleanup(() => {
    if (!rt.reinstalling) added.forEach(remove)
  })
  return (name: string) => void changed(name).catch((err) => console.warn(`looper: the sound of "${name}":`, err))
}
