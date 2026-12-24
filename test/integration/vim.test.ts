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
