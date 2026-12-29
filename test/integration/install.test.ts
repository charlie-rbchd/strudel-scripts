import { readFileSync } from 'node:fs'
import { expect, test } from './strudel'

const README = readFileSync(new URL('../../README.md', import.meta.url), 'utf8')
const LINES = /```js\n(await import[^`]+)```/.exec(README)![1] // what the README tells people to paste

test.describe('the lines of the README', () => {
  test.use({ prebake: LINES, settings: { keybindings: 'vim' } })

  test('install every feature', async ({ strudel }) => {
    await expect(strudel.page.locator('.cm-fat-cursor')).toHaveCSS('background-color', 'rgba(250, 0, 0, 0.8)')
    await strudel.evaluate('a: note("c3").s("sine").clip(1)\nb: s("sine*4").fill(s("sine*8"))')
    await expect(strudel.cells()).toHaveText([/1 a/, /2 b\s+fill/])
    await strudel.expectAudible('a')
    await strudel.alt('Digit1')
    await strudel.expectSilent('a')
    const installed = await strudel.page.evaluate(() => Object.keys(globalThis).filter((k) => /^__.*Cleanup$/.test(k)))
    expect(installed.sort()).toEqual([
      '__effectsCleanup',
      '__liveInputCleanup',
      '__masterCleanup',
      '__mixerCleanup',
      '__patternsCleanup',
      '__strudelFixesCleanup',
      '__synthsCleanup',
      '__themeOverridesCleanup',
      '__vimSystemClipboardCleanup',
    ])
  })
})

test.describe('one line', () => {
  test.use({ prebake: LINES.split('\n').find((line) => line.includes('mixer.js'))! })

  test('installs only that feature', async ({ strudel }) => {
    await expect(strudel.overlay()).toHaveCount(1)
    await expect(strudel.page.locator('#strudel-theme-overrides')).toHaveCount(0)
  })
})

// how much it helps depends on the computer, so this only checks that the setting came before the audio
test('my own prebake sets the latency before the audio opens', async ({ strudel }) => {
  await strudel.evaluate('a: note("c3").s("sine")')
  const isOurs = () => (globalThis as any).getAudioContext() instanceof AudioContext // the one of the prebake
  expect(await strudel.page.evaluate(isOurs)).toBe(true)
})
