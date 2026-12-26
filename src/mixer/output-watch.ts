import type { FeatureContext } from '../feature'
import * as strudel from '../shared/strudel'

const CHECK = 1000 // milliseconds between checks
const TIMES = 3 // checks in a row before anything is done
const OFF = 0.1 // how far from its normal speed the audio is broken
const STEADY = 0.05 // how much the speed may vary: when the computer is too busy, it varies more
const CLOSED = 300 // milliseconds without an output
const PAUSE = 60_000 // milliseconds between two repairs

// After the computer sleeps, the browser can go on with only half of the sound it should make, so its audio
// clock runs at half speed. Opening the output again fixes that, and leaves everything that plays as it is.
export function createOutputWatch({ rt }: { rt: FeatureContext }) {
  let last: { ctx: Strudel.AudioContext; audio: number; real: number } | undefined
  let speeds: number[] = []
  let tried = false // until the speed is normal again, so that a repair that doesn't help isn't repeated
  let warned = false // the same, for the warning
  let next = 0 // no repair before this time
  let busy = false

  const reopen = async (ctx: Strudel.AudioContext) => {
    const sink = ctx.sinkId
    await ctx.setSinkId!({ type: 'none' })
    await new Promise((resolve) => setTimeout(resolve, CLOSED))
    // the chosen output can be gone, so then use the default one
    await ctx.setSinkId!(typeof sink === 'string' ? sink : '').catch(() => ctx.setSinkId!(''))
  }

  const repair = async (ctx: Strudel.AudioContext, speed: number) => {
    const problem = `mixer: the audio runs at ${speed.toFixed(2)} times its normal speed`
    if (tried || performance.now() < next || !ctx.setSinkId || typeof ctx.sinkId === 'object') {
      if (!warned) console.warn(problem + '. Reload the page if it sounds broken.')
      warned = true
      return
    }
    tried = busy = true
    next = performance.now() + PAUSE
    console.log(problem + ', so its output is opened again')
    try {
      await reopen(ctx)
    } catch (err) {
      console.warn('mixer: could not open the audio output again:', err)
    }
    busy = false
  }

  const check = () => {
    const ctx = strudel.audioController()?.audioContext
    const before = last
    last = ctx?.state === 'running' && !busy ? { ctx, audio: ctx.currentTime, real: performance.now() } : undefined
    const elapsed = last && before?.ctx === ctx ? last.real - before!.real : 0
    // nothing to compare with, or the page was asleep or held up
    if (!elapsed || elapsed > 2 * CHECK) return void (speeds = [])
    speeds = [...speeds, ((last!.audio - before!.audio) * 1000) / elapsed].slice(-TIMES)
    if (speeds.length < TIMES) return
    const off = speeds.filter((speed) => Math.abs(speed - 1) > OFF).length
    if (!off) tried = warned = false
    if (off < TIMES || Math.max(...speeds) - Math.min(...speeds) > STEADY) return
    repair(ctx!, speeds[TIMES - 1])
    speeds = []
  }
  const timer = setInterval(check, CHECK)
  rt.onCleanup(() => clearInterval(timer))

  return { speed: () => speeds.at(-1) }
}

export type OutputWatch = ReturnType<typeof createOutputWatch>
