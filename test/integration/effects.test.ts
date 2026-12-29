import { readWav } from './files'
import { expect, type Strudel, test } from './strudel'

const RINGS = 'a: note("a4").s("sine").slow(64)'

// how far the pitch goes from the lowest to the highest, in cents, in a recording of a sine
const bend = async (strudel: Strudel) => {
  await strudel.alt('KeyC')
  await strudel.page.waitForTimeout(2500)
  const downloading = strudel.page.waitForEvent('download')
  await strudel.alt('KeyC')
  const { samples } = await readWav(await downloading)
  const left = samples.filter((_, i) => i % 2 === 0)
  const zeros: number[] = []
  left.forEach((x, i) => i && left[i - 1] <= 0 && x > 0 && zeros.push(i - x / (x - left[i - 1])))
  const every = 20 // periods, as one alone is not exact enough
  const lengths = zeros.slice(every).map((at, i) => at - zeros[i])
  lengths.sort((a, b) => a - b)
  const at = (part: number) => lengths[Math.floor(part * lengths.length)]
  return 1200 * Math.log2(at(0.9) / at(0.1)) // without the ends, where a dropout of a slow computer would be
}

test('bends the pitch of the mix as a worn tape', async ({ strudel }) => {
  await strudel.hold(RINGS)
  expect(await bend(strudel)).toBeLessThan(1)
  await strudel.evaluate(`${RINGS}\nmaster(x => x.wow(1))`)
  await strudel.page.waitForTimeout(300)
  expect(await bend(strudel)).toBeGreaterThan(2) // also when the tape is calm
})

test('bends the pitch of a track as a worn tape, and a knob moves it while a note rings', async ({ strudel }) => {
  await strudel.hold(`${RINGS}.wow(knob('a.wow', 0, 0, 1)).flutter(0)`)
  expect(await bend(strudel)).toBeLessThan(1)
  await strudel.mixer((m) => m.set('a.wow', 1))
  await strudel.page.waitForTimeout(1000)
  expect(await bend(strudel)).toBeGreaterThan(2) // also when the tape is calm
})
