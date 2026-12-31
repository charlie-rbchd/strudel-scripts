import { ALIASES } from '../../src/effects/running'
import { expect, test } from './strudel'

const CONSOLE = ['liveInput', 'loops', 'mixer'] // these are for the console, and not for patterns

test.use({ settings: { isPanelOpen: 'true' } })

// This relies on how Strudel's page is made, so it tells when an update changes that.
test("everything for patterns is in Strudel's reference panel", async ({ strudel }) => {
  const { page } = strudel
  await page.getByText('reference', { exact: true }).click()
  const tag = page.locator('#reference-container a', { hasText: 'strudel-scripts' })
  await tag.click()
  const shown = await page.locator('#reference-container h3').allInnerTexts()

  const search = page.getByPlaceholder('Search...')
  await search.fill('fxbgain')
  await expect(page.locator('#reference-container section')).toContainText('How much goes to the bus')
  await search.fill('hazetime')
  await expect(page.locator('#reference-container section')).toContainText('cycles : number | Pattern = 0.1875')

  // what is there now, but not once all features are removed
  const ours = await page.evaluate(() => {
    const names = () => [...Object.getOwnPropertyNames(Pattern.prototype), ...Object.getOwnPropertyNames(globalThis)]
    const all = names()
    const g = globalThis as unknown as Record<string, () => void>
    all.filter((name) => /^__.*Cleanup$/.test(name)).forEach((name) => g[name]())
    const left = new Set(names())
    return all.filter((name) => !left.has(name) && !name.startsWith('__'))
  })
  expect(ours).toContain('haze')
  const synonyms = Object.values(ALIASES).flat()
  const listed = (name: string) => synonyms.includes(name) || shown.includes(name)
  expect(ours.filter((name) => !listed(name) && !CONSOLE.includes(name))).toEqual([])
  await search.fill('haze')
  await expect(page.locator('#reference-container section')).toHaveCount(0)
})
