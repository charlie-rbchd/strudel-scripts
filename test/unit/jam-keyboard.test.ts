import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFeature } from '../../src/feature'
import { installComputerKeyboard } from '../../src/jam/computer-keyboard'
import { createNoteRecorder } from '../../src/jam/note-recorder'
import { extensions } from '../../src/shared/extensions'

const g = globalThis as any
const player = { press: vi.fn(), release: vi.fn() }
let code: string
let scheduler: { started: boolean; cps: number; latency: number; now(): number; getTime(): number }
let time: number

beforeEach(() => {
  time = 0
  code = 'lead: jam().s("sawtooth")'
  scheduler = { started: true, cps: 1, latency: 0, now: () => time, getTime: () => time }
  const editor = {
    state: { doc: { toString: () => code } },
    dispatch({ changes }: { changes: { from: number; to: number; insert: string }[] }) {
      for (const { from, to, insert } of [...changes].reverse()) code = code.slice(0, from) + insert + code.slice(to)
    },
  }
  // setCode is on its prototype, as on Strudel's
  g.strudelMirror = Object.assign(Object.create({ setCode: (next: string) => (code = next) }), {
    editor,
    repl: { scheduler, state: { pending: false, activeCode: code } },
  })
  player.press.mockReset()
  player.release.mockReset()
  installFeature('jamKeys', (rt) => installComputerKeyboard(rt, player, createNoteRecorder()))
})
afterEach(() => {
  g.__jamKeysCleanup()
  delete g.strudelMirror
  vi.restoreAllMocks()
})

const extension = () => extensions().find((x) => x.keys?.KeyJ)!
const toggle = () => extension().keys!.KeyJ.run()
const title = () => extension().keys!.KeyJ.hint!()?.title
const does = (key: string) => extension().keys!.KeyJ.hint!()?.keys?.find(([name]) => name === key)?.[1]
const said = () => extension().keys!.KeyJ.message!()?.text
const status = () => extension().status!(() => false).map((x) => (x as { text: string }).text)

const NAMES: Record<string, string> = { Space: ' ', Semicolon: ';' }
const send = (type: 'keydown' | 'keyup', code: string, options: KeyboardEventInit = {}) => {
  const isLong = /^(Enter|Escape|Backspace|Delete|Tab|Arrow|F\d|Meta)/.test(code)
  const key = NAMES[code] ?? (isLong ? code : code.at(-1)!.toLowerCase())
  const e = new KeyboardEvent(type, { code, key, cancelable: true, bubbles: true, ...options })
  ;(document.activeElement ?? window).dispatchEvent(e)
  return e
}
const press = (code: string, options?: KeyboardEventInit) => {
  const e = send('keydown', code, options)
  send('keyup', code, options)
  return e
}

describe('the letters as a piano', () => {
  it('only takes the keys while it is on', () => {
    expect(press('KeyA').defaultPrevented).toBe(false)
    toggle()
    expect(press('KeyA').defaultPrevented).toBe(true)
    toggle()
    expect(press('KeyA').defaultPrevented).toBe(false)
    expect(player.press).toHaveBeenCalledOnce()
    expect([title(), status()]).toEqual([undefined, []])
  })
  it('has the white and the black keys, from c to e an octave higher', () => {
    toggle()
    for (const key of ['KeyA', 'KeyW', 'KeyK', 'Semicolon']) press(key)
    expect(player.press.mock.calls).toEqual([
      ['KeyA', 60, 1],
      ['KeyW', 61, 1],
      ['KeyK', 72, 1],
      ['Semicolon', 76, 1],
    ])
    expect(player.release).toHaveBeenCalledTimes(4)
  })
  it('stays within the octaves and velocities that there are', () => {
    toggle()
    for (let i = 0; i < 12; i++) press('KeyX')
    for (let i = 0; i < 12; i++) press('KeyC')
    expect([does('Z X'), does('C V'), status()]).toEqual(['octave 8', 'velocity .1', ['keys c8 .1']])
    for (let i = 0; i < 12; i++) press('KeyZ')
    for (let i = 0; i < 12; i++) press('KeyV')
    expect(status()).toEqual(['keys c0 1'])
  })
  it('leaves shortcuts, the arrows and other fields alone', () => {
    toggle()
    expect(press('Enter', { ctrlKey: true }).defaultPrevented).toBe(false)
    expect(press('KeyA', { metaKey: true }).defaultPrevented).toBe(false)
    expect(press('ArrowLeft').defaultPrevented).toBe(false)
    expect(press('Escape').defaultPrevented).toBe(false) // there is nothing to drop
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    expect(press('KeyA').defaultPrevented).toBe(false)
    field.remove()
    expect(player.press).not.toHaveBeenCalled()
    expect(press('KeyQ').defaultPrevented).toBe(true) // does nothing, but isn't typed either
  })
  it('keeps its keys from the editor', () => {
    const editor = document.body.appendChild(document.createElement('div'))
    const seen = vi.fn()
    editor.addEventListener('keydown', seen)
    const type = () => editor.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a', bubbles: true }))
    type()
    expect(seen).toHaveBeenCalledOnce()
    toggle()
    type()
    expect(seen).toHaveBeenCalledOnce()
    editor.remove()
  })
  it('plays a key once while it is down, also when it repeats', () => {
    toggle()
    send('keydown', 'KeyA')
    send('keydown', 'KeyA', { repeat: true })
    expect(player.press).toHaveBeenCalledOnce()
  })
  it.each([
    ['the window loses the focus', () => window.dispatchEvent(new Event('blur'))],
    ['cmd goes down', () => send('keydown', 'MetaLeft', { key: 'Meta', metaKey: true })],
    ['it is turned off', () => toggle()],
  ])('lets go of all keys when %s', (_, happen) => {
    toggle()
    send('keydown', 'KeyA')
    send('keydown', 'KeyD')
    happen()
    expect(player.release.mock.calls).toEqual([['KeyA'], ['KeyD']])
  })
  it.each([
    ['it is turned off', toggle],
    ['another pattern is loaded', () => g.strudelMirror.setCode('b: jam()')],
  ])('ends the notes that you hold when %s', (_, end) => {
    toggle()
    send('keydown', 'KeyA')
    end()
    expect(player.release.mock.calls).toEqual([['KeyA']])
  })
  it('needs a jam() in the code, that was evaluated', () => {
    code = '// jam()\nlead: note("c3")'
    toggle()
    expect([said(), title()]).toEqual(['no jam() in the code', undefined])
    code = 'other: jam()'
    g.strudelMirror.repl.state.activeCode = 'other: note("c3")'
    toggle()
    expect([said(), title()]).toEqual(['evaluate the code first', undefined])
  })
})

describe('recording from the letters', () => {
  it('writes what you played in place of every jam() but those in comments', () => {
    code = 'a: jam() // not this jam()\nb: jam( ).s("square")'
    toggle()
    press('KeyR', { shiftKey: true })
    press('KeyA')
    press('Space')
    press('Digit1')
    expect([title(), does('[ ]'), does('space')]).toEqual(['STEP 3', 'all in 1 cycle', 'rest'])
    press('Enter')
    expect(code).toBe('a: note("c4 ~") // not this jam()\nb: note("c4 ~").s("square")')
    expect([said(), title()]).toEqual(['written into the code', undefined])
  })
  it('only records live while the music plays', () => {
    scheduler.started = false
    toggle()
    press('KeyR')
    expect([said(), title()]).toEqual(['live recording needs the music to play', 'KEYS'])
    scheduler.started = true
    press('KeyR')
    for (const key of ['Minus', 'Equal', 'Minus']) press(key) // from 4 cycles
    time = 1
    send('keydown', 'KeyA')
    time = 1.5
    send('keyup', 'KeyA')
    expect([title(), does('- ='), status()]).toEqual(['REC 1', '2 cycles', ['rec keys c4 1']])
    press('KeyR')
    expect(code).toBe('lead: note("<~@2 c4 ~>*2").s("sawtooth")')
  })
  it('writes a note that you still hold as long as it is by then', () => {
    toggle()
    press('KeyR')
    for (const key of ['Minus', 'Minus']) press(key) // from 4 cycles
    send('keydown', 'KeyA')
    time = 0.5
    press('Enter')
    expect(code).toBe('lead: note("c4 ~").s("sawtooth")')
  })
  it('can change the steps, take the last one back, or drop it all', () => {
    toggle()
    press('KeyR', { shiftKey: true })
    press('BracketLeft')
    press('Digit3')
    expect(does('[ ]')).toBe('1/8T')
    press('Digit2')
    press('BracketRight')
    expect(does('[ ]')).toBe('1/16')
    press('KeyA')
    press('Backspace')
    send('keydown', 'KeyS')
    expect(does('space')).toBe('longer')
    send('keyup', 'KeyS')
    expect(press('Escape').defaultPrevented).toBe(true)
    expect([said(), title()]).toEqual(['recording dropped', 'KEYS'])
    expect(code).toContain('jam()')
  })
  it('keeps what you played in the console when there is no jam() left to write to', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    toggle()
    press('KeyR', { shiftKey: true })
    press('KeyA')
    press('Digit1')
    code = 'lead: note("c3")'
    press('Enter')
    expect(log).toHaveBeenCalledWith('jam():', 'note("c4")')
    expect(code).toBe('lead: note("c3")')
  })
  it('is written when you turn it off, with the key or a click', () => {
    toggle()
    press('KeyR', { shiftKey: true })
    toggle()
    expect([said(), title()]).toEqual(['nothing recorded', undefined])
    toggle()
    press('KeyR', { shiftKey: true })
    press('KeyG')
    press('Digit1')
    ;(extension().status!(() => false)[0] as { stop(): void }).stop()
    expect(code).toBe('lead: note("g4").s("sawtooth")')
  })
  it('ends without writing when another pattern is loaded', () => {
    toggle()
    press('KeyR', { shiftKey: true })
    press('KeyA')
    g.strudelMirror.setCode('b: jam()')
    expect([said(), title(), code]).toEqual(['recording dropped', undefined, 'b: jam()'])
    g.strudelMirror.repl.state.activeCode = code
    toggle()
    expect(title()).toBe('KEYS') // not recording anymore
    g.strudelMirror.setCode('c: jam()')
    expect([title(), Object.hasOwn(g.strudelMirror, 'setCode')]).toEqual([undefined, false])
  })
})
