import { expect, type Strudel, test } from './strudel'

const A = 'note("c3*4").s("sine").clip(1)'
const B = 'note("e3*4").s("sawtooth").lpf(knob("bass.cut", 800, 100, 4000))'
const C = 'note("g3*4").s("triangle")'

const muted = (strudel: Strudel) => strudel.page.evaluate(() => [...(globalThis as any).__mixerState.live.muted])

test('a muted track stays silent when a block is added above it, and when it gets a name', async ({ strudel }) => {
  await strudel.evaluate(`$: ${A}\n$: ${B}`)
  await strudel.expectAudible('$1')
  await strudel.mixer((m) => m.mute(2))
  await strudel.expectSilent('$1')

  // listen all the while: not even the first note may get through
  const listen = (track: string) => strudel.orbitOf(track).then((orbit) => strudel.peak(orbit, 1500))
  let heard = listen('$1')
  await strudel.evaluate(`$: ${C} // new\n$: ${A}\n\n$: ${B}`)
  expect(await heard).toBeLessThan(0.001)
  await expect(strudel.cells()).toHaveText([/1 \$2\s/, /2 \$0\s/, /3 \$1/])
  expect(await muted(strudel)).toEqual(['$1'])
  await strudel.expectAudible('$2')

  await strudel.evaluate(`$: ${C}\n$: ${A}\nbass: ${B}`)
  heard = listen('bass')
  await expect(strudel.cells()).toHaveText([/1 \$2\s/, /2 \$0\s/, /3 bass/])
  expect(await muted(strudel)).toEqual(['bass'])
  expect(await heard).toBeLessThan(0.001)
  await strudel.mixer((m) => m.unmute('bass'))
  await strudel.expectAudible('bass')
})

test('a renamed track keeps its scenes and knobs, unless the code has an error', async ({ strudel }) => {
  const scene = () => strudel.page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('mixer-scenes')!))[0])
  await strudel.evaluate(`bass: ${B}\n$: ${A}`)
  await strudel.mixer((m) => {
    m.set('bass.cut', 300)
    m.mute('bass')
    m.storeScene(1)
  })
  const lead = B.replace('bass.', 'lead.')
  await strudel.evaluate(`lead: ${lead}\n$: ${A}.nothing()`)
  await expect(strudel.cells()).toHaveText([/1 bass/, /2 \$0/])
  expect(await muted(strudel)).toEqual(['bass'])
  expect(await scene()).toEqual({ 1: { muted: ['bass'], soloed: [], params: { 'bass.cut': 300 } } })

  await strudel.evaluate(`lead: ${lead}\n$: ${A}`)
  await expect(strudel.cells()).toHaveText([/1 lead/, /2 \$0/])
  expect(await muted(strudel)).toEqual(['lead'])
  expect(await scene()).toEqual({ 1: { muted: ['lead'], soloed: [], params: { 'lead.cut': 300 } } })
})
