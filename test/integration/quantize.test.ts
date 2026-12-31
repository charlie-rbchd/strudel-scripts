import { AUDIBLE, expect, SILENT, type Strudel, test } from './strudel'

// one long note, since a busy computer can leave gaps between short ones
const drone = (name: string, rest = '') => `${name}: note("c3").s("sine").clip(1).slow(32)${rest}`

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
      const samples = new Float32Array(analyser.fftSize)
      let ready = loud // it is silent until it has samples
      for (const end = performance.now() + 8000; performance.now() < end;) {
        await new Promise((resolve) => setTimeout(resolve, 2))
        analyser.getFloatTimeDomainData(samples)
        const peak = Math.max(...samples.map(Math.abs))
        ready ||= peak > limit
        if (ready && (loud ? peak > limit : peak < limit)) {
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
  await strudel.hold(drone('a') + '\n' + drone('b'), { tracks: ['a', 'b'] })
  await strudel.mixer((m) => m.setLaunchQuant(2))
  for (const becomes of ['silent', 'loud'] as const) {
    await strudel.waitForCycle(0.2, 0.6, 2) // at least 1.4 cycles, 2.8 seconds, to go
    const heard = whenHeard(strudel, 'a', becomes)
    await strudel.alt('Digit1')
    await expect(strudel.dock()).toContainText('LANDS in')
    const cycle = await heard
    expect(Math.abs(cycle - 2 * Math.round(cycle / 2))).toBeLessThan(0.03) // 60 ms
    await expect(strudel.dock()).not.toContainText('LANDS in')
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
    m.setLaunchQuant(4)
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
  await strudel.waitForCycle(0.1, 1.2, 4) // with time to look at it before it lands
  await strudel.alt('KeyQ', 'Digit2')
  const at = await strudel.page.evaluate(() => (globalThis as any).__mixerState.staged.at as number)
  await strudel.page.waitForFunction((at) => (globalThis as any).strudelMirror.repl.scheduler.now() > at + 0.5, at)
  const events: number[][] = await strudel.page.evaluate(() => (globalThis as any).events)
  expect(at % 4).toBe(0)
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

test('the fader between two scenes moves a note that rings, and is dragged with the mouse', async ({ strudel }) => {
  await strudel.hold(`a: note("c3").s("sawtooth").clip(1).slow(64).gain(knob('a.gain', .8, 0, 1))\n${drone('c')}`, {
    tracks: ['a', 'c'],
  })
  await strudel.mixer((m) => {
    m.set('a.gain', 0)
    m.mute('c')
    m.storeScene(2)
    m.set('a.gain', 0.8)
    m.unmute('c')
    m.storeScene(1)
    m.setMorphLen(0)
  })
  await strudel.alt('KeyW', 'Digit2')
  const track = strudel.dock().locator('[data-r=fader] [data-r=track]')
  await track.waitFor()
  const { x, y, width, height } = (await track.boundingBox())!
  const drag = async (from: number, to: number) => {
    await strudel.page.mouse.move(x + from * width, y + height / 2)
    await strudel.page.mouse.down()
    await strudel.page.mouse.move(x + to * width, y + height / 2)
    await strudel.page.mouse.up()
  }
  const gain = () => strudel.page.evaluate(() => (globalThis as any).__mixerState.live.params['a.gain'] as number)
  await drag(0, 0.5)
  expect(await gain()).toBeCloseTo(0.4, 1)
  await strudel.expectAudible('c')
  await drag(0.5, 1.2)
  expect(await gain()).toBe(0)
  await strudel.expectSilent('a')
  await strudel.expectSilent('c')
  await drag(1, -0.2)
  await strudel.expectAudible('a')
  await strudel.expectAudible('c')
})

test('morphs to a scene: each note at its own time, and one that rings along with them', async ({ strudel }) => {
  const code = `setcps(1)
a: s("sine*8").gain(0.1).lpf(knob('x', 1000, 0, 4000))
b: note("c3").s("sawtooth").clip(1).slow(16).lpf(knobLink('x', 0, 4000))
${drone('c')}`
  await strudel.hold(code, { tracks: ['b', 'c'] })
  await strudel.mixer((m) => {
    m.set('x', 3000)
    m.mute('c')
    m.storeScene(2)
    m.set('x', 1000)
    m.unmute('c')
    m.storeScene(1)
  })
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    const { scheduler } = g.strudelMirror.repl
    const { pattern } = scheduler
    g.events = []
    scheduler.pattern = {
      queryArc(begin: number, end: number, controls?: { cyclist?: string }) {
        const haps = pattern.queryArc(begin, end, controls)
        if (controls?.cyclist)
          for (const h of haps)
            if (h.hasOnset() && h.value.gain === 0.1) g.events.push([+h.whole.begin, h.value.cutoff])
        return haps
      },
    }
  })
  const silent = whenHeard(strudel, 'c', 'silent')
  await strudel.alt('KeyW', 'Digit2')
  const { begin, end } = await strudel.page.evaluate(() => {
    const { begin, end } = (globalThis as any).__mixerState.morph
    return { begin, end } as { begin: number; end: number }
  })
  await expect(strudel.dock()).toContainText('SCENE 2 in')
  // the knob that rings follows what is heard
  await strudel.page.waitForFunction(
    (middle) => (globalThis as any).strudelMirror.repl.scheduler.now() > middle,
    end - 2,
  )
  const ringing = await strudel.page.evaluate(() => {
    const g = globalThis as any
    const { scheduler } = g.strudelMirror.repl
    const { buses } = g.getSuperdoughAudioController()
    const [, node] = (Object.entries(buses) as [string, ConstantSourceNode][]).find(([name]) => name.includes('x>'))!
    return { at: scheduler.now() as number, value: node.offset.value }
  })
  const heard = begin + ((ringing.value - 1000) / 2000) * (end - begin)
  expect(ringing.at - heard).toBeGreaterThan(-0.02) // Strudel's clock is ahead of what is heard
  expect(ringing.at - heard).toBeLessThan(0.3)
  expect(Math.abs((await silent) - end)).toBeLessThan(0.06) // the drop, 60 ms
  await expect(strudel.dock()).not.toContainText('SCENE 2 in')
  const events: number[][] = await strudel.page.evaluate(() => (globalThis as any).events)
  expect(events.filter(([at]) => at > begin && at < end).length).toBeGreaterThan(20)
  for (const [at, cutoff] of events) {
    const done = Math.min(1, Math.max(0, (at - begin) / (end - begin)))
    expect(Math.abs(cutoff - (1000 + 2000 * done))).toBeLessThan(0.001)
  }
})
