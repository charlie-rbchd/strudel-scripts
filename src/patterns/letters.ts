import type { FeatureContext } from '../feature'
import { extend } from '../shared/extensions'
import type { Player } from './player'

// The letters of the keyboard as a piano, for played(): A to ; are the white keys, and those above them the black ones

const KEYS = 'KeyA KeyW KeyS KeyE KeyD KeyF KeyT KeyG KeyY KeyH KeyU KeyJ KeyK KeyO KeyL KeyP Semicolon'.split(' ')
const [LOWEST, HIGHEST] = [0, 8] // octaves

export function installLetters(rt: FeatureContext, player: Player) {
  let isOn = false
  let octave = 4
  const turn = (on: boolean) => {
    isOn = on
    if (!on) player.releaseAll()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!isOn || e.altKey || e.ctrlKey || e.metaKey || e.key.length !== 1) return
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    e.preventDefault() // nothing is typed, also not by the letters that play nothing
    e.stopPropagation()
    if (e.repeat) return
    const step = KEYS.indexOf(e.code)
    if (step >= 0) player.press(e.code, (octave + 1) * 12 + step)
    if (e.code === 'KeyZ') octave = Math.max(LOWEST, octave - 1)
    if (e.code === 'KeyX') octave = Math.min(HIGHEST, octave + 1)
  }
  rt.listen('keydown', onKeyDown, true)
  rt.listen('keyup', (e) => player.release(e.code), true)
  rt.listen('blur', () => player.releaseAll())
  rt.onCleanup(
    extend('letters', {
      status: () => (isOn ? [{ text: `keys c${octave}`, stop: () => turn(false) }] : []),
      keys: { KeyJ: { label: 'J', doc: 'jam: play played() with the letters', run: () => turn(!isOn) } },
    }),
  )
}
