import type { FeatureContext } from '../feature'
import * as strudel from '../shared/strudel'

type Hook = () => void

// Evaluation: the lifecycle of one evaluation
// Features subscribe instead of being called: onStart runs before the user's code does,
// onReady runs once its code has, right before it plays. Code with an error never gets there.
// onSettled runs shortly after it has finished (what it declared is known by then).
// onFailed runs instead when the code has an error: the previous pattern then keeps playing.
export function createEvaluation({ rt }: { rt: FeatureContext }) {
  const SETTLE_MS = 100 // how long after an evaluation starts its code is expected to have run
  const startFns: Hook[] = []
  const readyFns: Hook[] = []
  const settleFns: Hook[] = []
  const failFns: Hook[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  const run = (fns: Hook[]) =>
    fns.forEach((fn) => {
      try {
        fn()
      } catch (err) {
        console.warn('mixer evaluation hook:', err)
      } // never break the repl's evaluation
    })
  const begin = () => {
    run(startFns)
    clearTimeout(timer)
    timer = setTimeout(settle, SETTLE_MS)
  }
  const settle = () => {
    const state = strudel.evaluationState()
    if (state === 'running')
      timer = setTimeout(settle, SETTLE_MS) // slow code
    else run(state === 'failed' ? failFns : settleFns)
  }
  rt.onCleanup(() => clearTimeout(timer))

  return {
    onStart: (fn: Hook) => startFns.push(fn),
    onReady: (fn: Hook) => readyFns.push(fn),
    onSettled: (fn: Hook) => settleFns.push(fn),
    onFailed: (fn: Hook) => failFns.push(fn),
    // wrap what `name: pattern` calls
    hookP: (wrap: (register: Strudel.Register) => Strudel.Register) => rt.onCleanup(strudel.hookRegister(wrap, begin)),
    // the last step before the scheduler plays a pattern: nothing can change its events after this
    hookPlaying(wrap: (pat: Pattern) => Pattern) {
      const { hook, unhook } = strudel.hookScheduler((pat) => {
        run(readyFns)
        return wrap(pat)
      })
      startFns.push(hook)
      rt.onCleanup(unhook)
    },
  }
}

export type Evaluation = ReturnType<typeof createEvaluation>
