import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import { extend, extensions, type LiveControl } from '../shared/extensions'
import * as strudel from '../shared/strudel'
import { createBypass, createEntry, type Bypass, type Entry, type Stage } from './bypass'
import { createCables, createPatchBay, type Cables } from './cables'
import { createLookAhead } from './look-ahead'
import { createModulators, takeModulations, type Modulators } from './modulate'
import { DJF, orderOf, rearrange, TAP, USUAL, type Order } from './order'
import {
  canModulate,
  curved,
  NEUTRAL,
  paramValue,
  RUNNING,
  STEREO,
  turnsOn,
  withoutEndless,
  type RunningEffect,
} from './running'

// The running effects of a track. They are on its orbit rather than on its notes. The latest note sets them, and turns
// off those that it doesn't have.

const IDLE = 30 // seconds without a note that has it, after which an effect is taken out again
const SAME = 0.001 // seconds: notes this close start together
const CABLE = { on: 'fxbus', controls: { fxbusgain: { param: 'gain', def: 1 } } }
const MODULATED = [...RUNNING, CABLE]

// one effect on an orbit
interface Slot {
  context: BaseAudioContext
  bypass: Bypass // for the sound without it, until the worklet runs
  node: AudioWorkletNode
  awake: ConstantSourceNode // the worklet would end when no note plays
  modulators: Modulators
  latest: number // when the latest note that has it starts
  since: number | null // the time at which it was turned off, or when it was last still to come
}
// what is between the notes of an orbit and its output
interface Insert {
  slots: (Slot | undefined)[] // by their place in RUNNING
  order: Order // how they are connected
  wanted: Order // and how they will be, in a moment
  ordered: number // when the latest note that has an order of its own starts
  finish?: () => void // of the change to another order, right away
  end: Entry // in front of the output of the orbit
  tap: Stage // for the cables
  cables: Cables
  modulators: Modulators // of fxbusgain
  buses: string[] // that they go to, by fxbus
  bused: number // when the latest note that has an fxbus starts
  djf?: Stage // from when Strudel makes it
  own?: Strudel.Orbit['getDjf']
  until: number // when its latest note ends, or later while a track can still play on it
  isResting: boolean
  isMuted?: boolean
}

export function installTrackEffects(rt: FeatureContext, isReady: (context: BaseAudioContext) => boolean) {
  // survives evaluating the prebake again, since it goes on sounding
  const inserts = (globalThis.__trackEffects ??= new Map<Strudel.Orbit, Insert>())
  const param = (slot: Slot | undefined, name: string) => slot?.node.parameters.get(name)
  const nodesOf = () => strudel.audioController()?.nodes ?? {}

  // the nodes around a place in the row of effects
  const row = ({ slots, djf, tap }: Insert, order: Order): Stage[] =>
    order.flatMap((i) => (i === DJF ? djf : i === TAP ? tap : slots[i]?.bypass) ?? [])
  const before = (orbit: Strudel.Orbit, insert: Insert, i: number) =>
    row(insert, insert.order.slice(0, insert.order.indexOf(i))).at(-1)?.output ?? orbit.summingNode
  const after = (insert: Insert, i: number) =>
    row(insert, insert.order.slice(insert.order.indexOf(i) + 1))[0]?.input ?? insert.end.input
  const arrange = (orbit: Strudel.Orbit, insert: Insert, context: BaseAudioContext, order: Order) => {
    insert.wanted = order
    if (insert.finish) return // it goes on to this one
    const [now, then] = [row(insert, insert.order), row(insert, order)]
    if (now.every((stage, i) => stage === then[i])) {
      insert.order = order
      return
    }
    insert.finish = rearrange(context, [orbit.summingNode, now, then, insert.end], () => {
      insert.order = order
      insert.finish = undefined
      arrange(orbit, insert, context, insert.wanted)
    })
  }

  const addDjf = (orbit: Strudel.Orbit, insert: Insert, djf: AudioNode) => {
    orbit.summingNode.disconnect(djf)
    const stage = { ...createEntry(djf.context, djf), output: djf }
    const [from, to] = [before(orbit, insert, DJF), after(insert, DJF)]
    from.disconnect(to)
    from.connect(stage.input)
    djf.connect(to)
    insert.djf = stage
  }
  const addInsert = (orbit: Strudel.Orbit) => {
    const end = createEntry(orbit.output.context, orbit.output)
    const output = new GainNode(orbit.output.context, STEREO)
    const tap = { ...createEntry(output.context, output), output }
    const insert: Insert = {
      slots: [],
      order: USUAL,
      wanted: USUAL,
      ordered: -Infinity,
      end,
      tap,
      cables: createCables(output),
      modulators: createModulators(output.context),
      buses: [],
      bused: -Infinity,
      until: 0,
      isResting: false,
    }
    const first = orbit.djfNode ?? orbit.summingNode
    first.disconnect(orbit.output)
    orbit.summingNode.connect(tap.input)
    output.connect(end.input)
    if (orbit.djfNode) addDjf(orbit, insert, orbit.djfNode)
    if (orbit.getDjf) {
      insert.own = orbit.getDjf
      orbit.getDjf = function (...args) {
        const isNew = !orbit.djfNode
        while (isNew && insert.finish) insert.finish()
        const djf = insert.own!.apply(orbit, args)
        if (isNew) {
          // superdough puts it right in front of the output, and takes away all that was there
          djf.disconnect(orbit.output)
          orbit.summingNode.connect(row(insert, insert.order)[0].input)
          addDjf(orbit, insert, djf)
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
    const node = RUNNING[i].make(context, v, start)
    const bypass = createBypass(context, node)
    const awake = new ConstantSourceNode(context, { offset: 0 })
    awake.connect(node)
    awake.start()
    bypass.turn(true, context.currentTime + 0.02)
    while (insert.finish) insert.finish()
    const [from, to] = [before(orbit, insert, i), after(insert, i)]
    from.disconnect(to)
    from.connect(bypass.input)
    bypass.output.connect(to)
    const modulators = createModulators(context)
    const slot: Slot = { context, bypass, node, awake, modulators, latest: start, since: null }
    if (insert.isMuted) param(slot, 'open')?.setValueAtTime(0, 0)
    return (insert.slots[i] = slot)
  }
  const removeSlot = (orbit: Strudel.Orbit, insert: Insert, i: number) => {
    const { bypass, awake, node, modulators } = insert.slots[i]!
    modulators.remove()
    RUNNING[i].end?.(node)
    while (insert.finish) insert.finish()
    const [from, to] = [before(orbit, insert, i), after(insert, i)]
    delete insert.slots[i]
    try {
      from.connect(to)
      from.disconnect(bypass.input)
    } catch (_) {} // Strudel let go of the orbit already
    awake.stop()
    awake.disconnect()
    bypass.remove()
  }
  const remove = (orbit: Strudel.Orbit, insert: Insert) => {
    insert.slots.forEach((slot, i) => slot && removeSlot(orbit, insert, i))
    while (insert.finish) insert.finish()
    insert.modulators.remove()
    insert.cables.remove()
    const { djf, end, tap } = insert
    try {
      orbit.summingNode.disconnect(row(insert, insert.order)[0].input)
      djf?.output.disconnect()
      if (djf) orbit.summingNode.connect(djf.output)
      ;(djf?.output ?? orbit.summingNode).connect(orbit.output)
    } catch (_) {} // the same
    ;[...Object.values(tap), end.input, end.second, djf?.input, djf?.second].forEach((node) => node?.disconnect())
    if (insert.own) orbit.getDjf = insert.own
    inserts.delete(orbit)
  }

  // the cables to the buses. Which ones go back can change with any note.
  let bay = createPatchBay()
  const plug = (number: number | string, { cables, buses }: Insert, start: number) =>
    cables.set(buses, (bus) => bay.isBack(number, bus), start)
  const plugAll = (start: number) => {
    for (const [number, orbit] of Object.entries(nodesOf())) {
      const insert = inserts.get(orbit)
      if (insert) plug(number, insert, start)
    }
  }

  const isOn = ({ on }: RunningEffect, v: Controls) => [on].flat().some((name) => v[name] !== undefined)
  // An effect moves to its values, so that a change doesn't click, and the start of a first note would be without it. So
  // it gets them ahead, where nothing was heard yet. What sounds or moves by itself waits for that note.
  const begun = new WeakSet(inserts.keys())
  const WAITING = { lfo: undefined, env: undefined, bmod: undefined, tapestop: undefined }
  const begin = (v: Controls, context: BaseAudioContext) => {
    const orbit = nodesOf()[v.orbit ?? 1]
    if (!orbit || begun.has(orbit)) return
    begun.add(orbit)
    see({ ...withoutEndless(v), ...WAITING, duration: 0 }, context, context.currentTime)
  }
  const see = (v: Controls, context: BaseAudioContext, start: number) => {
    if (context instanceof OfflineAudioContext) return // Strudel's export, which has no orbits that last
    begin(v, context)
    const isNew = bay.see(v)
    const { on, rest } = takeModulations(v, canModulate(MODULATED, v))
    Object.assign(v, rest) // before Strudel looks for them on the note
    const end = start + (Number(v.duration) || 0)
    const orbit = nodesOf()[v.orbit ?? 1]
    if (!orbit) return
    let insert = inserts.get(orbit)
    const hasAny = RUNNING.some((effect) => isOn(effect, v))
    if (isNew) plugAll(start)
    if (!insert && !hasAny && v.fxbus === undefined) return
    if (!isReady(context)) return
    insert ??= addInsert(orbit)
    insert.until = Math.max(insert.until, end)
    insert.isResting = false
    RUNNING.forEach((effect, i) => {
      let slot = insert.slots[i]
      const has = isOn(effect, v)
      if (!has && (!slot || slot.since !== null || start <= slot.latest + SAME)) return
      slot ??= addSlot(orbit, insert, i, context, v, start)
      const set = (name: string, value: number) => param(slot, name)?.setValueAtTime(value, start)
      if (!has && slot.since === null) effect.off?.(slot.node, start)
      slot.since = has ? null : start
      if (has) {
        slot.latest = start
        Object.entries(effect.also?.(v) ?? {}).forEach(([name, value]) => set(name, value))
        effect.follow?.(slot.node, v, start)
      }
      for (const [name, control] of Object.entries(effect.controls)) {
        // without it, what makes it sound goes to its default. The rest stays as it is, for what rings out.
        if (!has && control.def !== 0 && name !== effect.on) continue
        const to = param(slot, control.param)
        if (!to) continue
        const value = paramValue(control, to, has ? v[name] : undefined)
        set(control.param, value)
        const modulated = control.by === undefined ? to : param(slot, control.by)!
        slot.modulators.set(modulated, value, (has && on.get(name)) || [], start, end)
      }
    })
    // notes without effects leave it, for what rings out
    if (hasAny && (v.fxorder !== undefined || start > insert.ordered + SAME)) {
      if (v.fxorder !== undefined) insert.ordered = start
      arrange(orbit, insert, context, orderOf(v.fxorder))
    }
    if (v.fxbus === undefined && start <= insert.bused + SAME) return
    if (v.fxbus !== undefined) insert.bused = start
    if (v.fxbus !== undefined) {
      const amount = curved(Number(v.fxbusgain ?? 1)) || 0
      insert.cables.amount.setValueAtTime(amount, start)
      insert.modulators.set(insert.cables.amount, amount, on.get('fxbusgain') ?? [], start, end)
    }
    insert.buses = v.fxbus === undefined ? [] : [v.fxbus].flat().map(String)
    plug(v.orbit ?? 1, insert, start)
  }
  rt.onCleanup(strudel.watchNotes(see))

  const endless = (slot: Slot | undefined, i: number) => {
    const { endless = [], controls } = RUNNING[i]
    return endless.map((name) => ({ param: param(slot, controls[name].param), rest: controls[name].def }))
  }
  // Ends what would go on forever
  const rest = (insert: Insert) => {
    insert.isResting = true
    insert.slots.forEach((slot, i) => {
      const now = slot!.context.currentTime
      endless(slot, i).forEach(({ param, rest }) => {
        param?.cancelScheduledValues(now).setValueAtTime(rest, now)
        if (param) slot!.modulators.set(param, rest, [], now)
      })
      if (!strudel.scheduler()) param(slot, 'playing')?.cancelScheduledValues(now).setValueAtTime(0, now)
    })
  }
  const isEndless = ({ slots }: Insert) =>
    slots.some((slot, i) => endless(slot, i).some(({ param, rest }) => param && param.value !== rest))
  // What is still to come in the code that plays: the orbits that have notes, and the effects they turn on
  const look = createLookAhead()
  let playing: Pattern | undefined
  let coming = new Map<string, Set<string>>()
  let isSearching = false
  let nextBay = bay
  const lookAhead = (scheduler: Strudel.Scheduler) => {
    const pattern = strudel.playing()
    if (!pattern) return
    if (pattern !== playing) {
      playing = pattern
      coming = new Map()
      nextBay = createPatchBay()
      isSearching = true
    }
    let isNew = false
    const isDone = look(pattern, scheduler.now(), (v) => {
      nextBay.see(v)
      isNew = bay.see(v) || isNew
      const orbit = String(v.orbit ?? 1)
      const names = coming.get(orbit) ?? new Set()
      coming.set(orbit, names)
      for (const name in NEUTRAL) if (v[name] !== undefined) names.add(name)
      const context = strudel.audioController()?.audioContext
      if (!names.size || nodesOf()[orbit] || !context || !isReady(context)) return
      strudel.makeOrbit(v) // or it would only be there with the note, which for jam() is as soon as you play it
      begin(v, context)
    })
    if (isNew) plugAll(0)
    if (!isDone || !isSearching) return
    isSearching = false
    bay = nextBay // without what the code before had
    // a track that is no longer in the code has no note that turns it off
    for (const [number, orbit] of Object.entries(nodesOf())) {
      const insert = inserts.get(orbit)
      if (insert && isEndless(insert) && !coming.has(number)) rest(insert)
    }
  }
  // Puts in what is still to come, and what a fill could bring in, at values that do nothing
  const prepare = () => {
    const inFills = extensions().find((x) => x.inFills)?.inFills // of the mixer
    for (const [number, orbit] of Object.entries(nodesOf())) {
      const names = new Set([...(coming.get(number) ?? []), ...(inFills?.(+number) ?? [])])
      if (!RUNNING.some((effect) => turnsOn(effect, names))) continue
      const { context } = orbit.summingNode
      if (context instanceof OfflineAudioContext || !isReady(context)) return // an export would skip a part of the sound
      const insert = inserts.get(orbit) ?? addInsert(orbit)
      const now = context.currentTime
      RUNNING.forEach((effect, i) => {
        if (!turnsOn(effect, names)) return
        const slot = insert.slots[i]
        if (!slot) addSlot(orbit, insert, i, context, {}, now).since = now
        else if (slot.since !== null) slot.since = Math.max(slot.since, now)
      })
    }
  }

  // Once a track is gone from the code, no note turns its effects off. The mixer knows when that is.
  const isInUse = (number: string) => {
    const tracksOn = extensions().find((x) => x.tracksOn)?.tracksOn
    return !tracksOn || coming.has(number) || tracksOn(+number).length > 0
  }
  rt.every(100, () => {
    const scheduler = strudel.scheduler()
    try {
      if (scheduler) lookAhead(scheduler)
    } catch (err) {
      console.debug('effects:', err) // an error in the pattern, which Strudel tells about
    }
    prepare()
    if (!inserts.size) return
    const numbers = new Map(Object.entries(nodesOf()).map(([number, orbit]) => [orbit, number]))
    inserts.forEach((insert, orbit) => {
      const number = numbers.get(orbit)
      const now = orbit.output.context.currentTime
      if (number !== undefined && isInUse(number)) insert.until = Math.max(insert.until, now)
      if (number === undefined || now > insert.until + IDLE) return remove(orbit, insert)
      insert.slots.forEach((slot, i) => {
        if (slot && slot.since !== null && now > slot.since + IDLE) removeSlot(orbit, insert, i)
      })
      insert.cables.tidy()
      ;[insert, ...insert.slots].forEach((x) => x?.modulators.tidy())
      if (!insert.slots.some((slot) => slot) && insert.cables.isEmpty()) remove(orbit, insert)
      else if (!scheduler && !insert.isResting) rest(insert)
    })
  })

  const live: Record<string, LiveControl> = Object.fromEntries(
    RUNNING.flatMap(({ controls }, i) =>
      Object.entries(controls).map(([name, control]): [string, LiveControl] => [
        name,
        {
          scale: control.to ?? ((value) => value),
          params: (orbit) => [param(inserts.get(orbit)?.slots[i], control.param)],
          resets: () => true,
          jumps: control.jumps,
          springs: control.springs,
        },
      ]),
    ),
  )
  live.fxbusgain = {
    scale: curved,
    params: (orbit) => [inserts.get(orbit)?.cables.amount],
    ready: (v) => v.fxbus !== undefined,
    resets: (v) => v.fxbus !== undefined,
  }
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
    if (rt.reinstalling) return
    inserts.forEach((insert, orbit) => remove(orbit, insert))
    Reflect.deleteProperty(globalThis, '__trackEffects')
  })
  // the node of an effect on an orbit, while it is there
  return (orbit: number, on: string) =>
    inserts.get(nodesOf()[orbit])?.slots[RUNNING.findIndex((effect) => [effect.on].flat().includes(on))]?.node
}

declare global {
  var __trackEffects: Map<Strudel.Orbit, Insert> | undefined
}
