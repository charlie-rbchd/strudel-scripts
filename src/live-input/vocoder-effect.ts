import type { FeatureContext } from '../feature'
import type { Input } from '.'
import type { Controls } from '../shared/controls'
import * as strudel from '../shared/strudel'
import type { createTuner } from './tuner'

const CONTROLS = ['vocoder', 'vocoderbus']

// The vocoder as an effect of any sound: vocoder(16) makes it say what you say, in 16 bands. With vocoderbus(1), the
// voice is what plays on that bus of Strudel instead.
export function installVocoder({
  rt,
  L,
  tuner,
}: {
  rt: FeatureContext
  L: Input
  tuner: ReturnType<typeof createTuner>
}) {
  const register = globalThis.registerChainEffect
  if (!register || !globalThis.registerControl) return
  globalThis.registerControl(CONTROLS) // both in one string, as in vocoder("16:1")
  globalThis.registerControl('vocoderbus')

  register('vocoder', ({ audioContext, fx }) => {
    const { vocoder, vocoderbus } = fx as Controls
    const bands = Math.round(Math.min(40, Math.max(4, Number(vocoder) || 16)))
    const bus = vocoderbus === undefined ? undefined : strudel.audioController()?.getBus?.(vocoderbus as number)
    const voice = bus ?? (vocoderbus === undefined ? L.gain : undefined)
    // without a voice, there is nothing to say. That goes for the first moment too, until the worklet is there.
    if (!tuner.isReady(audioContext)) tuner.prepare(audioContext).catch((err) => console.warn('live input:', err))
    if (!voice || voice.context !== audioContext || !tuner.isReady(audioContext))
      return new GainNode(audioContext, { gain: 0 })
    return tuner.vocoder(audioContext, voice, bands, bus ? 'bus' + String(vocoderbus) : 'input')
  })
  rt.onCleanup(() => {
    register('vocoder', () => undefined)
    CONTROLS.forEach((name) => Reflect.deleteProperty(Pattern.prototype, name))
  })
}
