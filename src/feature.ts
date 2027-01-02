type Cleanup = () => void

export interface FeatureContext {
  reinstalling: boolean // true while a re-evaluation is replacing this run, so features can keep what should survive it
  onCleanup(fn: Cleanup): void
  listen<K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, capture?: boolean): void
  every(ms: number, fn: () => void): void
}

// Run a prebake feature once per evaluation: re-running it first undoes the previous run.
// setup(ctx) gets { onCleanup, listen, every, reinstalling } and may also return its own cleanup function.
// One that fails to start is undone, and doesn't keep the others from starting.
export function installFeature(name: string, setup: (ctx: FeatureContext) => Cleanup | void) {
  const key = '__' + name + 'Cleanup'
  const cleanups: Cleanup[] = []
  const ctx: FeatureContext = {
    reinstalling: false,
    onCleanup: (fn) => cleanups.push(fn),
    listen: (type, fn, capture) => {
      window.addEventListener(type, fn, capture)
      cleanups.push(() => window.removeEventListener(type, fn, capture))
    },
    every: (ms, fn) => {
      const timer = setInterval(fn, ms)
      cleanups.push(() => clearInterval(timer))
    },
  }
  const registry = globalThis as unknown as Record<string, ((reinstall?: boolean) => void) | undefined>
  registry[key]?.(true) // undo the previous run, telling it this is a re-install
  const cleanUp = (reinstall?: boolean) => {
    ctx.reinstalling = !!reinstall
    // one failing cleanup must not stop the others
    cleanups
      .splice(0)
      .reverse()
      .forEach((fn) => {
        try {
          fn()
        } catch (err) {
          console.warn(name + ' cleanup:', err)
        }
      })
  }
  registry[key] = cleanUp
  try {
    const own = setup(ctx)
    if (typeof own === 'function') cleanups.push(own)
  } catch (err) {
    console.error(name + ' could not start:', err)
    cleanUp()
  }
}
