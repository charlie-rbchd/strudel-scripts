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

let register: FakeRegister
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
  register = new FakeRegister()
  clipboard = ''
  writeText.mockClear()
  window.Vim = { getRegisterController: () => ({ unnamedRegister: register }) }
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText, readText: async () => clipboard },
  })
  install()
})
afterEach(() => {
  uninstall()
  delete window.Vim
  Reflect.deleteProperty(navigator, 'clipboard')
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
  expect(register.text).toBe('abc')
})

it('only warns when Strudel has no Vim', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  delete window.Vim
  install()
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('window.Vim not found'))
  warn.mockRestore()
})
