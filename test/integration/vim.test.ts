import { expect, test } from './strudel'

test.use({ settings: { keybindings: 'vim' }, permissions: ['clipboard-read', 'clipboard-write'] })

test('yanks to the clipboard, and pastes what was copied elsewhere', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('// one\n// two')
  await page.keyboard.type('ggyy')
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('// one\n')
  await page.evaluate(async () => {
    await navigator.clipboard.writeText('// three\n')
    window.dispatchEvent(new Event('focus')) // back from another window
  })
  await page.waitForTimeout(100) // reading the clipboard takes a moment
  await page.keyboard.type('p')
  await expect.poll(strudel.code).toBe('// one\n// three\n// two')
})

test('uses the clipboard as unnamedplus does', async ({ strudel }) => {
  const { page } = strudel
  const read = () => page.evaluate(() => navigator.clipboard.readText())
  // without leaving the window, so nothing gets the focus
  const copy = async (text: string) => {
    await page.evaluate((text) => navigator.clipboard.writeText(text), text)
    await page.waitForTimeout(500) // the browser takes a moment to tell
  }
  const type = async (code: string, keys: string) => {
    await page.keyboard.press('Escape')
    await strudel.evaluate(code)
    await page.keyboard.type('gg' + keys)
  }
  await copy('// two\n')
  await type('// one', '"ayyp') // a named register is not for the clipboard
  await expect.poll(strudel.code).toBe('// one\n// two')
  expect(await read()).toBe('// two\n')
  await type('// one', '"ap')
  await expect.poll(strudel.code).toBe('// one\n// one')
  await type('// one', '"+p')
  await expect.poll(strudel.code).toBe('// one\n// two')
  await type('// one', ':y\n')
  await expect.poll(read).toBe('// one\n')
  await type('// one', 'wcw') // a change goes there too
  await expect.poll(read).toBe('one')
  await page.keyboard.press('Control+r')
  await page.keyboard.type('+')
  await expect.poll(strudel.code).toBe('// one')

  await copy('// before\n')
  await strudel.reload()
  await page.waitForTimeout(100) // reading the clipboard takes a moment
  await type('// one', 'p')
  await expect.poll(strudel.code).toBe('// one\n// before')
})
