import { expect, test } from './strudel'

// the theme overrides rely on class names of the editor, which a newer Strudel may rename
const RED = 'rgba(250, 0, 0, 0.8)'

test('shows a red cursor', async ({ strudel }) => {
  const cursor = strudel.page.locator('.code-container .cm-cursor')
  await expect(cursor).toHaveCSS('border-left-color', RED)
  await expect(cursor).toHaveCSS('border-left-width', '2px')
})

test.describe('in Vim mode', () => {
  test.use({ settings: { keybindings: 'vim' } })

  test('shows a red block cursor', async ({ strudel }) => {
    await expect(strudel.page.locator('.cm-fat-cursor')).toHaveCSS('background-color', RED)
  })
})
