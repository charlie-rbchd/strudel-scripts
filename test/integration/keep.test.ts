import { expect, test } from './strudel'

const CODE = `a: note("c3*8").s("sine").gain(knob('a.gain', .5, 0, 1))\nb: note("e3*8").s("sine")`

test('a pattern comes back as you left it after a reload, from its first note', async ({ strudel }) => {
  await strudel.evaluate(CODE)
  await strudel.alt('Digit2')
  await strudel.mixer((m) => m.set('a.gain', 0.9))
  await strudel.page.waitForTimeout(700)
  await strudel.reload()
  await strudel.page.evaluate(() => {
    // what every note gets
    const w = globalThis as any
    w.first = null
    const { scheduler } = w.strudelMirror.repl
    const { setPattern } = scheduler
    scheduler.setPattern = (...args: unknown[]) => {
      w.first ??= structuredClone({ params: w.__mixerState.live.params, muted: [...w.__mixerState.live.muted] })
      return setPattern.apply(scheduler, args)
    }
  })
  await strudel.evaluate(CODE)
  expect(await strudel.page.evaluate(() => (globalThis as any).first)).toEqual({
    params: { 'a.gain': 0.9 },
    muted: ['b'],
  })
  await strudel.expectAudible('a')
  await strudel.expectSilent('b')
  await strudel.alt('KeyR') // back to the code, since there is no scene
  await strudel.expectAudible('b')
})

test('each pattern has its own mutes and knobs', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate('// @title first\n' + CODE)
  await strudel.alt('Digit1')
  await strudel.expectSilent('a')
  await page.getByText('patterns', { exact: true }).click()
  await page.getByText('new', { exact: true }).click()
  await strudel.expectSilent('a') // it still plays the first one
  await strudel.evaluate('// @title second\n' + CODE)
  await strudel.expectAudible('a')
  await strudel.alt('Digit2')
  await strudel.expectSilent('b')
  await page.locator('a', { hasText: 'first' }).click()
  await page.evaluate(() => (globalThis as any).strudelMirror.evaluate())
  await strudel.expectAudible('b')
  await strudel.expectSilent('a')
})
