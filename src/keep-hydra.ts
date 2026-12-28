// Stopping keeps hydra on screen, and stopping again clears it. Only for my own prebake: Strudel clears it on purpose.

interface Hydra extends Strudel.Hydra {
  keeps?: boolean // whether the next stop leaves it on
}

export function keepHydra() {
  const start = globalThis.initHydra
  if (!start) return
  globalThis.initHydra = async (options?: object) => {
    const hydra: Hydra = await start(options)
    const isNew = hydra.keeps === undefined
    hydra.keeps = true // each evaluation with hydra in it
    if (!isNew) return hydra
    const canvas = document.getElementById('hydra-canvas')!
    const hush = hydra.hush.bind(hydra)
    // When it stops, Strudel calls this, clears the source s0, removes the canvas and sets `speed` back to its own
    // control, all at once. So what comes after this does nothing, until that is over.
    hydra.hush = () => {
      if (!hydra.keeps) return hush()
      hydra.keeps = false
      const { s0, speed } = globalThis
      const nothing = () => {}
      const { clear } = s0
      s0.clear = canvas.remove = nothing
      queueMicrotask(() => {
        s0.clear = clear
        Reflect.deleteProperty(canvas, 'remove')
        globalThis.speed = speed
      })
    }
    return hydra
  }
}
