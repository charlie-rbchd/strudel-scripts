import type { FeatureContext } from '../feature'
import { isControls } from '../shared/controls'
import { wav } from '../shared/files'
import * as strudel from '../shared/strudel'
import { interleave, reels, type Reel } from './reels'
import { createWaves } from './reel-waves'

// The reels as sounds that Strudel's sampler plays, as they were last saved. The first is all of it, and those after it
// are its splices, so "pads:2" is the second one. Each is a wavetable as well, with `wt_` before its name, as Strudel's
// own are.

const FADE = 0.003 // seconds at the end, so that it doesn't click
const ATTACK = 0.0005 // and at the start, which may be a drum

const cut = ({ samples, rate }: Reel, from: number, to: number): Reel => {
  const size = to - from
  const [attack, fade] = [ATTACK, FADE].map((seconds) => Math.min(size, seconds * rate))
  const parts = samples.map((data) => {
    const part = data.slice(from, to)
    for (let i = 0; i < attack; i++) part[i] *= i / attack
    for (let i = 0; i < fade; i++) part[size - 1 - i] *= i / fade
    return part
  })
  return { samples: parts, rate }
}

const soundsOf = (reel: Reel) => {
  const size = reel.samples[0].length
  const edges = [0, ...(reel.markers ?? []).map((x) => Math.round(x * size)), size]
  const splices = edges.slice(1).map((to, i) => cut(reel, edges[i], to))
  return [cut(reel, 0, size), ...(splices.length > 1 ? splices : [])]
}
const addressOf = ({ samples, rate }: Reel) => URL.createObjectURL(wav([interleave(samples)], { channels: 2, rate }))

// Strudel keeps every file that it ever loaded, so another one for each time that a loop is saved would fill the memory.
// Puts a sound in the place of one with the same length, if it can.
const refill = (url: string | undefined, { samples, rate }: Reel) => {
  const buffer = url === undefined ? undefined : globalThis.getLoadedBuffer?.(url)
  if (buffer?.numberOfChannels !== 2 || buffer.length !== samples[0].length || buffer.sampleRate !== rate) return false
  samples.forEach((data, c) => buffer.copyToChannel(data as Float32Array<ArrayBuffer>, c))
  return true
}

export function installReelSounds(rt: FeatureContext) {
  const files = new Map<string, Promise<string[]>>() // their addresses, by reel, for those that were played
  const spares = new Map<string, string[]>() // those of the version before, which may still play until the next one
  const make = async (name: string) => {
    const reel = await reels.load(name)
    return reel ? soundsOf(reel).map(addressOf) : []
  }
  const triggerFor =
    (name: string): Strudel.SoundTrigger =>
    async (time, value, onended = () => {}) => {
      if (!files.has(name)) files.set(name, make(name))
      return globalThis.onTriggerSample?.(time, isControls(value) ? value : {}, onended, await files.get(name)!)
    }

  // Strudel makes a name lower case. A sound of its own, or one that you loaded, keeps its name.
  const keyOf = (name: string) => name.toLowerCase().replace(/\s+/g, '_')
  const isOurs = (name: string) => !!globalThis.soundMap?.get()[keyOf(name)]?.data?.isReel
  const put = (name: string, trigger: Strudel.SoundTrigger, data: object) => {
    if (isOurs(name) || !globalThis.soundMap?.get()[keyOf(name)])
      strudel.registerSound(name, trigger, { ...data, isReel: true })
  }
  const waves = createWaves(reels.load)
  const waveName = (name: string) => 'wt_' + name
  const added = new Set<string>()
  const add = (name: string) => {
    if (added.has(name)) return
    added.add(name)
    put(name, triggerFor(name), { type: 'reel' })
    put(waveName(name), waves.triggerFor(name), { type: 'wavetable', tables: [name] })
  }
  const remove = (name: string) => {
    added.delete(name)
    files.delete(name)
    spares.delete(name)
    waves.forget(name)
    for (const sound of [name, waveName(name)]) if (isOurs(sound)) globalThis.soundMap!.setKey(keyOf(sound), undefined)
  }
  // it was saved or cleared
  const changed = async (name: string) => {
    if (!(await reels.names()).includes(name)) return remove(name)
    add(name)
    await waves.refresh(name)
    const reel = files.has(name) && (await reels.load(name))
    if (!reel) return
    // what plays goes on with the one before until this one is there
    const before = await files.get(name)!
    const spare = spares.get(name) ?? []
    const urls = soundsOf(reel).map((sound, n) => (refill(spare[n], sound) ? spare[n] : addressOf(sound)))
    await Promise.all(urls.map((_, n) => globalThis.getSampleBufferSource?.({ s: name, n }, urls).catch(() => {})))
    files.set(name, Promise.resolve(urls))
    spares.set(name, before)
    const old = spare.filter((url) => !urls.includes(url))
    setTimeout(() => old.forEach((url) => URL.revokeObjectURL(url)), 10_000)
  }
  reels.names().then(
    (names) => names.forEach(add),
    () => {}, // no storage: then there are none
  )
  rt.onCleanup(() => {
    if (!rt.reinstalling) added.forEach(remove)
  })
  let last = Promise.resolve() // one after the other, so that the newest stays
  return (name: string) => {
    last = last.then(() => changed(name)).catch((err) => console.warn(`looper: the sound of "${name}":`, err))
  }
}
