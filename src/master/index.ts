import type { FeatureContext } from '../feature'
import { addToReference } from '../shared/reference'
import { MASTER_DOCS } from './reference'
import { installPerGrain } from '../effects/per-grain'
import { createLookAhead } from '../effects/look-ahead'
import { ENDLESS, NEUTRAL, registerRunning } from '../effects/running'
import { isControls, type Controls } from '../shared/controls'
import { extend, extensions } from '../shared/extensions'
import * as strudel from '../shared/strudel'
import { CLEAN, OWN_CONTROLS, OWN_NAMES, prepareOwn, unknownIn } from './effects'
import { createRoute, type Route } from './route'

// Master: effects on the whole mix, as master(x => x.compressor("-20:4"))
// The effects are a pattern without a rhythm of its own. Rather than playing events, this asks it what the controls
// are, a little ahead of what you hear. So knobs move them at once, and patterns change them over time.

const TICK = 15 // milliseconds
const AHEAD = 0.04 // seconds, more than a tick, so that what a pattern changes is on time
const STEP = 0.005 // seconds between two values of a pattern that moves all the time, such as sine

export interface Master {
  effects: Pattern | null // of the code that plays
  declared: Pattern | null // of the code that is being evaluated
  coming: WeakMap<Pattern, Set<string>> // the controls that are still to come in effects, or that a fill can bring in
  playing?: Pattern // what Strudel plays, to notice when that changes
  route?: Route
}

// The controls at each time they change. Events at the same time add up, such as those of fillAdd().
const valuesOf = (haps: Strudel.Hap[]): [at: number, value: Controls][] => {
  const parts = haps
    .filter(({ value }) => isControls(value))
    .map(({ value, part }) => ({ value: value as Controls, from: part.begin.valueOf(), to: part.end.valueOf() }))
  const times = [...new Set(parts.map(({ from }) => from))].sort((a, b) => a - b)
  return times.map((at) => [
    at,
    Object.assign({}, ...parts.filter(({ from, to }) => from <= at && at < to).map(({ value }) => value)) as Controls,
  ])
}

export function installMaster(rt: FeatureContext) {
  const unregister = globalThis.registerControl && registerRunning(OWN_CONTROLS) // Strudel has the others
  installPerGrain(rt)
  // survives evaluating the prebake again, so that the effects stay
  const M = (globalThis.__master ??= { effects: null, declared: null, coming: new WeakMap() })

  // Strudel plays another pattern once code was evaluated without an error
  const settle = () => {
    const playing = strudel.playing()
    if (playing !== M.playing) {
      M.playing = playing
      M.effects = M.declared
      M.declared = null
      warned.clear()
    } else if (strudel.evaluationState() === 'failed') M.declared = null
  }

  globalThis.master = (change) => {
    settle()
    const make = () => {
      const effects = change(M.declared ?? signal(() => ({})))
      if (effects instanceof Pattern) return effects
      throw new Error('master needs a function that returns its pattern: x => x.lpf(800)')
    }
    const fills = extensions().find((x) => x.fills)?.fills // of the mixer
    const controls = (M.declared && M.coming.get(M.declared)) ?? new Set()
    M.declared = fills ? fills(make, controls) : make()
    M.coming.set(M.declared, controls)
    return silence
  }

  addToReference(rt, MASTER_DOCS)

  const warned = new Set<string>()
  const warn = (text: string) => {
    if (!warned.has(text)) console.warn('master: ' + text)
    warned.add(text)
  }

  // Strudel makes a new output when it resets its audio
  const routeNow = () => {
    const ctrl = strudel.audioController()
    const { channelMerger: mix, destinationGain: output } = ctrl?.output ?? {}
    if (M.route && M.route.mix !== mix) {
      M.route.remove()
      M.route = undefined
    }
    // Strudel's export to a file renders faster than it plays, so these can't follow it
    if (!ctrl || !mix || !output || ctrl.audioContext instanceof OfflineAudioContext) return
    if (!M.route && M.effects) {
      M.route = createRoute(mix, output, ctrl.audioContext.destination.channelCount)
      ownOf(M.route) // now, since a fill has to start on the beat
    }
    return M.route
  }
  const loaded = new WeakMap<BaseAudioContext, 'loading' | 'ready' | 'missing'>()
  const ownOf = ({ mix: { context } }: Route) => {
    if (!loaded.has(context)) {
      loaded.set(context, 'loading')
      prepareOwn(context).then(
        () => loaded.set(context, 'ready'),
        (err) => {
          loaded.set(context, 'missing')
          warn(`${OWN_NAMES.join(', ')} can't be used: ${err}`)
        },
      )
    }
    return loaded.get(context)
  }
  const set = (route: Route, v: Controls, at: number) => {
    const unknown = unknownIn(v)
    if (unknown.length) warn(`${unknown.join(', ')} can't be used on the whole mix`)
    const own = ownOf(route)
    if (OWN_CONTROLS.some((name) => v[name] !== undefined)) {
      if (own === 'loading') return // for a moment, or the others would be too loud without the limiter
      if (own === 'missing') v = { ...v, ...Object.fromEntries(OWN_CONTROLS.map((name) => [name, undefined])) }
    }
    try {
      route.set(own === 'ready' ? { ...v, [CLEAN]: true } : v, at)
    } catch (err) {
      warn(`the effects aren't there yet: ${err}`) // tries again with the next value
    }
  }

  // these would never end
  const atRest = (v: Controls): Controls => ({
    ...v,
    ...Object.fromEntries(Object.entries(ENDLESS).filter(([name]) => v[name] !== undefined)),
  })
  // An effect that is still to come, or that a fill can bring in, is there already, at a value that does nothing
  const look = createLookAhead()
  const withComing = (v: Controls): Controls => {
    const names = Object.keys(NEUTRAL).filter((name) => M.coming.get(M.effects!)?.has(name))
    return { ...Object.fromEntries(names.map((name) => [name, NEUTRAL[name]])), ...v }
  }
  let until = 0 // the cycle up to which it knows the values
  const follow = () => {
    settle()
    const route = routeNow()
    if (!route) return
    const now = route.mix.context.currentTime
    if (!M.effects) return set(route, {}, now)
    const s = strudel.scheduler()
    const coming = M.coming.get(M.effects)
    if (s) look(M.effects, s.now(), (v) => Object.keys(v).forEach((name) => coming?.add(name)))
    // while nothing plays, knobs still move what rings
    let end = s ? strudel.heardNow(s) + AHEAD * s.cps : until
    const step = STEP * strudel.cps()
    if (!(until < end && end - until < 1)) {
      // it started again, stands still, or was held up. The first cycle is heard a moment after it started.
      until = Math.max(0, end - step)
      end = until + step
    }
    const steps = Math.ceil((end - until) / step)
    const span = (end - until) / steps
    const begin = until
    until = end
    for (let i = 0; i < steps; i++) {
      for (const [at, value] of valuesOf(M.effects.queryArc(begin + i * span, begin + (i + 1) * span, { heard: true })))
        set(route, withComing(s ? value : atRest(value)), Math.max(now, s ? strudel.heardAt(s, at) : now))
    }
  }
  rt.onCleanup(extend('master', { mixLoop: () => M.route?.nodeOn('looper') as AudioWorkletNode | undefined }))
  rt.every(TICK, () => {
    try {
      follow()
    } catch (err) {
      warn(String(err)) // an error in the pattern
    }
  })

  rt.onCleanup(() => {
    if (rt.reinstalling) return
    M.route?.remove()
    unregister?.()
    Reflect.deleteProperty(globalThis, '__master')
  })
}
