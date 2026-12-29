import { AUDIBLE, expect, listen, SILENT, test } from './strudel'

const SOUNDS = {
  oscillator: 's("sawtooth")',
  supersaw: 's("supersaw")',
  dco: 's("dco")',
  string: 's("string").damping(1)',
}

for (const [name, sound] of Object.entries(SOUNDS))
  test(`a short note of ${name} rings through the low-pass gate, and closes`, async ({ strudel }) => {
    // a 1/32 note every 4 cycles, so 8 seconds
    await strudel.evaluate(`a: note("c3").${sound}.struct("x ~!31").slow(4).lpg(.8)`)
    const orbit = await strudel.orbitOf('a')
    await listen(() => strudel.peak(orbit, 50)).toBeGreaterThan(AUDIBLE)
    await strudel.page.waitForTimeout(400)
    const [soon, later] = [
      await strudel.peak(orbit, 60),
      (await strudel.page.waitForTimeout(700), await strudel.peak(orbit, 60)),
    ]
    expect(soon).toBeGreaterThan(later * 2)
    expect(later).toBeGreaterThan(SILENT)
    await listen(() => strudel.peak(orbit, 60)).toBeLessThan(SILENT)
  })

test('a knob sets how long the next notes ring, and release goes before it', async ({ strudel }) => {
  const releases = () =>
    strudel.page.evaluate(() => {
      const { scheduler } = (globalThis as any).strudelMirror.repl
      return scheduler.pattern.queryArc(0, 1).map((hap: any) => +hap.value.release.toFixed(2)) as number[]
    })
  await strudel.evaluate(
    `a: note("c3*4").s("sine").lpg(knob('a.ring', 0, 0, 1))\nb: note("e3*4").s("sine").release(.3).lpg(1)`,
  )
  expect((await releases()).sort()).toEqual([0.1, 0.1, 0.1, 0.1, 0.3, 0.3, 0.3, 0.3])
  await strudel.mixer((m) => m.set('a.ring', 1))
  expect((await releases()).sort()).toEqual([0.3, 0.3, 0.3, 0.3, 4.53, 4.53, 4.53, 4.53])
  await strudel.expectAudible('a')
  await strudel.expectAudible('b')
})
