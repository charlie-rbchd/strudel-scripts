// Fixes for clear bugs of Strudel, until it has them itself. Nothing here may change how a pattern sounds that
// already plays as it should. Each fix is also in the roadmap, under what to propose to Strudel.

// These worklets have an `end` of 0 until Strudel sets it, right after making them. If the browser is busy in
// between, they stop before they begin, and the note is silent. So they wait from the start instead.
const TIMED = [
  'pulse-oscillator',
  'byte-beat-processor',
  'goabd-freq-env-processor',
  'lfo-processor',
  'envelope-processor',
]
const LATER = 1e9 // seconds

export function installStrudelFixes() {
  const Original = globalThis.AudioWorkletNode
  const Fixed = new Proxy(Original, {
    construct(target, [context, name, options]: ConstructorParameters<typeof AudioWorkletNode>, newTarget) {
      const parameterData = { begin: LATER, end: LATER, ...options?.parameterData }
      const args = [context, name, TIMED.includes(name) ? { ...options, parameterData } : options]
      return Reflect.construct(target, args, newTarget) as AudioWorkletNode
    },
  })
  globalThis.AudioWorkletNode = Fixed
  return () => {
    // unless something else has replaced it since
    if (globalThis.AudioWorkletNode === Fixed) globalThis.AudioWorkletNode = Original
  }
}
