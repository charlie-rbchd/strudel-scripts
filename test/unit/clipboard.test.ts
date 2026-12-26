import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installClipboard } from '../../src/clipboard'
import { installFeature } from '../../src/feature'

// Vim's unnamed register, the one yanks go to
class FakeRegister {
  text = ''
  linewise = false
  setText(text = '', linewise = false) {
    this.text = text
    this.linewise = linewise
  }
  toString() {
    return this.text
  }
}

// as Vim's own: a named register is also copied to the unnamed one
class FakeController {
  unnamedRegister = new FakeRegister()
  registers: Record<string, FakeRegister> = { '"': this.unnamedRegister, '+': new FakeRegister() }
  isValidRegister = (name?: string | null) => !!name && /^[a-z0-9"+]$/i.test(name)
  pushText(name: string | null | undefined, _operator: string, text: string, linewise?: boolean) {
    if (name === '_') return
    if (name && this.isValidRegister(name)) (this.registers[name] ??= new FakeRegister()).setText(text, linewise)
    this.unnamedRegister.setText(text, linewise)
  }
}

let controller: FakeController
let register: FakeRegister
let changed: EventTarget // tells when the clipboard does
let clipboard: string
const writeText = vi.fn(async (text: string) => void (clipboard = text))

const install = () => installFeature('vimSystemClipboard', installClipboard)
const uninstall = () => (globalThis as any).__vimSystemClipboardCleanup()
// come back to the window, after copying something elsewhere
async function focus(copied = clipboard) {
  clipboard = copied
  window.dispatchEvent(new Event('focus'))
  await new Promise((resolve) => setTimeout(resolve))
}

beforeEach(() => {
  controller = new FakeController()
  register = controller.unnamedRegister
  changed = new EventTarget()
  clipboard = ''
  writeText.mockClear()
  window.Vim = { getRegisterController: () => controller }
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: Object.assign(changed, { writeText, readText: async () => clipboard }),
  })
  install()
})
afterEach(() => {
  uninstall()
  delete window.Vim
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(navigator, 'permissions')
})

it('copies a yank to the clipboard', () => {
  register.setText('abc')
  expect(register.text).toBe('abc')
  expect(clipboard).toBe('abc')
})

it('ends yanked lines with one newline', () => {
  register.setText('abc', true)
  expect(clipboard).toBe('abc\n')
  register.setText('def\n', true)
  expect(clipboard).toBe('def\n')
})

it('leaves the clipboard alone when the yank is empty', () => {
  clipboard = 'abc'
  register.setText('')
  expect(clipboard).toBe('abc')
})

it('keeps named registers out of the clipboard, and pastes the clipboard after them', () => {
  controller.pushText(null, 'yank', 'abc')
  controller.pushText('a', 'yank', 'def')
  controller.pushText('_', 'delete', 'ghi')
  expect(controller.registers.a.text).toBe('def')
  expect(register.text).toBe('abc')
  expect(clipboard).toBe('abc')
})

it.each([null, '"', '+', '0', '*'])('uses the clipboard for register %s', (name) => {
  controller.pushText(name, 'yank', 'abc\n', true) // 0 is what :y uses, and * isn't one that Vim knows here
  expect(register).toMatchObject({ text: 'abc\n', linewise: true })
  expect(clipboard).toBe('abc\n')
})

it('has what was copied elsewhere in register + too', async () => {
  await focus('a line\n')
  expect(controller.registers['+']).toMatchObject({ text: 'a line\n', linewise: true })
})

it('notices what is copied without leaving the window', async () => {
  clipboard = 'copied here'
  changed.dispatchEvent(new Event('clipboardchange'))
  await new Promise((resolve) => setTimeout(resolve))
  expect(register.text).toBe('copied here')
})

it.each([
  ['granted', 'copied before'],
  ['prompt', ''],
])('reads the clipboard when it starts, if the permission is %s', async (state, text) => {
  Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state }) } })
  clipboard = 'copied before'
  install()
  await new Promise((resolve) => setTimeout(resolve))
  expect(register.text).toBe(text)
})

it('keeps a yank that the browser refused to copy, until something else is copied', async () => {
  await focus('old')
  writeText.mockRejectedValueOnce(new Error('refused'))
  register.setText('abc')
  await focus()
  expect(register.text).toBe('abc')
  await focus('new')
  expect(register.text).toBe('new')
})

it('keeps a yank made while the clipboard is read', async () => {
  clipboard = 'copied'
  window.dispatchEvent(new Event('focus'))
  writeText.mockRejectedValueOnce(new Error('refused'))
  register.setText('abc')
  await new Promise((resolve) => setTimeout(resolve))
  expect(register.text).toBe('abc')
})

it('takes the line endings of Windows', async () => {
  await focus('one\r\ntwo\r\n')
  expect(register).toMatchObject({ text: 'one\ntwo\n', linewise: true })
})

it('puts what you copied elsewhere in the register', async () => {
  register.setText('old')
  await focus('some words')
  expect(register).toMatchObject({ text: 'some words', linewise: false })
  await focus('a line\n')
  expect(register).toMatchObject({ text: 'a line\n', linewise: true })
  expect(writeText).toHaveBeenCalledOnce() // only the yank: what came from the clipboard isn't written back
})

it('leaves the register alone when the clipboard still has the last yank', async () => {
  register.setText('abc', true)
  await focus()
  expect(register).toMatchObject({ text: 'abc', linewise: true })
})

it('leaves the register alone when the clipboard is empty', async () => {
  register.setText('abc')
  await focus('')
  expect(register.text).toBe('abc')
})

it('writes each yank once after the prebake is evaluated again', () => {
  install()
  register.setText('abc')
  expect(writeText).toHaveBeenCalledOnce()
})

it('stops when it is removed', async () => {
  uninstall()
  register.setText('abc')
  expect(writeText).not.toHaveBeenCalled()
  await focus('def')
  changed.dispatchEvent(new Event('clipboardchange'))
  await new Promise((resolve) => setTimeout(resolve))
  expect(register.text).toBe('abc')
  expect(controller.registers['+']).not.toBe(register)
})

it('only warns when Strudel has no Vim', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  delete window.Vim
  install()
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('window.Vim not found'))
  warn.mockRestore()
})
