import type { FeatureContext } from '../feature'
import { createFocusKeeper, isAccent } from '../shared/accents'
import { extend } from '../shared/extensions'
import { createMessages, DELETE, ENTER, type Hint, inCycles, SHIFT } from '../shared/hint'
import * as strudel from '../shared/strudel'
import type { NoteRecorder } from './note-recorder'
import { showVelocity, toCode } from './notation'
import type { Player } from './player'

// The computer keyboard as a piano, for jam(): A to ; are the white keys, and those above them the black ones.
// The keys in between choose the octave and the velocity, and record.

const KEYS = 'KeyA KeyW KeyS KeyE KeyD KeyF KeyT KeyG KeyY KeyH KeyU KeyJ KeyK KeyO KeyL KeyP Semicolon'.split(' ')
const JAM = /\bjam\(\s*\)/g
// those that step through something go on while you hold them
const REPEATS = 'KeyZ KeyX KeyC KeyV BracketLeft BracketRight Minus Equal Backspace Delete'.split(' ')
const TYPES = ['Enter', 'Backspace', 'Delete', 'Tab'] // besides the keys with a character

export function installComputerKeyboard(rt: FeatureContext, player: Player, recorder: NoteRecorder) {
  const { say, latest } = createMessages()
  let isOn = false
  let octave = 4
  let velocity = 1
  const down = new Set<string>()
  const focus = createFocusKeeper()
  let unwatch = () => {} // for another pattern in the editor
  const press = (key: string, note: number) => {
    down.add(key)
    player.press(key, note, velocity)
    recorder.press(key, note, velocity)
  }
  const release = (key: string) => {
    if (!down.delete(key)) return
    player.release(key)
    recorder.release(key)
  }
  const releaseAll = () => down.forEach(release)

  const turnOn = () => {
    // what was written over plays on until the code is evaluated, but isn't there to play on anymore
    if (!strudel.isInCode(JAM)) return say('no jam() in the code')
    if (!strudel.isEvaluated(JAM)) return say('evaluate the code first', ['ctrl+enter', 'evaluate'])
    isOn = true
    unwatch = strudel.onLoad(() => {
      turnOff()
      if (!recorder.kind()) return
      recorder.cancel() // it was for the code that was there
      say('recording dropped')
    })
  }
  const turnOff = () => {
    releaseAll()
    isOn = false
    unwatch()
  }
  const finish = () => {
    turnOff()
    if (recorder.kind()) write()
  }
  const write = () => {
    releaseAll()
    const phrase = recorder.finish()
    if (!phrase) return say('nothing recorded')
    const code = toCode(phrase)
    if (!strudel.replaceInCode(JAM, code)) {
      console.log('jam():', code)
      return say('no jam() to write to: it is in the console')
    }
    turnOff() // there is nothing to play on anymore
    say('written into the code', ['ctrl+enter', 'play it from there'])
  }
  const record = (kind: 'live' | 'steps') => {
    if (recorder.kind()) return write()
    if (!strudel.isInCode(JAM)) return say('no jam() in the code')
    if (kind === 'live' && !strudel.scheduler()) return say('live recording needs the music to play')
    recorder.start(kind)
  }

  const CONTROLS: Record<string, (e: KeyboardEvent) => void> = {
    KeyZ: () => (octave = Math.max(0, octave - 1)),
    KeyX: () => (octave = Math.min(8, octave + 1)),
    KeyC: () => (velocity = Math.max(0.1, +(velocity - 0.1).toFixed(1))),
    KeyV: () => (velocity = Math.min(1, +(velocity + 0.1).toFixed(1))),
    KeyR: (e) => record(e.shiftKey ? 'steps' : 'live'),
    Enter: () => recorder.kind() && write(),
    Space: recorder.rest,
    Backspace: recorder.undo,
    Delete: recorder.undo,
    Digit1: () => recorder.setTiming('fit'),
    Digit2: () => recorder.setTiming('straight'),
    Digit3: () => recorder.setTiming('triplets'),
    BracketLeft: () => recorder.changeGrid(-1),
    BracketRight: () => recorder.changeGrid(1),
    Minus: () => recorder.changeCycles(-1),
    Equal: () => recorder.changeCycles(1),
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Meta') releaseAll() // macOS doesn't tell when a key goes up while cmd is down
    if (!isOn || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    const drops = e.code === 'Escape' && !!recorder.kind()
    if (e.key.length !== 1 && !TYPES.includes(e.key) && !isAccent(e) && !drops) return
    e.preventDefault() // nothing is typed, also not by the keys that do nothing here
    e.stopPropagation()
    if (isAccent(e)) focus.unfocus(e.code)
    if (e.repeat && !REPEATS.includes(e.code)) return
    if (drops) {
      recorder.cancel()
      return say('recording dropped')
    }
    const step = KEYS.indexOf(e.code)
    if (step >= 0) press(e.code, (octave + 1) * 12 + step)
    else CONTROLS[e.code]?.(e)
  }
  const onKeyUp = (e: KeyboardEvent) => {
    release(e.code)
    if (focus.isFor(e.code)) focus.refocus()
  }
  const onBlur = () => {
    releaseAll()
    focus.refocus()
  }
  rt.listen('keydown', onKeyDown, true)
  rt.listen('keyup', onKeyUp, true)
  rt.listen('blur', onBlur)

  const hint = (): Hint | null => {
    if (!isOn) return null
    const { size, timing, cycles, notes, step, isOpen } = recorder.settings()
    const ends: [string, string][] = [
      [DELETE, 'undo'],
      ['esc', 'drop'],
    ]
    const plays: [string, string][] = [
      ['Z X', `octave ${octave}`],
      ['C V', `velocity ${showVelocity(velocity)}`],
    ]
    const length = size === 1 ? inCycles(1) : `1/${size}`
    const steps = timing === 'fit' ? 'all in 1 cycle' : length + (timing === 'triplets' ? 'T' : '')
    const grid: [string, string] = ['[ ]', steps]
    if (recorder.kind() === 'live')
      return {
        title: `REC ${notes}`,
        keys: [[ENTER, 'write'], ['- =', inCycles(cycles)], grid, ...ends, ...plays.slice(1)],
      }
    if (recorder.kind() === 'steps')
      return {
        title: `STEP ${step}`,
        keys: [[ENTER, 'write'], ['space', isOpen ? 'longer' : 'rest'], grid, ...ends, ...plays.slice(1)],
      }
    return {
      title: 'KEYS',
      keys: [['R', 'record'], [SHIFT + 'R', 'by step'], ...plays],
    }
  }
  const status = () => {
    if (!isOn) return []
    const keys = `keys c${octave} ${showVelocity(velocity)}`
    return [{ text: (recorder.kind() ? 'rec ' : '') + keys, stop: finish }]
  }
  rt.onCleanup(() => unwatch())
  rt.onCleanup(
    extend('computer keyboard', {
      status,
      keys: {
        KeyJ: {
          label: 'J',
          doc: 'jam: play jam() with the letters, until you press it again',
          more: [
            ['R', 'record live'],
            ['Shift+R', 'by step'],
            ['Z X', 'octave'],
            ['C V', 'velocity'],
            ['[ ]', 'step length'],
            ['- =', 'cycles'],
            ['1 2 3', 'all steps in 1 cycle, straight, triplets'],
          ],
          run: () => (isOn ? finish() : turnOn()),
          message: latest,
          hint,
        },
      },
    }),
  )
}
