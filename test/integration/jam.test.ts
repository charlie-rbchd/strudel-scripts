import { expect, listen, type Strudel, test } from './strudel'

const BEAT = 'beat: s("square*4").decay(.02).sustain(0).gain(.4)'
const LEAD = 'lead: jam().s("sawtooth").release(.1)'
const start = async (strudel: Strudel, code: string) => {
  await strudel.evaluate(code)
  await strudel.expectAudible('beat')
  await strudel.page.locator('.cm-content').click()
  await strudel.alt('KeyJ')
  await expect(strudel.dock()).toContainText('keys c4')
}
const press = async ({ page }: Strudel, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key, { delay: 40 })
}
// the notes of a track, as the scheduler asks for them
const notes = ({ page }: Strudel, from: number, to: number) =>
  page.evaluate(
    ([from, to]) =>
      (globalThis as any).strudelMirror.repl.scheduler.pattern
        .queryArc(from, to)
        .filter((hap: any) => hap.hasOnset() && hap.value.s === 'sawtooth')
        .map((hap: any) => [hap.value.note, hap.whole.begin.valueOf(), hap.whole.end.valueOf()])
        .sort((a: any, b: any) => a[1] - b[1]),
    [from, to],
  )

test('holds the notes that you play on the letters, and nothing is typed', async ({ strudel }) => {
  const { page } = strudel
  const code = LEAD + '.add(note("0,7"))\n' + BEAT
  await start(strudel, code)
  await page.keyboard.down('a')
  await strudel.expectAudible('lead')
  await page.waitForTimeout(1500)
  await strudel.expectAudible('lead')
  await page.keyboard.up('a')
  await strudel.expectSilent('lead')
  await press(strudel, 'x', 'q', 'Enter', 'Backspace')
  await expect(strudel.dock()).toContainText('keys c5')
  for (let i = 0; i < 3; i++) await page.keyboard.down('z') // again while it is down: the key repeats
  await page.keyboard.up('z')
  await expect(strudel.dock()).toContainText('keys c2')
  expect(await strudel.code()).toBe(code)
  await strudel.alt('KeyJ')
  await press(strudel, 'a')
  expect(await strudel.code()).not.toBe(code)
  expect(strudel.problems).toEqual([])
})

test('follows a scale, has a velocity, and closes its filter when you let go', async ({ strudel }) => {
  const { page } = strudel
  await start(
    strudel,
    `lead: jam().scale("C:minor").s("sawtooth").lpf(200).lpenv(5).lps(1).lprelease(.5).release(1)\n${BEAT}`,
  )
  await page.evaluate(() => {
    const g = globalThis as any
    const real = g.getScheduleFunc
    g.started = []
    g.getScheduleFunc = () => (hap: any, time: number, cps: number) => {
      g.started.push([hap.value.note, hap.value.velocity ?? 1])
      return real()(hap, time, cps)
    }
  })
  await press(strudel, 'd', 'c', 'c', 'a')
  await expect(strudel.dock()).toContainText('velocity .8')
  const started = await page.evaluate(() => (globalThis as any).started)
  expect(started[0][1]).toBe(1)
  expect(started[1]).toEqual(['C4', 0.8])
  expect(started[0][0]).toMatch(/^(Eb|F)4$/) // e isn't in it
  // how bright it is: the highs as a part of all
  const orbit = await strudel.orbitOf('lead')
  const highs = () =>
    page.evaluate((orbit) => {
      const g = globalThis as any
      const { nodes, audioContext } = g.getSuperdoughAudioController()
      if (!g.seen) {
        g.seen = audioContext.createAnalyser()
        g.seen.smoothingTimeConstant = 0
        nodes[orbit].output.connect(g.seen)
      }
      const bins = new Float32Array(g.seen.frequencyBinCount)
      g.seen.getFloatFrequencyData(bins)
      const sum = (from: number, to: number) =>
        bins.slice(from, to).reduce((all: number, dB: number) => all + 10 ** (dB / 10), 0)
      const hz = audioContext.sampleRate / g.seen.fftSize
      return 10 * Math.log10(sum(Math.round(2000 / hz), Math.round(6000 / hz)) / sum(1, Math.round(6000 / hz)))
    }, orbit)
  await page.keyboard.down('a')
  await highs()
  await page.waitForTimeout(800)
  const open = await highs()
  await page.keyboard.up('a')
  await page.waitForTimeout(450)
  expect(await highs()).toBeLessThan(open - 15)
})

test('lets go of a note also when its sound was loaded again, or when cmd is pressed', async ({ strudel }) => {
  const { page } = strudel
  const original = await page.evaluateHandle(() => (globalThis as any).getSound('sawtooth').onTrigger)
  await start(strudel, LEAD + '\n' + BEAT)
  await press(strudel, 'a')
  await page.evaluate((onTrigger) => (globalThis as any).registerSound('sawtooth', onTrigger, {}), original)
  await page.keyboard.down('a')
  await strudel.expectAudible('lead')
  await page.keyboard.up('a')
  await strudel.expectSilent('lead')
  await page.keyboard.down('a')
  await strudel.expectAudible('lead')
  await page.keyboard.press('Meta') // macOS doesn't tell that a goes up after this
  await strudel.expectSilent('lead')
})

test('starts one note for each key, without the copies that come later', async ({ strudel }) => {
  await start(strudel, LEAD.replace('jam()', 'jam().ply(2)') + '\n' + BEAT)
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    const real = g.getScheduleFunc
    g.started = 0
    g.getScheduleFunc = () => {
      g.started++
      return real()
    }
  })
  await press(strudel, 'a', 'd')
  expect(await strudel.page.evaluate(() => (globalThis as any).started)).toBe(2)
})

// such as [ in Canadian French, as in the test of the mixer for alt+N
test('has keys that start an accent on other keyboards, which stays out of the editor', async ({ strudel }) => {
  const { page } = strudel
  const code = LEAD + '\n' + BEAT
  await start(strudel, code)
  await press(strudel, 'Shift+R')
  await expect(strudel.dock()).toContainText('1/16')
  const keyboard = await page.context().newCDPSession(page)
  const accent = { code: 'BracketLeft', key: 'Dead', windowsVirtualKeyCode: 229 }
  await keyboard.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...accent })
  await keyboard.send('Input.imeSetComposition', { text: '^', selectionStart: 1, selectionEnd: 1 })
  await keyboard.send('Input.dispatchKeyEvent', { type: 'keyUp', ...accent })
  await expect(strudel.dock()).toContainText('1/8')
  await expect(page.locator('.cm-content')).toBeFocused()
  await press(strudel, 'a')
  expect(await strudel.code()).toBe(code)
})

test('needs code that was evaluated, and ends when another pattern is loaded', async ({ strudel }) => {
  const { page } = strudel
  const keys = 'keys c4'
  const load = (code: string) => page.evaluate((code) => (globalThis as any).strudelMirror.setCode(code), code)
  await strudel.evaluate(BEAT)
  await load(LEAD + '\n' + BEAT)
  await page.locator('.cm-content').click()
  await strudel.alt('KeyJ')
  await expect(strudel.dock()).toContainText('evaluate the code first')
  await expect(strudel.dock()).not.toContainText(keys)
  await page.keyboard.press('Control+Enter')
  await strudel.expectAudible('beat')
  await strudel.alt('KeyJ')
  await expect(strudel.dock()).toContainText(keys)
  await page.keyboard.press('Control+Enter') // the same pattern
  await press(strudel, 'Shift+R', 'd')
  await expect(strudel.dock()).toContainText('STEP 2')
  const other = LEAD.replace('sawtooth', 'triangle') + '\n' + BEAT
  await load(other)
  await expect(strudel.dock()).toContainText('recording dropped')
  await expect(strudel.dock()).not.toContainText(keys)
  expect(await strudel.code()).toBe(other)
  await page.keyboard.press('a')
  expect(await strudel.code()).not.toBe(other) // the letters type again
  expect(await page.evaluate(() => Object.hasOwn((globalThis as any).strudelMirror, 'setCode'))).toBe(false)
})

test('plays while the music is stopped, and not again when it starts', async ({ strudel }) => {
  const { page } = strudel
  await start(strudel, LEAD + '\n' + BEAT)
  await press(strudel, 'a')
  const orbit = await strudel.orbitOf('lead')
  await page.evaluate(() => {
    const { scheduler } = (globalThis as any).strudelMirror.repl
    const { pattern } = scheduler
    const real = pattern.queryArc
    pattern.queryArc = function (...args: unknown[]) {
      const until = performance.now() + 30 // as for a lot of code on a busy computer
      while (performance.now() < until);
      return real.apply(this, args)
    }
    scheduler.stop()
  })
  await page.waitForTimeout(500)
  await page.keyboard.down('d')
  await listen(() => strudel.peak(orbit, 200)).toBeGreaterThan(0.01)
  await page.keyboard.up('d')
  await listen(() => strudel.peak(orbit, 200)).toBeLessThan(0.001)
  await strudel.evaluate(LEAD + '\n' + BEAT)
  await strudel.expectAudible('beat')
  expect(await strudel.peak(orbit, 1500)).toBeLessThan(0.001)
})

test('records by step, writes it into the code, and plays on', async ({ strudel }) => {
  const { page } = strudel
  await start(strudel, `// jam() as it was\n${LEAD}\n${BEAT}`)
  await press(strudel, 'c', 'Shift+R', 'g', 'h', 'j')
  await expect(strudel.dock()).toContainText('STEP 4')
  for (let i = 0; i < 3; i++) await page.keyboard.down('Backspace') // held
  await page.keyboard.up('Backspace')
  await expect(strudel.dock()).toContainText('STEP 1')
  await press(strudel, 'a', 'Space')
  await page.keyboard.down('d')
  await press(strudel, 'g', 'Space')
  await page.keyboard.up('d')
  await expect(strudel.dock()).toContainText('STEP 5')
  await press(strudel, '3')
  await expect(strudel.dock()).toContainText('1/16T')
  await press(strudel, '1')
  await expect(strudel.dock()).toContainText('all in 1 cycle')
  await press(strudel, 'Enter')
  const written = 'note("c4 ~ [e4,g4]@2").velocity(.9)'
  expect(await strudel.code()).toBe(`// jam() as it was\n${LEAD.replace('jam()', written)}\n${BEAT}`)
  await expect(strudel.dock()).toContainText('written into the code')
  await strudel.alt('KeyJ') // there is nothing to play on anymore
  await expect(strudel.dock()).toContainText('no jam() in the code')
  await expect(strudel.dock()).not.toContainText('keys c4')
  await strudel.expectAudible('lead')
  const before = await notes(strudel, 100, 102)
  expect(before).toHaveLength(6)
  await page.keyboard.press('Control+Enter')
  await expect
    .poll(() => page.evaluate(() => (globalThis as any).strudelMirror.repl.state.activeCode))
    .toContain(written)
  expect(await notes(strudel, 100, 102)).toEqual(before) // the same from the code
})

test('records live, around a loop that you hear while you add to it', async ({ strudel }) => {
  await start(strudel, LEAD + '\n' + BEAT)
  await press(strudel, 'r', '-', '-')
  await expect(strudel.dock()).toContainText('1 cycle')
  await strudel.waitForCycle(0.45, 0.5, 1)
  await press(strudel, 'a')
  await strudel.expectSilent('lead')
  await strudel.expectAudible('lead')
  await strudel.waitForCycle(0.95, 1, 1)
  await press(strudel, 'g')
  await press(strudel, 'r')
  const code = await strudel.code()
  expect(code).toMatch(/^lead: note\(".*c4.*"\)\.s/)
  expect(code).toContain('g4')
  const before = await notes(strudel, 100, 101)
  expect(before).toHaveLength(2)
  await strudel.page.keyboard.press('Control+Enter')
  await expect
    .poll(() => strudel.page.evaluate(() => (globalThis as any).strudelMirror.repl.state.activeCode))
    .toBe(code)
  expect(await notes(strudel, 100, 101)).toEqual(before)
  await strudel.page.keyboard.press('ControlOrMeta+z')
  expect(await strudel.code()).toContain('jam()')
})
