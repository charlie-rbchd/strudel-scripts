import type { FeatureContext } from '../feature'
import { isControls, type Controls } from '../shared/controls'
import * as strudel from '../shared/strudel'
import { unknownIn } from './effects'
import { prepareLimiter } from './limiter'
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
  playing?: Pattern // what Strudel plays, to notice when that changes
  route?: Route
}

export function installMaster(rt: FeatureContext) {
  globalThis.registerControl?.('limit') // Strudel has the others
  // survives evaluating the prebake again, so that the effects stay
  const M = (globalThis.__master ??= { effects: null, declared: null })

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
    const effects = change(M.declared ?? signal(() => ({})))
    if (!(effects instanceof Pattern))
      throw new Error('master needs a function that returns its pattern: x => x.lpf(800)')
    M.declared = effects
    return silence
  }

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
    if (!M.route && M.effects) M.route = createRoute(mix, output, ctrl.audioContext.destination.channelCount)
    return M.route
  }
  const limiters = new WeakMap<BaseAudioContext, 'loading' | 'ready' | 'missing'>()
  const limiterOf = ({ mix: { context } }: Route) => {
    if (!limiters.has(context)) {
      limiters.set(context, 'loading')
      prepareLimiter(context).then(
        () => limiters.set(context, 'ready'),
        (err) => {
          limiters.set(context, 'missing')
          warn(`limit can't be used: ${err}`)
        },
      )
    }
    return limiters.get(context)
  }
  const set = (route: Route, v: Controls, at: number) => {
    const unknown = unknownIn(v)
    if (unknown.length) warn(`${unknown.join(', ')} can't be used on the whole mix`)
    if (v.limit !== undefined) {
      const limiter = limiterOf(route)
      if (limiter === 'loading') return // for a moment, or the others would be too loud without it
      if (limiter === 'missing') v = { ...v, limit: undefined }
    }
    try {
      route.set(v, at)
    } catch (err) {
      warn(`the effects aren't there yet: ${err}`) // tries again with the next value
    }
  }

  let until = 0 // the cycle up to which it knows the values
  const follow = () => {
    settle()
    const route = routeNow()
    if (!route) return
    const now = route.mix.context.currentTime
    if (!M.effects) return set(route, {}, now)
    const s = strudel.scheduler()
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
      for (const { value, part } of M.effects.queryArc(begin + i * span, begin + (i + 1) * span, { heard: true }))
        if (isControls(value)) set(route, value, Math.max(now, s ? strudel.heardAt(s, part.begin.valueOf()) : now))
    }
  }
  const timer = setInterval(() => {
    try {
      follow()
    } catch (err) {
      warn(String(err)) // an error in the pattern
    }
  }, TICK)

  rt.onCleanup(() => {
    clearInterval(timer)
    if (rt.reinstalling) return
    M.route?.remove()
    Reflect.deleteProperty(Pattern.prototype, 'limit')
    Reflect.deleteProperty(globalThis, '__master')
  })
}
