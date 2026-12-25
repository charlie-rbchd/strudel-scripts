import { AUDIBLE, expect, SILENT, type Strudel, test } from './strudel'

const drone = (name: string, rest = '') => `${name}: note("c3").s("sine").clip(1.1)${rest}`

// Listen to a track from now on. Returns the cycle you hear when it turns loud or silent.
async function whenHeard(strudel: Strudel, track: string, becomes: 'loud' | 'silent') {
  const orbit = await strudel.orbitOf(track)
  return strudel.page.evaluate(
    async ({ orbit, loud, limit }) => {
      const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const { scheduler } = (globalThis as any).strudelMirror.repl
      const analyser: AnalyserNode = audioContext.createAnalyser()
      analyser.fftSize = 512 // 11 ms
      nodes[orbit].output.connect(analyser)
      await new Promise((resolve) => setTimeout(resolve, 50)) // it is silent until it has samples
      const samples = new Float32Array(analyser.fftSize)
      for (const end = performance.now() + 8000; performance.now() < end;) {
        await new Promise((resolve) => setTimeout(resolve, 2))
        analyser.getFloatTimeDomainData(samples)
        const peak = Math.max(...samples.map(Math.abs))
        if (loud ? peak > limit : peak < limit) {
          nodes[orbit].output.disconnect(analyser)
          const { lastBegin, lastTick, latency, cps } = scheduler
          return lastBegin + (audioContext.currentTime - lastTick - latency) * cps
        }
      }
      return NaN
    },
    { orbit, loud: becomes === 'loud', limit: becomes === 'loud' ? AUDIBLE : SILENT * 10 },
  )
}

test('mutes on the boundary, and unmutes on the next one', async ({ strudel }) => {
  await strudel.evaluate(drone('a') + '\n' + drone('b'))
  await strudel.expectAudible('a')
  await strudel.mixer((m) => m.setLaunchQuant(2))
  for (const becomes of ['silent', 'loud'] as const) {
    await strudel.waitForCycle(0.2, 0.6, 2) // at least 1.4 cycles, 2.8 seconds, to go
    const heard = whenHeard(strudel, 'a', becomes)
    await strudel.alt('Digit1')
    await expect(strudel.overlay()).toContainText('LANDS in')
    const cycle = await heard
    expect(Math.abs(cycle - 2 * Math.round(cycle / 2))).toBeLessThan(0.03) // 60 ms
    await expect(strudel.overlay()).not.toContainText('LANDS in')
  }
  await strudel.expectAudible('b')
})

test('recalls the knobs of a scene with the first note after the boundary', async ({ strudel }) => {
  // the master knob is outside of any track
  await strudel.evaluate(`setcps(1)
a: s("sine*8").gain(knob('a.gain', 0.1, 0, 1))
all(x => x.pan(knob('pan', 0.1, 0, 1)))`)
  await strudel.mixer((m) => {
    m.set('a.gain', 0.9)
    m.set('pan', 0.9)
    m.storeScene(2)
    m.set('a.gain', 0.1)
    m.set('pan', 0.1)
    m.setLaunchQuant(2)
  })
  // what the scheduler gets
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    const { scheduler } = g.strudelMirror.repl
    const { pattern } = scheduler
    g.events = []
    g.asked = [] // the notes there should be. A scheduler that is held up skips some time.
    scheduler.pattern = {
      queryArc(begin: number, end: number, controls?: { cyclist?: string }) {
        const haps = pattern.queryArc(begin, end, controls)
        if (!controls?.cyclist) return haps // Strudel's drawing code
        for (let n = Math.ceil(begin * 8); n < end * 8; n++) g.asked.push(n)
        for (const h of haps) if (h.hasOnset()) g.events.push([h.whole.begin.valueOf(), h.value.gain, h.value.pan])
        return haps
      },
    }
  })
  await strudel.waitForCycle(0.1, 1.2, 2)
  await strudel.alt('KeyQ', 'Digit2')
  const at = await strudel.page.evaluate(() => (globalThis as any).__mixerState.staged.at as number)
  await strudel.page.waitForFunction((at) => (globalThis as any).strudelMirror.repl.scheduler.now() > at + 0.5, at)
  const events: number[][] = await strudel.page.evaluate(() => (globalThis as any).events)
  expect(at % 2).toBe(0)
  expect(events.filter(([begin]) => begin >= at).length).toBeGreaterThan(2)
  for (const [begin, gain, pan] of events) {
    expect([begin, gain]).toEqual([begin, begin < at ? 0.1 : 0.9])
    expect([begin, pan]).toEqual([begin, begin < at ? 0.1 : 0.9])
  }
  // every note exactly once, also those around the boundary
  const asked: number[] = await strudel.page.evaluate(() => (globalThis as any).asked)
  expect(events.map(([begin]) => begin * 8)).toEqual(asked.slice(0, events.length))
  expect(new Set(asked).size).toBe(asked.length)
})
