import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import { extend, type LiveControl } from '../shared/extensions'
import * as strudel from '../shared/strudel'
import { paramValue, RUNNING_LIST, type RunningEffect } from './running'

// The running effects of a track. They are on its orbit rather than on its notes. The latest note sets them, and turns
// off those that it doesn't have.

const FADE = 0.01 // seconds, between the sound with and without an effect
const IDLE = 30 // seconds without a note that has it, after which an effect is taken out again
const SAME = 0.001 // seconds: notes this close start together
const SEARCH = 8 // cycles in which a track that is still in the code has to play something

// one effect on an orbit
interface Slot {
  context: BaseAudioContext
  input: GainNode
  output: GainNode
  node: AudioWorkletNode
  around: GainNode // for the sound without it, until the worklet runs and once it goes
  through: GainNode
  awake: ConstantSourceNode // the worklet would end when no note plays
  latest: number // when the latest note that has it starts
  since: number | null // the time at which it was turned off
}
// what is between the notes of an orbit and its output
interface Insert {
  slots: (Slot | undefined)[] // in the order of RUNNING_LIST
  own?: Strudel.Orbit['getDjf']
  isResting: boolean
  isMuted?: boolean
}

export function installTrackEffects(rt: FeatureContext, isReady: (context: BaseAudioContext) => boolean) {
  // survives evaluating the prebake again, since it goes on sounding
  const inserts = (globalThis.__trackEffects ??= new Map<Strudel.Orbit, Insert>())
  const param = (slot: Slot | undefined, name: string) => slot?.node.parameters.get(name)
  const nodesOf = () => strudel.audioController()?.nodes ?? {}

  // the nodes around a place in the row of effects
  const before = (orbit: Strudel.Orbit, { slots }: Insert, i: number) =>
    slots
      .slice(0, i)
      .filter((slot) => slot)
      .at(-1)?.output ??
    orbit.djfNode ??
    orbit.summingNode
  const after = (orbit: Strudel.Orbit, { slots }: Insert, i: number) =>
    slots.slice(i + 1).find((slot) => slot)?.input ?? orbit.output

  const addInsert = (orbit: Strudel.Orbit) => {
    const insert: Insert = { slots: [], isResting: false }
    // superdough puts it right in front of the output, and takes away all that was there
    if (orbit.getDjf) {
      insert.own = orbit.getDjf
      orbit.getDjf = function (...args) {
        const isNew = !orbit.djfNode
        const djf = insert.own!.apply(orbit, args)
        const first = after(orbit, insert, -1)
        if (isNew && first !== orbit.output) {
          djf.disconnect(orbit.output)
          djf.connect(first)
        }
        return djf
      }
    }
    inserts.set(orbit, insert)
    return insert
  }
  const addSlot = (
    orbit: Strudel.Orbit,
    insert: Insert,
    i: number,
    context: BaseAudioContext,
    v: Controls,
    start: number,
  ) => {
    const stereo = { channelCount: 2, channelCountMode: 'explicit' } as const
    const [input, output, around] = [0, 1, 2].map(() => new GainNode(context, stereo))
    const through = new GainNode(context, { ...stereo, gain: 0 })
    const node = RUNNING_LIST[i].make(context, v, start)
    const awake = new ConstantSourceNode(context, { offset: 0 })
    awake.connect(node)
    awake.start()
    input.connect(node).connect(through).connect(output)
    input.connect(around).connect(output)
    const at = context.currentTime + 0.02
    for (const [gain, value] of [[through.gain, 1] as const, [around.gain, 0] as const]) {
      gain.setValueAtTime(1 - value, at)
      gain.linearRampToValueAtTime(value, at + FADE)
    }
    const [from, to] = [before(orbit, insert, i), after(orbit, insert, i)]
    from.disconnect(to)
    from.connect(input)
    output.connect(to)
    const slot: Slot = { context, input, output, node, around, through, awake, latest: start, since: null }
    if (insert.isMuted) param(slot, 'open')?.setValueAtTime(0, 0)
    return (insert.slots[i] = slot)
  }
  const removeSlot = (orbit: Strudel.Orbit, insert: Insert, i: number) => {
    const { input, output, node, around, through, awake } = insert.slots[i]!
    const [from, to] = [before(orbit, insert, i), after(orbit, insert, i)]
    delete insert.slots[i]
    try {
      from.connect(to)
      from.disconnect(input)
    } catch (_) {} // Strudel let go of the orbit already
    awake.stop()
    ;[awake, input, node, around, through, output].forEach((node) => node.disconnect())
  }
  const remove = (orbit: Strudel.Orbit, insert: Insert) => {
    insert.slots.forEach((slot, i) => slot && removeSlot(orbit, insert, i))
    if (insert.own) orbit.getDjf = insert.own
    inserts.delete(orbit)
  }

  const isOn = ({ on }: RunningEffect, v: Controls) => [on].flat().some((name) => v[name] !== undefined)
  const see = (v: Controls, context: BaseAudioContext, start: number) => {
    if (context instanceof OfflineAudioContext) return // Strudel's export, which has no orbits that last
    const orbit = nodesOf()[v.orbit ?? 1]
    if (!orbit) return
    let insert = inserts.get(orbit)
    if (!insert && !RUNNING_LIST.some((effect) => isOn(effect, v))) return
    if (!isReady(context)) return
    insert ??= addInsert(orbit)
    insert.isResting = false
    RUNNING_LIST.forEach((effect, i) => {
      let slot = insert.slots[i]
      const has = isOn(effect, v)
      if (!has && (!slot || slot.since !== null || start <= slot.latest + SAME)) return
      slot ??= addSlot(orbit, insert, i, context, v, start)
      const set = (name: string, value: number) => param(slot, name)?.setValueAtTime(value, start)
      slot.since = has ? null : start
      if (has) {
        slot.latest = start
        Object.entries(effect.also?.() ?? {}).forEach(([name, value]) => set(name, value))
      }
      for (const [name, control] of Object.entries(effect.controls)) {
        // without it, what makes it sound goes to its default. The rest stays as it is, for what rings out.
        if (!has && control.def !== 0 && name !== effect.on) continue
        const to = param(slot, control.param)
        if (to) set(control.param, paramValue(control, to, has ? v[name] : undefined))
      }
    })
  }
  rt.onCleanup(strudel.watchNotes(see))

  const endless = (slot: Slot | undefined, i: number) => {
    const { endless = [], controls } = RUNNING_LIST[i]
    return endless.map((name) => ({ param: param(slot, controls[name].param), rest: controls[name].def }))
  }
  // Ends what would go on forever
  const rest = (insert: Insert) => {
    insert.isResting = true
    insert.slots.forEach((slot, i) => {
      const now = slot!.context.currentTime
      endless(slot, i).forEach(({ param, rest }) => param?.cancelScheduledValues(now).setValueAtTime(rest, now))
      if (!strudel.scheduler()) param(slot, 'playing')?.cancelScheduledValues(now).setValueAtTime(0, now)
    })
  }
  const isEndless = ({ slots }: Insert) =>
    slots.some((slot, i) => endless(slot, i).some(({ param, rest }) => param && param.value !== rest))
  // A track that is no longer in the code has no note that turns it off. So once other code plays, this looks for one,
  // a cycle at a time as that can take a while.
  let playing: Pattern | undefined
  let search: { from: number; orbits: Map<string, Insert>; cycles: number } | null = null
  const findDeleted = (scheduler: Strudel.Scheduler) => {
    const pattern = strudel.playing()
    if (pattern !== playing) {
      playing = pattern
      const orbits = new Map<string, Insert>()
      for (const [number, orbit] of Object.entries(nodesOf())) {
        const insert = inserts.get(orbit)
        if (insert && isEndless(insert)) orbits.set(number, insert)
      }
      search = orbits.size ? { from: scheduler.now(), orbits, cycles: 0 } : null
    }
    if (!search) return
    const { from, orbits, cycles } = search
    const haps = pattern?.queryArc(from + cycles, from + cycles + 1) ?? []
    haps.forEach(({ value }) => orbits.delete(String((value as Controls | undefined)?.orbit ?? 1)))
    if (++search.cycles >= SEARCH) orbits.forEach(rest)
    if (search.cycles >= SEARCH || !orbits.size) search = null
  }

  const timer = setInterval(() => {
    if (!inserts.size) return
    const orbits = new Set(Object.values(nodesOf()))
    const scheduler = strudel.scheduler()
    inserts.forEach((insert, orbit) => {
      if (!orbits.has(orbit)) return remove(orbit, insert)
      insert.slots.forEach((slot, i) => {
        if (slot && slot.since !== null && slot.context.currentTime > slot.since + IDLE) removeSlot(orbit, insert, i)
      })
      if (!insert.slots.some((slot) => slot)) remove(orbit, insert)
      else if (!scheduler && !insert.isResting) rest(insert)
    })
    try {
      if (scheduler) findDeleted(scheduler)
    } catch (err) {
      search = null // an error in the pattern, which Strudel tells about
      console.debug('effects:', err)
    }
  }, 100)

  const live = Object.fromEntries(
    RUNNING_LIST.flatMap(({ controls }, i) =>
      Object.entries(controls).map(([name, control]): [string, LiveControl] => [
        name,
        {
          scale: control.to ?? ((value) => value),
          params: (orbit) => [param(inserts.get(orbit)?.slots[i], control.param)],
          resets: () => true,
          jumps: control.jumps,
        },
      ]),
    ),
  )
  rt.onCleanup(
    extend('trackEffects', {
      live,
      muted(orbit, isMuted, at) {
        const insert = inserts.get(nodesOf()[orbit])
        if (!insert || insert.isMuted === isMuted) return
        insert.isMuted = isMuted
        insert.slots.forEach((slot) =>
          param(slot, 'open')?.setValueAtTime(isMuted ? 0 : 1, Math.max(at ?? 0, slot!.context.currentTime)),
        )
      },
    }),
  )
  rt.onCleanup(() => {
    clearInterval(timer)
    if (rt.reinstalling) return
    inserts.forEach((insert, orbit) => remove(orbit, insert))
    Reflect.deleteProperty(globalThis, '__trackEffects')
  })
}

declare global {
  var __trackEffects: Map<Strudel.Orbit, Insert> | undefined
}
