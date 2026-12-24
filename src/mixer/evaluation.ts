import type { FeatureContext } from '../feature'

// Evaluation: the repl's Pattern.p, and the lifecycle of one evaluation
// Features subscribe instead of being called: onStart runs before the user's code does,
// onSettled runs shortly after it has finished (what it declared is known by then).
export function createEvaluation({ rt }: { rt: FeatureContext }) {
  const SETTLE_MS = 100 // how long after an evaluation starts its code is assumed to have run
  const startFns: (() => void)[] = []
  const settleFns: (() => void)[] = []
  let timer
  const run = (fns) =>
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
    timer = setTimeout(() => run(settleFns), SETTLE_MS)
  }
  rt.onCleanup(() => clearTimeout(timer))

  return {
    onStart: (fn) => startFns.push(fn),
    onSettled: (fn) => settleFns.push(fn),
    // the repl assigns Pattern.prototype.p at the start of each evaluation: wrap whatever it assigns
    hookP(wrap) {
      let raw = Object.getOwnPropertyDescriptor(Pattern.prototype, 'p')?.value
      let wrapped = raw && wrap(raw)
      Object.defineProperty(Pattern.prototype, 'p', {
        configurable: true,
        get: () => wrapped || undefined,
        set: (fn) => {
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
