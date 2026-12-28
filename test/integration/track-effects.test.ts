import { expect, listen, type Strudel, test } from './strudel'

// one short sound in a cycle, and silence for the rest of it
const BEAT = 's("sine*4").note("c7").gain("1 0 0 0").release(.01)'
const TIME = { timeout: 15000 }

const quietest = async (strudel: Strudel, track: string) => {
  const orbit = await strudel.orbitOf(track)
  let least = Infinity
  for (let i = 0; i < 6; i++) least = Math.min(least, await strudel.peak(orbit, 200))
  return least
}
const orbits = (strudel: Strudel) =>
  strudel.page.evaluate(() => Object.keys((globalThis as any).getSuperdoughAudioController().nodes).map(Number))
const everything = async (strudel: Strudel) =>
  Math.max(...(await Promise.all((await orbits(strudel)).map((orbit) => strudel.peak(orbit, 300)))))

test('repeats one track until a note without it, or until it is muted', async ({ strudel }) => {
  await strudel.evaluate(`setcps(1)\na: ${BEAT}.stutter("<0 8 8 8 8 8 8 8>")\nb: ${BEAT}`)
  await listen(() => quietest(strudel, 'a'), TIME).toBeGreaterThan(0.05)
  expect(await quietest(strudel, 'b')).toBeLessThan(0.0001)
  await strudel.evaluate(`setcps(1)\na: ${BEAT}\nb: ${BEAT}`)
  await listen(() => quietest(strudel, 'a'), TIME).toBeLessThan(0.0001)
  await strudel.evaluate(`setcps(1)\na: ${BEAT}.stutter("<0 8 8 8 8 8 8 8>")\nb: ${BEAT}`)
  await listen(() => quietest(strudel, 'a'), TIME).toBeGreaterThan(0.05)
  await strudel.alt('Digit1')
  await strudel.expectSilent('a')
})

test('stops one track as a tape machine, and starts it again', async ({ strudel }) => {
  const note = (hz: string) => `note("${hz}").s("sine")`
  await strudel.evaluate(`setcps(1)\na: ${note('a4')}.tapestop("<0 1 1 1 1 1 1 1>")\nb: ${note('a5')}`)
  await strudel.expectAudible('a')
  await listen(async () => strudel.peak(await strudel.orbitOf('a'), 1200), TIME).toBeLessThan(0.0001)
  await strudel.expectAudible('b')
  await strudel.evaluate(`setcps(1)\na: ${note('a4')}\nb: ${note('a5')}`)
  await strudel.expectAudible('a')
})

test('follows a knob while a note rings', async ({ strudel }) => {
  await strudel.hold(`setcps(1)\na: note("a4").s("sine").slow(64).tapestop(knob('a.stop', 0, 0, 2))`)
  await strudel.mixer((m) => m.set('a.stop', 1))
  await listen(async () => strudel.peak(await strudel.orbitOf('a')), TIME).toBeLessThan(0.0001)
  await strudel.mixer((m) => m.set('a.stop', 0))
  await strudel.expectAudible('a')
})

for (const [name, controls] of [
  ['a stutter', 'stutter(8)'],
  ['frozen grains', 'grains(1).graintime(.25).grainfreeze("<0 1 1 1 1 1 1 1>")'],
])
  test(`${name} ends when it stops, and when the track is deleted`, async ({ strudel }) => {
    const code = `setcps(1)\na: note("a4*4").s("sine").${controls}\nb: note("a5").s("sine").gain(0)`
    for (const end of [
      () => strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop()),
      () => strudel.evaluate('setcps(1)\nb: note("a5").s("sine").gain(0)'),
    ]) {
      await strudel.evaluate(code)
      await strudel.expectAudible('a')
      await strudel.page.waitForTimeout(2500)
      await end()
      await listen(() => everything(strudel), TIME).toBeLessThan(0.0001)
    }
  })
