import type { Controls } from '../shared/controls'
import * as strudel from '../shared/strudel'
import { createWire } from './wire'

// Cables from the end of a track to the buses of Strudel, for fxbus(). A track that plays a bus can go back to where the
// sound came from. For the browser that would be a loop, so one cable of each such round is a wire (see wire.ts). It also
// keeps the feedback from growing without end.

const asList = (value: unknown) => (value === undefined ? [] : [value].flat().map(String))

// What goes where, as far as is known. Returns whether anything is new.
export function createPatchBay() {
  const goes = new Map<string, Set<string>>() // by Strudel, from a bus or a track to what hears it
  const cables = new Map<string, [track: string, bus: string]>()
  let back = new Set<string>()
  const link = (from: string, to: string) => {
    const all = goes.get(from) ?? new Set()
    if (all.has(to)) return false
    goes.set(from, all.add(to))
    return true
  }
  const reaches = (from: string, to: string, by: Map<string, Set<string>>, seen = new Set<string>()): boolean => {
    if (from === to) return true
    if (seen.has(from)) return false
    seen.add(from)
    return [goes, by].some((links) => [...(links.get(from) ?? [])].some((next) => reaches(next, to, by, seen)))
  }
  return {
    see(v: Controls) {
      const track = `track ${String(v.orbit ?? 1)}`
      const modulators = (v.bmod ?? {}) as Record<string, { bus?: unknown }>
      const plays = v.s === 'bus' ? asList(v.n ?? 0) : []
      const hears = [...plays, ...asList(v.vocoderbus), ...Object.values(modulators).flatMap(({ bus }) => asList(bus))]
      let isNew = false
      for (const bus of hears) {
        isNew = link('bus ' + bus, track) || isNew
        for (const to of asList(v.bus)) isNew = link('bus ' + bus, 'bus ' + to) || isNew
      }
      for (const bus of asList(v.fxbus)) {
        const id = track + ' ' + bus
        if (!cables.has(id)) isNew = true
        cables.set(id, [track, 'bus ' + bus])
      }
      if (!isNew) return false
      // in the order they came, so that those that play stay as they are
      back = new Set()
      const straight = new Map<string, Set<string>>()
      for (const [id, [from, to]] of cables) {
        if (reaches(to, from, straight)) back.add(id)
        else straight.set(from, (straight.get(from) ?? new Set()).add(to))
      }
      return true
    },
    isBack: (orbit: number | string, bus: string) => back.has(`track ${orbit} ${bus}`),
  }
}
export type PatchBay = ReturnType<typeof createPatchBay>

const FADE = 0.01 // seconds
const START = 0.03 // for a wire to run

interface Cable {
  bus: string
  isBack: boolean
  isOn: boolean
  until: number // when it is silent, once it is off
  gain: GainNode
  remove(): void
}
// all the cables from one track
export function createCables(from: AudioNode) {
  const { context } = from
  const amount = new GainNode(context, { channelCount: 2, channelCountMode: 'explicit' }) // of fxbusgain
  from.connect(amount)
  let cables: Cable[] = []
  const add = (bus: string, isBack: boolean) => {
    const to = strudel.audioController()?.getBus?.(bus)
    if (!to) return
    const gain = new GainNode(context, { gain: 0 })
    const wire = isBack ? createWire(context, true) : undefined
    amount.connect(gain)
    if (wire) gain.connect(wire.start)
    ;(wire?.out ?? gain).connect(to)
    const remove = () => {
      amount.disconnect(gain)
      gain.disconnect()
      wire?.remove()
    }
    const cable = { bus, isBack, isOn: false, until: 0, gain, remove }
    cables.push(cable)
    return cable
  }
  return {
    amount: amount.gain,
    set(buses: string[], isBack: (bus: string) => boolean, start: number) {
      const isRight = (cable: Cable) => buses.includes(cable.bus) && cable.isBack === isBack(cable.bus)
      const wanted = [...new Set(buses)].map(
        (bus) => cables.find((cable) => cable.bus === bus && isRight(cable)) ?? add(bus, isBack(bus)),
      )
      const changed = cables.filter((cable) => cable.isOn !== wanted.includes(cable))
      const wait = changed.some((cable) => cable.isBack) ? START : 0.005
      const at = Math.max(start - FADE, context.currentTime + wait)
      for (const cable of changed) {
        cable.isOn = !cable.isOn
        cable.until = at + FADE
        cable.gain.gain.setValueAtTime(cable.isOn ? 0 : 1, at)
        cable.gain.gain.linearRampToValueAtTime(cable.isOn ? 1 : 0, at + FADE)
      }
    },
    // takes out those that are off
    tidy() {
      const isOver = (cable: Cable) => !cable.isOn && context.currentTime > cable.until + 1
      cables.filter(isOver).forEach((cable) => cable.remove())
      cables = cables.filter((cable) => !isOver(cable))
    },
    isEmpty: () => !cables.length,
    remove() {
      cables.forEach((cable) => cable.remove())
      cables = []
      from.disconnect(amount)
    },
  }
}
export type Cables = ReturnType<typeof createCables>
