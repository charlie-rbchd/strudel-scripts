import type { FeatureContext } from '../feature'

type Hook = () => void

// Evaluation: the repl's Pattern.p, and the lifecycle of one evaluation
// Features subscribe instead of being called: onStart runs before the user's code does,
// onSettled runs shortly after it has finished (what it declared is known by then).
// onFailed runs instead when the code has an error: the previous pattern then keeps playing.
export function createEvaluation({ rt }: { rt: FeatureContext }) {
  const SETTLE_MS = 100 // how long after an evaluation starts its code is expected to have run
  const startFns: Hook[] = []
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
    const repl = globalThis.strudelMirror?.repl?.state
    if (repl?.pending) {
      timer = setTimeout(settle, SETTLE_MS) // slow code: still running
      return
    }
    run(repl?.evalError ? failFns : settleFns)
  }
  rt.onCleanup(() => clearTimeout(timer))

  return {
    onStart: (fn: Hook) => startFns.push(fn),
    onSettled: (fn: Hook) => settleFns.push(fn),
    onFailed: (fn: Hook) => failFns.push(fn),
    // the repl assigns Pattern.prototype.p at the start of each evaluation: wrap whatever it assigns
    hookP(wrap: (register: Strudel.Register) => Strudel.Register) {
      let raw: Strudel.Register | undefined = Object.getOwnPropertyDescriptor(Pattern.prototype, 'p')?.value
      let wrapped = raw && wrap(raw)
      Object.defineProperty(Pattern.prototype, 'p', {
        configurable: true,
        get: () => wrapped || undefined,
        set: (fn: Strudel.Register) => {
          raw = fn
          wrapped = wrap(fn)
          begin()
        },
      })
      rt.onCleanup(() =>
        Object.defineProperty(Pattern.prototype, 'p', { configurable: true, writable: true, value: raw }),
      )
    },
  }
}

export type Evaluation = ReturnType<typeof createEvaluation>
