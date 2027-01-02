import { wav } from '../../src/shared/files'
import { readWav } from './files'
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

test('plays one track at another speed, and the others as they are', async ({ strudel }) => {
  // how often the sound of a track goes up through 0 in a second
  const pitch = async (track: string) => {
    const orbit = await strudel.orbitOf(track)
    return strudel.page.evaluate((orbit) => {
      const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 8192 })
      nodes[orbit].output.connect(analyser)
      return new Promise<number>((resolve) =>
        setTimeout(() => {
          const samples = new Float32Array(8192)
          analyser.getFloatTimeDomainData(samples)
          nodes[orbit].output.disconnect(analyser)
          const ups = [...samples.keys()].filter((i) => i && samples[i - 1] <= 0 && samples[i] > 0)
          resolve(((ups.length - 1) / (ups.at(-1)! - ups[0])) * audioContext.sampleRate)
        }, 250),
      )
    }, orbit)
  }
  const near = (hz: number) => (value: number) => Math.abs(value - hz) < 0.05 * hz
  const code = (effect: string) => `a: note("a4").s("sine").slow(64)${effect}\nb: note("a4").s("sine").slow(64)`
  await strudel.hold(`setcps(1)\n${code(".tapespeed(knob('a.speed', 1, -4, 4))")}`, { tracks: ['a', 'b'] })
  for (const [speed, hz] of [
    [1, 440],
    [0.5, 220],
    [2, 880],
    [-1, 440],
  ]) {
    await strudel.page.evaluate((speed) => (globalThis as any).mixer.set('a.speed', speed), speed)
    await listen(async () => near(hz)(await pitch('a')), TIME).toBe(true)
    expect(near(440)(await pitch('b'))).toBe(true)
  }
})

for (const [where, code] of [
  ['the first fill on a track', 'a: note("a4*4").s("sine").fill(x => x.tapespeed(-1))'],
  ['the first fill on the whole mix', 'a: note("a4*4").s("sine")\nmaster(x => x.fill(x => x.tapespeed(-1)))'],
  ['an effect that is new in a pattern on a track', 'a: note("a4*4").s("sine").lastOf(5, x => x.tapespeed(-1))'],
  [
    'an effect that is new in a pattern on the whole mix',
    'a: note("a4*4").s("sine")\nmaster(x => x.lastOf(5, x => x.tapespeed(-1)))',
  ],
])
  test(`${where} plays what was heard before it`, async ({ strudel }) => {
    await strudel.evaluate(`setcps(1)\n${code}`)
    await strudel.expectAudible('a')
    await strudel.waitForCycle(3.3, 3.5, 5)
    // the quietest 50 ms from before the fill until well into it
    const quietest = strudel.page.evaluate(async () => {
      const { output, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser = new AnalyserNode(audioContext, { fftSize: 4096 })
      output.destinationGain.connect(analyser)
      const samples = new Float32Array(4096)
      let least = Infinity
      await new Promise((resolve) => setTimeout(resolve, 200))
      for (const end = performance.now() + 2500; performance.now() < end;) {
        await new Promise((resolve) => setTimeout(resolve, 20))
        analyser.getFloatTimeDomainData(samples)
        least = Math.min(least, Math.max(...samples.map(Math.abs)))
      }
      output.destinationGain.disconnect(analyser)
      return least
    })
    await strudel.page.keyboard.down('Alt')
    await strudel.page.keyboard.down('KeyF')
    expect(await quietest).toBeGreaterThan(0.02)
    await strudel.page.keyboard.up('KeyF')
    await strudel.page.keyboard.up('Alt')
  })

test('wears out one track as a tape, and leaves the others alone', async ({ strudel }) => {
  const high = (track: string) => `${track}: note("c8").s("sine").slow(64)`
  await strudel.hold(`setcps(1)\n${high('a')}.wear(knob('a.wear', 0, 0, 1))\n${high('b')}`, { tracks: ['a', 'b'] })
  const levels = () => Promise.all(['a', 'b'].map(async (track) => strudel.peak(await strudel.orbitOf(track))))
  const [a, b] = await levels()
  expect(a).toBeCloseTo(b, 2)
  await strudel.mixer((m) => m.set('a.wear', 1))
  await listen(async () => (await levels())[0], TIME).toBeLessThan(a * 0.5)
  expect((await levels())[1]).toBeCloseTo(b, 2)
})

test('hisses while there is a sound, and a while after it', async ({ strudel }) => {
  await strudel.evaluate(`setcps(1)\na: note("a4*4").s("sine").hiss(1)`)
  await strudel.expectAudible('a')
  await strudel.page.waitForTimeout(500)
  await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
  await strudel.page.waitForTimeout(500)
  expect(await everything(strudel)).toBeGreaterThan(0.005)
  await listen(() => everything(strudel), TIME).toBeLessThan(0.0001)
})

for (const [name, controls] of [
  ['a stutter', 'stutter(8)'],
  ['a tape that plays backwards', 'tapespeed(-1)'],
  ['a haze that goes on forever', 'haze(1).hazedecay(1).hazetime(.05).hazeq(1)'],
  ['a loop that keeps everything', 'looper(1).looptime(1)'],
  ['frozen grains', 'grains(1).graindelay(.25).grainfreeze("<0 1 1 1 1 1 1 1>")'],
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

test('loops one track, which a knob erases, and the grains play from it', async ({ strudel }) => {
  // a single short note, and then nothing for a long time
  const NOTE = 'note("<a4 ~!63>").s("sine").clip(.3)'
  const grains = `.grains(knob('a.grains', 0, 0, 1)).graindensity(8).grainsize(1/2).graindelay(rand.perGrain())`
  await strudel.evaluate(`setcps(1)\na: ${NOTE}.looper(knob('a.keep', 1, 0, 1)).looptime(1)${grains}\nb: ${NOTE}`)
  const loudest = async (track: string) => strudel.peak(await strudel.orbitOf(track), 1300)
  await strudel.waitForCycle(3, 3.5, 64)
  const loop = await loudest('a')
  expect(loop).toBeGreaterThan(0.05)
  expect(await loudest('b')).toBeLessThan(0.0001)
  expect(await quietest(strudel, 'a')).toBeLessThan(0.001)
  await strudel.waitForCycle(8, 8.5, 64)
  expect((await loudest('a')) / loop).toBeCloseTo(1, 1)
  // they fill the silence after the note
  await strudel.mixer((m) => m.set('a.grains', 1))
  await listen(() => quietest(strudel, 'a'), TIME).toBeGreaterThan(0.005)
  await strudel.mixer((m) => m.set('a.grains', 0))
  await strudel.mixer((m) => m.set('a.keep', 0))
  await strudel.page.waitForTimeout(1500)
  await strudel.mixer((m) => m.set('a.keep', 1))
  await strudel.page.waitForTimeout(300)
  expect(await loudest('a')).toBeLessThan(0.001)
})

test('takes the last layer out of a loop with a key', async ({ strudel }) => {
  // each has a single note, in the first cycle
  await strudel.evaluate(
    `setcps(1)\nb: silence\na: note("<a4 ~!63>").s("sine").clip(.2).looper(1).looptime(1)\n` +
      `c: note("<[~ a4] ~!63>").s("sine").clip(.2).looper(1).looptime(1)`,
  )
  const loudest = async (track: string) => strudel.peak(await strudel.orbitOf(track), 1300)
  await strudel.waitForCycle(3, 3.5, 64)
  expect(await loudest('a')).toBeGreaterThan(0.05)
  const mode = strudel.dock().locator('> div').last()
  await expect(mode).not.toContainText('layer') // these always record
  await strudel.alt('KeyL', 'Digit2')
  await expect(mode).toContainText('a: last layer undone')
  expect(await loudest('a')).toBeLessThan(0.001)
  expect(await loudest('c')).toBeGreaterThan(0.05)
  await strudel.page.evaluate(() => (globalThis as any).loops.undo('a'))
  await expect(mode).toContainText('a: no layer to undo')
})

test('records a loop with a button, on the beat', async ({ strudel }) => {
  // a note in the middle of each cycle, which is as long as the loop, until a knob turns it down
  const code = `setcps(1)\na: note("[~ a4]").s("sine").clip(.2).gain(knob('a.gain', 1, 0, 1))`
  await strudel.evaluate(code)
  await strudel.expectAudible('a')
  await strudel.evaluate(code + `.looper(1).looptime(1).looprecord(knob('a.rec', 0, 0, 1, 1))`)
  const loudest = async () => strudel.peak(await strudel.orbitOf('a'), 1300)
  const button = strudel.dock().locator('[data-r=button]')
  await strudel.expectAudible('a')
  await strudel.mixer((m) => m.set('a.gain', 0))
  await listen(loudest, TIME).toBeLessThan(0.001) // nothing was recorded
  await strudel.mixer((m) => {
    m.setLaunchQuant(1)
    m.set('a.gain', 1)
  })
  const mode = strudel.dock().locator('> div').last()
  await expect(mode).not.toContainText('layer')
  await button.click()
  await expect(strudel.dock().locator('[data-r=val]').last()).toHaveText('on')
  await expect(mode).toContainText(/layer 1 of a: [01]\.\d left/)
  await strudel.page.waitForTimeout(1500)
  await expect(mode).toContainText(/layer [23] of a: [01]\.\d left/)
  await button.click()
  await expect(strudel.dock().locator('[data-r=val]').last()).toHaveText('off')
  await expect(mode).not.toContainText('layer')
  await strudel.mixer((m) => m.set('a.gain', 0))
  await strudel.page.waitForTimeout(1500)
  expect(await loudest()).toBeGreaterThan(0.05)
  await strudel.alt('KeyL', 'Digit1')
  await listen(loudest, TIME).toBeLessThan(0.001)
})

test('records once around with a button that goes back by itself', async ({ strudel }) => {
  await strudel.evaluate(
    `setcps(1)\na: note("[~ a4]").s("sine").clip(.2).gain(knob('a.gain', 1, 0, 1))` +
      `.looper(1).looptime(2).looprounds(1).looprecord(knob('a.rec', 0, 0, 1, 1))`,
  )
  await strudel.expectAudible('a')
  const mode = strudel.dock().locator('> div').last()
  const value = strudel.dock().locator('[data-r=val]').last()
  for (const layer of [1, 2]) {
    await strudel.dock().locator('[data-r=button]').click()
    await expect(value).toHaveText('on')
    await expect(mode).toContainText(`layer ${layer} of a`)
    await expect(value).toHaveText('off')
    await expect(mode).not.toContainText('layer')
  }
  // also while it is held
  await strudel.mixer((m) => m.setMode('momentary'))
  await strudel.dock().locator('[data-r=button]').hover()
  await strudel.page.mouse.down()
  await expect(mode).toContainText('layer 3 of a')
  await expect(value).toHaveText('off')
  await strudel.page.mouse.up()
  await strudel.mixer((m) => m.set('a.gain', 0))
  await strudel.page.waitForTimeout(500)
  expect(await strudel.peak(await strudel.orbitOf('a'), 1300)).toBeGreaterThan(0.05)
})

test('empties a loop with a button, and brings it back', async ({ strudel }) => {
  await strudel.evaluate(
    `setcps(1)\na: note("<a4 ~!63>").s("sine").clip(.2).looper(1).looptime(1).loopclear(knob('a.clear', 0, 0, 1, 1))`,
  )
  const loudest = async () => strudel.peak(await strudel.orbitOf('a'), 1300)
  await strudel.waitForCycle(2, 2.5, 64)
  expect(await loudest()).toBeGreaterThan(0.05)
  await strudel.dock().locator('[data-r=button]').click()
  await listen(loudest, TIME).toBeLessThan(0.001)
  await expect(strudel.dock().locator('[data-r=val]')).toHaveText('off') // by itself
  await strudel.alt('KeyL', 'Digit1')
  await listen(loudest, TIME).toBeGreaterThan(0.05)
})

test('keeps a loop with a name for other patterns, also after a reload', async ({ strudel }) => {
  const reels = () => strudel.page.evaluate(() => (globalThis as any).loops.reels())
  const silent = 'note("a4").s("sine").gain(.01).looper(1).looptime(1)'
  const stop = () => strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
  await strudel.evaluate(
    'setcps(1)\nfirst: note("<[~ a4] ~!63>").s("sine").clip(.2).looper(1).looptime(1).loopreel("pads")',
  )
  await strudel.expectAudible('first')
  await strudel.waitForCycle(1.6, 2.5, 64)
  await stop()
  await listen(reels, TIME).toEqual(['pads'])
  const downloading = strudel.page.waitForEvent('download')
  await strudel.alt('KeyL', 'KeyE')
  const download = await downloading
  expect(download.suggestedFilename()).toBe('pads.wav')
  const { seconds, loud } = await readWav(download)
  expect(seconds).toBeCloseTo(1, 2)
  expect(loud(0.5, 0.6)).toBeGreaterThan(0.05) // where it was played
  expect(loud(0, 0.45)).toBeLessThan(0.001)

  await strudel.reload()
  await strudel.evaluate(`setcps(1)\nother: ${silent}.loopreel("pads")\nnone: ${silent}`)
  const loudest = async (track: string) => strudel.peak(await strudel.orbitOf(track), 1300)
  await listen(() => loudest('other'), TIME).toBeGreaterThan(0.05)
  expect(await loudest('none')).toBeLessThan(0.001)
  // it goes on when it stops and starts again, and on the whole mix
  await stop()
  await strudel.page.waitForTimeout(500)
  await strudel.evaluate(
    `setcps(1)\na: note("a4").s("sine").gain(0)\nmaster(x => x.looper(1).looptime(1).loopreel("pads"))`,
  )
  await listen(async () => {
    const { page } = strudel
    return page.evaluate(async () => {
      const { output, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 32768 })
      output.destinationGain.connect(analyser)
      await new Promise((resolve) => setTimeout(resolve, 1200))
      const samples = new Float32Array(analyser.fftSize)
      analyser.getFloatTimeDomainData(samples)
      output.destinationGain.disconnect(analyser)
      return samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
    })
  }, TIME).toBeGreaterThan(0.05)
  // it is a sound too, that changes with it
  await stop()
  await strudel.evaluate('setcps(1)\na: s("pads").slice(2, "<1 1 1 0>")\nb: note("c3").s("sine").gain(.1)')
  await strudel.expectAudible('a')
  await strudel.evaluate('setcps(1)\na: s("pads").slice(4, 0)\nb: note("c3").s("sine").gain(.1)')
  await strudel.page.waitForTimeout(1500)
  expect(await loudest('a')).toBeLessThan(0.001)
  await stop()
  await strudel.evaluate(
    'setcps(1)\na: s("pads").slice(4, 0)\n' +
      'b: note("[a4 ~]").s("sine").clip(.4).looper(1).looptime(1).loopreel("pads").looprecord("<1 0!63>")',
  )
  await listen(() => loudest('a'), TIME).toBeGreaterThan(0.01)
  await strudel.page.evaluate(() => (globalThis as any).loops.clearReel('pads'))
  expect(await reels()).toEqual([])
  await expect.poll(() => strudel.page.evaluate(() => (globalThis as any).soundMap.get().pads)).toBeUndefined()
})

test('plays a reel as it was last saved, without keeping every version of it', async ({ strudel }) => {
  const { page } = strudel
  await page.evaluate(() => {
    const create = URL.createObjectURL
    const made = ((globalThis as any).made = [] as string[])
    URL.createObjectURL = (x) => {
      if (x instanceof Blob && x.type === 'audio/wav') made.push('')
      return create.call(URL, x)
    }
  })
  // saved each time that recording ends, with a sound in it or not
  await strudel.evaluate(
    'setcps(2)\na: s("pads:<0 2>")\nb: note("a4").s("sine").gain("<.8!8 .0001!8>").clip(.5).looper(1).looptime(1).loopreel("pads")' +
      '.looprecord("<1 0>").loopclear("<0!8 1 0!7>")',
  )
  const loudest = async () => strudel.peak(await strudel.orbitOf('a'), 1100)
  await listen(() => page.evaluate(() => (globalThis as any).loops.reels()), TIME).toEqual(['pads'])
  await page.evaluate(() => (globalThis as any).loops.setMarkers('pads', [0.5]))
  for (let i = 0; i < 2; i++) {
    await listen(loudest, TIME).toBeGreaterThan(0.05)
    await listen(loudest, TIME).toBeLessThan(0.001)
  }
  // all of it and two splices, in two versions, and those from before the marker
  expect(await page.evaluate(() => (globalThis as any).made.length)).toBeLessThanOrEqual(8)
})

// puts a second of a tone in the reel "pads", or of silence
async function importPads(strudel: Strudel, level: number) {
  const tone = Float32Array.from({ length: 48_000 }, (_, i) => level * Math.sin((2 * Math.PI * 220 * i) / 48_000))
  const buffer = Buffer.from(await wav([tone], { channels: 1, rate: 48_000 }).arrayBuffer())
  const choosing = strudel.page.waitForEvent('filechooser')
  await strudel.alt('KeyL', 'KeyI')
  await (await choosing).setFiles({ name: 'pads.wav', mimeType: 'audio/wav', buffer })
}
test('plays what is imported over a reel, and nothing once it is deleted', async ({ strudel }) => {
  const { page } = strudel
  const loudest = async () => strudel.peak(await strudel.orbitOf('a'), 1300)
  const loop = (note: string) => `setcps(1)\na: note("${note}").s("sine").looper(1).looptime(1).loopreel("pads")`
  await strudel.evaluate(loop('<a4 ~!63>'))
  await strudel.expectAudible('a')
  await strudel.waitForCycle(1.5, 2, 64)
  expect(await loudest()).toBeGreaterThan(0.05)
  await importPads(strudel, 0)
  await listen(loudest, TIME).toBeLessThan(0.001)
  // and back to something
  await strudel.evaluate(loop('a4'))
  await listen(loudest, TIME).toBeGreaterThan(0.05)
  await strudel.evaluate(loop('~') + '.looprecord(0)')
  expect(await loudest()).toBeGreaterThan(0.05)
  await page.evaluate(() => (globalThis as any).loops.clearReel('pads'))
  await listen(loudest, TIME).toBeLessThan(0.001)
  await page.evaluate(() => (globalThis as any).strudelMirror.stop())
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (globalThis as any).loops.reels())).toEqual([])
})

const SAW = 'a: note("c4*4").s("sawtooth")\nb: jam().s("sawtooth")'
for (const [on, code] of [
  ['a track', SAW.replaceAll('("sawtooth")', '("sawtooth").level(0)')],
  ['the whole mix', SAW + '\nmaster(x => x.level(0))'],
])
  test(`${on} has its effects from the start of the first note, also of jam()`, async ({ strudel }) => {
    const { page } = strudel
    // the loudest of everything, without a gap
    const loudest = page.evaluate(async () => {
      const { output, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser = new AnalyserNode(audioContext)
      output.destinationGain.connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      let peak = 0
      for (const end = performance.now() + 2500; performance.now() < end;) {
        await new Promise((resolve) => setTimeout(resolve, 10))
        analyser.getFloatTimeDomainData(samples)
        for (const x of samples) peak = Math.max(peak, Math.abs(x))
      }
      return peak
    })
    await strudel.evaluate(code)
    await page.locator('.cm-content').click()
    await strudel.alt('KeyJ')
    await page.waitForTimeout(300)
    await page.keyboard.press('a', { delay: 100 })
    expect(await strudel.orbitOf('b')).toBeDefined()
    expect(await loudest).toBe(0)
  })

test("stays out of Strudel's export to a file, which has no gaps", async ({ strudel }) => {
  await strudel.evaluate('setcps(1)\na: note("c3 e3 g3 b3").s("triangle").haze(.6).brine(.5)')
  await strudel.expectAudible('a')
  const gap = await strudel.page.evaluate(async () => {
    const { strudelMirror: editor, renderPatternAudio } = globalThis as any
    const { startRendering } = OfflineAudioContext.prototype
    let sound: Float32Array | undefined
    OfflineAudioContext.prototype.startRendering = async function () {
      const buffer = await startRendering.call(this)
      if (buffer.duration > 100) sound = buffer.getChannelData(0)
      return buffer
    }
    HTMLAnchorElement.prototype.click = () => {} // no download
    await editor.evaluate(false)
    editor.repl.scheduler.stop()
    // long enough for what runs every 100 ms to come in between
    await renderPatternAudio(editor.repl.state.pattern, 1, 0, 120, 48000, 64, false, 'export')
    let [longest, silent] = [0, 0]
    for (const x of sound!) {
      silent = Math.abs(x) < 0.0001 ? silent + 1 : 0
      longest = Math.max(longest, silent)
    }
    return longest / 48000
  })
  expect(gap).toBeLessThan(0.02)
  // the export closes the audio that the effects were in, which the browser warns about
  const others = strudel.problems.filter((problem) => !/context (has been|is) closed/.test(problem))
  strudel.problems.splice(0, Infinity, ...others)
})

test('plays the partials of a reel as a note, from the place that a knob sets', async ({ strudel }) => {
  const { page } = strudel
  // a dark half and a bright one
  await strudel.evaluate(
    'setcps(1)\na: note("a3 a3").s("sine sawtooth").looper(1).looptime(1).loopreel("pads").looprecord("<1 0!63>")',
  )
  await strudel.waitForCycle(1.5, 2.5, 64)
  await listen(() => page.evaluate(() => (globalThis as any).loops.reels()), TIME).toEqual(['pads'])
  await page.evaluate(() => (globalThis as any).strudelMirror.stop())
  await page.waitForTimeout(500)
  await strudel.evaluate(`setcps(1)\na: note("e4").s("wt_pads").slow(2).clip(1).wt(knob('a.place', .2, 0, 1))`)
  await strudel.expectAudible('a')
  const levels = async () => {
    const orbit = await strudel.orbitOf('a')
    return page.evaluate(async (orbit) => {
      const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 16384, smoothingTimeConstant: 0 })
      nodes[orbit].output.connect(analyser)
      await new Promise((resolve) => setTimeout(resolve, 600))
      const bins = new Float32Array(analyser.frequencyBinCount)
      analyser.getFloatFrequencyData(bins)
      nodes[orbit].output.disconnect(analyser)
      return [220, 329.63, 659.26].map((hz) => {
        const at = Math.round((hz / audioContext.sampleRate) * analyser.fftSize)
        return Math.max(...bins.subarray(at - 1, at + 2))
      })
    }, orbit)
  }
  const [before, note, second] = await levels()
  expect(note).toBeGreaterThan(before + 30)
  expect(note).toBeGreaterThan(second + 25)
  await strudel.mixer((m) => m.set('a.place', 0.8)) // while it rings
  await expect
    .poll(async () => {
      const [, note, second] = await levels()
      return note - second
    }, TIME)
    .toBeLessThan(12)
  await page.evaluate(() => (globalThis as any).loops.clearReel('pads'))
  await expect.poll(() => page.evaluate(() => (globalThis as any).soundMap.get().wt_pads)).toBeUndefined()
})

test('plays the waves of a reel as it was last saved, and lets Strudel keep only the first', async ({ strudel }) => {
  const { page } = strudel
  await page.evaluate(() => {
    const g = globalThis as any
    g.loaded = 0
    document.addEventListener('strudel.log', (event: any) => void (g.loaded += event.detail.type === 'loaded-table'))
  })
  await importPads(strudel, 0.5)
  await strudel.evaluate('a: note("a4*8").s("wt_pads")')
  const loudest = async () => strudel.peak(await strudel.orbitOf('a'), 300)
  for (let i = 0; i < 2; i++) {
    await listen(loudest, TIME).toBeGreaterThan(0.05)
    await importPads(strudel, 0)
    await listen(loudest, TIME).toBeLessThan(0.001)
    await importPads(strudel, 0.5)
  }
  await listen(loudest, TIME).toBeGreaterThan(0.05)
  expect(await page.evaluate(() => (globalThis as any).loaded)).toBe(1)
})

test('cuts a reel into splices with a key, and takes them to a file and back', async ({ strudel }) => {
  const { page } = strudel
  const markers = () => page.evaluate(() => (globalThis as any).loops.markers('pads') as Promise<number[]>)
  const mode = strudel.dock().locator('> div').last()
  const loudest = async () => strudel.peak(await strudel.orbitOf('a'), 1300)
  // a note in the second quarter of the loop
  await strudel.evaluate(
    'setcps(1)\na: note("[~ a4 ~ ~]").s("sine").looper(1).looptime(1).loopreel("pads").looprecord("<1 0!63>")',
  )
  await strudel.waitForCycle(2.5, 2.6, 64)
  await strudel.alt('KeyL', 'Shift', 'Digit1')
  await expect(mode).toContainText('pads: 2 splices')
  const [place] = await markers()
  expect(place).toBeGreaterThan(0.3)
  expect(place).toBeLessThan(0.95) // the test may take a while to press it
  await strudel.alt('KeyZ')
  await expect(mode).toContainText('marker undone')
  expect(await markers()).toEqual([])
  await page.evaluate(() => (globalThis as any).loops.setMarkers('pads', [0.75, 0.25, 0.5, 2]))
  expect(await markers()).toEqual([0.25, 0.5, 0.75])

  await strudel.evaluate('setcps(1)\na: s("pads:2")')
  await strudel.expectAudible('a')
  await strudel.evaluate('setcps(1)\na: s("pads:<1 3 4>")')
  await page.waitForTimeout(1500)
  expect(await loudest()).toBeLessThan(0.001)

  const downloading = page.waitForEvent('download')
  await strudel.alt('KeyL', 'KeyE')
  const path = test.info().outputPath('mg1.wav')
  await (await downloading).saveAs(path)
  const choosing = page.waitForEvent('filechooser')
  await strudel.alt('KeyL', 'KeyI')
  await (await choosing).setFiles(path)
  await expect(mode).toContainText('reels: mg1')
  const imported = await page.evaluate(() => (globalThis as any).loops.markers('mg1') as Promise<number[]>)
  imported.forEach((x, i) => expect(x).toBeCloseTo([0.25, 0.5, 0.75][i], 3))
  await strudel.evaluate('setcps(1)\na: s("mg1:2")')
  await strudel.expectAudible('a')
})

test('shimmers on one track, rings out after a fill, and leaves the other tracks alone', async ({ strudel }) => {
  const { keyboard } = strudel.page
  await strudel.evaluate(`setcps(1)\na: ${BEAT}.fill(x => x.shimmer(.7))\nb: ${BEAT}`)
  await strudel.expectAudible('a')
  expect(await quietest(strudel, 'a')).toBeLessThan(0.0001)
  await keyboard.down('Alt')
  await keyboard.down('KeyF')
  await listen(() => quietest(strudel, 'a'), TIME).toBeGreaterThan(0.002)
  expect(await quietest(strudel, 'b')).toBeLessThan(0.0001)
  await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
  await keyboard.up('KeyF')
  await keyboard.up('Alt')
  await strudel.page.waitForTimeout(600)
  expect(await everything(strudel)).toBeGreaterThan(0.001)
  await listen(() => everything(strudel), TIME).toBeLessThan(0.0001)
})

test('rings at the notes of the code when a drum strikes it, for one track or the whole mix', async ({ strudel }) => {
  const { page } = strudel
  // how loud a note is in the output of a track, or of the whole mix, while it rings
  const levels = (track: string | null) =>
    page.evaluate(async (track) => {
      const { nodes, output, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const from = track ? nodes[(globalThis as any).mixer.diag().orbitOf[track]].output : output.destinationGain
      const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 16384, smoothingTimeConstant: 0 })
      from.connect(analyser)
      const most = [440, 523.25, 659.26, 554.37].map(() => -Infinity)
      const bins = new Float32Array(analyser.frequencyBinCount)
      for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        analyser.getFloatFrequencyData(bins)
        ;[440, 523.25, 659.26, 554.37].forEach((hz, n) => {
          const at = Math.round((hz / audioContext.sampleRate) * analyser.fftSize)
          most[n] = Math.max(most[n], ...bins.subarray(at - 1, at + 2))
        })
      }
      from.disconnect(analyser)
      return most
    }, track)
  const hit = 's("white").decay(.02).sustain(0)'
  const settings = '.glow(1).glowstructure(.27).glowdamping(.8)'
  await strudel.evaluate(`setcps(1)\na: ${hit}${settings}.glownote("a4:c5:e5")`)
  await strudel.expectAudible('a')
  const [a, c, e, other] = await levels('a')
  for (const level of [a, c, e]) expect(level).toBeGreaterThan(other + 15)
  await strudel.evaluate(`setcps(1)\na: ${hit}\nmaster(x => x${settings}.glownote("a4").glowmodel("string"))`)
  await expect
    .poll(async () => {
      const [a, , , other] = await levels(null)
      return a - other
    }, TIME)
    .toBeGreaterThan(15)
})

test('echoes one track in rhythm, and a knob makes it a drone', async ({ strudel }) => {
  await strudel.evaluate(
    `setcps(1)\na: note("a5 ~!7").s("sine").clip(.4).haze(.8).hazetime(1/4).hazedensity(0)` +
      `.hazedecay(knob('a.decay', .3, 0, 1))\nb: note("a5 ~!7").s("sine").clip(.4)`,
  )
  await strudel.expectAudible('a')
  // What is there in each 32nd of a cycle, over two of them. An echo is shorter than the silence after it, so that some of
  // these are silent wherever it starts to listen.
  const levels = async () => {
    const orbit = await strudel.orbitOf('a')
    return strudel.page.evaluate(async (orbit) => {
      const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 1024 })
      nodes[orbit].output.connect(analyser)
      const samples = new Float32Array(1024)
      const all: number[] = Array(32).fill(NaN) // stays so where a slow computer didn't get to look
      const first = audioContext.currentTime
      while (audioContext.currentTime < first + 2) {
        await new Promise((resolve) => setTimeout(resolve, 10))
        analyser.getFloatTimeDomainData(samples)
        const place = Math.floor(((audioContext.currentTime - first) % 1) * 32)
        all[place] = Math.max(all[place] || 0, ...samples.map(Math.abs))
      }
      nodes[orbit].output.disconnect(analyser)
      return all
    }, orbit)
  }
  // the softest echo next to the loudest one, with one in each quarter
  const softest = (all: number[]) => {
    const echoes = [0, 8, 16, 24].map((i) => Math.max(...all.slice(i, i + 8).filter((level) => level >= 0)))
    return Math.min(...echoes) / Math.max(...echoes)
  }
  const echoes = await levels()
  expect(echoes.filter((level) => level < 0.002).length).toBeGreaterThan(4)
  expect(softest(echoes)).toBeGreaterThan(0.02)
  expect(softest(echoes)).toBeLessThan(0.4)
  // then they no longer fade
  await strudel.mixer((m) => m.set('a.decay', 1))
  await listen(async () => softest(await levels()), { timeout: 20_000 }).toBeGreaterThan(0.6)
  expect(await quietest(strudel, 'b')).toBeLessThan(0.0001)
})

test('a knob brings in the shimmer while a note rings', async ({ strudel }) => {
  await strudel.hold(`setcps(1)\na: note("a3").s("sine").slow(64).shimmer(knob('a.shimmer', 0, 0, 1))`)
  const octave = async () => {
    const orbit = await strudel.orbitOf('a')
    return strudel.page.evaluate(async (orbit) => {
      const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 8192 })
      nodes[orbit].output.connect(analyser)
      await new Promise((resolve) => setTimeout(resolve, 400))
      const levels = new Float32Array(analyser.frequencyBinCount)
      analyser.getFloatFrequencyData(levels)
      nodes[orbit].output.disconnect(analyser)
      return levels[Math.round((440 * 8192) / audioContext.sampleRate)]
    }, orbit)
  }
  const before = await octave()
  await strudel.mixer((m) => m.set('a.shimmer', 1))
  await listen(octave, TIME).toBeGreaterThan(Math.max(-60, before + 20))
})

test('peaks filters a track and the mix, and a knob moves its peaks at once', async ({ strudel }) => {
  const loud = async () => strudel.peak(await strudel.orbitOf('a'), 200)
  await strudel.hold(
    `a: s("sine").note("a4").gain(.5).slow(64).peaks(1).peaksfreq(440).peaksq(.7).peaksspread(knob('a.spread', 0, 0, 4))`,
  )
  const peak = await loud()
  await strudel.mixer((m) => m.set('a.spread', 4))
  await listen(async () => (await loud()) / peak).toBeLessThan(0.3)
  await strudel.mixer((m) => m.set('a.spread', 0))
  await listen(async () => (await loud()) / peak).toBeGreaterThan(0.8)
  await strudel.evaluate(
    `a: s("sawtooth*4").note("c2")\nmaster(x => x.peaks(1).peakstype("lp").peaksfreq(sine.slow(4).range(200, 2000)))`,
  )
  await strudel.expectAudible('a')
})

test('a click makes brine ring as a kick, which a knob makes longer', async ({ strudel }) => {
  await strudel.evaluate(`a: s("square*2").freq(1).decay(.01).sustain(0)
    .brine(1).brinelp(3).brinefreq(50).brineq(knob('a.length', .5, 0, 1))`)
  // how much of the time it is heard
  const share = async () => {
    const orbit = await strudel.orbitOf('a')
    let heard = 0
    for (let i = 0; i < 20; i++) if ((await strudel.peak(orbit, 100)) > 0.05) heard++
    return heard / 20
  }
  await strudel.expectAudible('a')
  const short = await share()
  await strudel.mixer((m) => m.set('a.length', 0.95))
  await listen(share, { timeout: 15000 }).toBeGreaterThan(short + 0.3)
  // and a mute ends it, also where it goes on by itself
  await strudel.mixer((m) => m.set('a.length', 1))
  await listen(share, { timeout: 15000 }).toBe(1)
  await strudel.mixer((m) => m.mute('a'))
  await strudel.expectSilent('a')
  await strudel.mixer((m) => m.unmute('a'))
  await strudel.expectAudible('a')
})

test('sway pulls the sides of a track and the mix apart, and a knob brings it in at once', async ({ strudel }) => {
  const apart = async () => {
    const orbit = await strudel.orbitOf('a')
    return strudel.page.evaluate(async (orbit) => {
      const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const { output } = nodes[orbit]
      const splitter: ChannelSplitterNode = new ChannelSplitterNode(audioContext, { numberOfOutputs: 2 })
      const sides = [0, 1].map((side) => {
        const analyser = new AnalyserNode(audioContext, { fftSize: 8192 })
        splitter.connect(analyser, side)
        return { analyser, data: new Float32Array(analyser.fftSize) }
      })
      output.connect(splitter)
      await new Promise((resolve) => setTimeout(resolve, 300))
      sides.forEach(({ analyser, data }) => analyser.getFloatTimeDomainData(data))
      output.disconnect(splitter)
      const [left, right] = sides.map(({ data }) => data)
      const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
      return peak(left.map((v, i) => v - right[i])) / peak(left)
    }, orbit)
  }
  await strudel.hold(`a: s("sawtooth").note("a4").gain(.5).slow(64).sway(knob('a.sway', 0, 0, 1))`)
  expect(await apart()).toBeLessThan(0.001)
  await strudel.mixer((m) => m.set('a.sway', 0.5))
  await listen(apart).toBeGreaterThan(0.2)
  await strudel.mixer((m) => m.set('a.sway', 0))
  await listen(apart).toBeLessThan(0.001)
  await strudel.evaluate(`a: s("sawtooth*4").note("c2")\nmaster(x => x.sway(1).swayrate("<4 6>"))`)
  await strudel.expectAudible('a')
})

test('fxorder changes the order of the effects of a track and the mix while they play', async ({ strudel }) => {
  // once the tape stands still, you only hear echoes if they come after it
  const code = (order: string, on = 'a') => {
    const effects = `.haze(.7).hazedecay(.97).tapestop("<0 .1 .1 .1 .1 .1 .1 .1 .1 .1 .1 .1 .1 .1 .1 .1>")${order}`
    const note = 'a: note("a4").s("sawtooth")'
    return `setcps(1)\n${on === 'a' ? note + effects : `${note}\nmaster(x => x${effects})`}`
  }
  const level = async () => strudel.peak(await strudel.orbitOf('a'), 300)
  await strudel.evaluate(code(''))
  await listen(level, TIME).toBeGreaterThan(0.02)
  await listen(level, TIME).toBeLessThan(0.0001)
  await strudel.evaluate(code('.fxorder("tapestop:haze")'))
  await listen(level, TIME).toBeGreaterThan(0.02) // what is left in the echoes, which the tape no longer holds
  await strudel.page.waitForTimeout(1500)
  expect(await level()).toBeGreaterThan(0.005)
  await strudel.evaluate(code(''))
  await listen(level, TIME).toBeLessThan(0.0001)
  await strudel.evaluate(code('.fxorder("tapestop:haze")', 'master'))
  await strudel.expectAudible('a')
})

test('fxorder changes the order without a gap or a click', async ({ strudel }) => {
  // the same sound in both orders, as the effects are at 0
  const effects = 'haze(0).peaks(0).shimmer(0).sway(0).fxorder("<sway shimmer:haze:sway:peaks>")'
  await strudel.hold(`setcps(2)\na: note("a3").s("sine").slow(64)\nmaster(x => x.${effects})`)
  await strudel.alt('KeyC')
  await strudel.page.waitForTimeout(3000)
  const downloading = strudel.page.waitForEvent('download')
  await strudel.alt('KeyC')
  const { samples, rate } = await readWav(await downloading)
  const left = samples.filter((_, i) => i % 2 === 0).subarray(0.2 * rate, -0.1 * rate) // without the ends of the recording
  const period = Math.round(rate / 220)
  const levels = Array.from({ length: Math.floor(left.length / period) }, (_, i) =>
    left.subarray(i * period, (i + 1) * period).reduce((max, x) => Math.max(max, Math.abs(x)), 0),
  )
  const usual = [...levels].sort((a, b) => a - b)[levels.length >> 1]
  expect(Math.min(...levels) / usual).toBeGreaterThan(0.1)
  // a click is a step that a tone doesn't have
  const steepest = left.reduce((max, x, i) => (i ? Math.max(max, Math.abs(x - left[i - 1])) : 0), 0)
  expect(steepest).toBeLessThan((2 * usual * 2 * Math.PI * 220) / rate)
})

test('the djf filters what rings in the other effects, unless fxorder puts it before them', async ({ strudel }) => {
  const code = (order: string) =>
    `a: note("a5*4").s("sine").haze(.7).hazedecay(.97).djf(knob('a.djf', .5, 0, 1))${order}`
  const level = async () => strudel.peak(await strudel.orbitOf('a'), 300)
  await strudel.hold(code(''))
  await strudel.page.waitForTimeout(1000)
  const before = await level()
  await strudel.mixer((m) => m.set('a.djf', 0.1))
  await listen(level).toBeLessThan(0.05 * before)
  await strudel.mixer((m) => m.set('a.djf', 0.5))
  await listen(level).toBeGreaterThan(0.5 * before)
  await strudel.evaluate(code('.fxorder("djf:haze")'))
  await strudel.page.waitForTimeout(1500)
  await strudel.mixer((m) => m.set('a.djf', 0.1))
  await strudel.page.waitForTimeout(500)
  expect(await level()).toBeGreaterThan(0.1 * before) // the echoes go on
  await strudel.evaluate(`a: note("a5*4").s("sine").djf(.5)`)
  await strudel.expectAudible('a')
})

test('level fades what rings in a track and in the mix, and stays last', async ({ strudel }) => {
  const code = (track: string, master: string) =>
    `a: note("a5*4").s("sine").haze(.7).hazedecay(.97)${track}\nmaster(x => x.shimmer(.3)${master})`
  const level = async () => strudel.peak(await strudel.orbitOf('a'), 300)
  await strudel.hold(
    code(`.level(knob('a.level', 1, 0, 1)).fxorder("djf:haze")`, `.level(knob('master.level', 1, 0, 1))`),
  )
  await strudel.page.waitForTimeout(1000)
  const before = await level()
  await strudel.mixer((m) => m.set('a.level', 0.5)) // a quarter, by the gain curve of the prebake
  await listen(async () => (await level()) / before).toBeLessThan(0.5)
  expect(await level()).toBeGreaterThan(0.05 * before)
  await strudel.mixer((m) => m.set('a.level', 0))
  await listen(level).toBe(0)
  await strudel.mixer((m) => m.set('a.level', 1))
  await listen(level).toBeGreaterThan(0.5 * before)
  const mix = () =>
    strudel.page.evaluate(async () => {
      const { output, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 8192 })
      output.destinationGain.connect(analyser)
      await new Promise((resolve) => setTimeout(resolve, 300))
      const samples = new Float32Array(8192)
      analyser.getFloatTimeDomainData(samples)
      output.destinationGain.disconnect(analyser)
      return samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
    })
  expect(await mix()).toBeGreaterThan(0.001)
  await strudel.mixer((m) => m.set('master.level', 0))
  await listen(mix).toBe(0)
})

const levelsOf =
  (strudel: Strudel) =>
  (...tracks: string[]) =>
    Promise.all(tracks.map(async (track) => strudel.peak(await strudel.orbitOf(track), 400)))

test('fxbus sends the finished sound of a track to another one', async ({ strudel }) => {
  const levels = levelsOf(strudel)
  // only the echoes are left after the note
  const echoes = `note("a4").s("sine").clip(.2).release(.01).slow(8).haze(.8).hazedecay(.97)`
  await strudel.hold(
    `setcps(1)\na: ${echoes}.fxbus(1).level(knob('a.level', 1, 0, 1))\nb: s("bus:1").attack(.01)\nc: s("bus:2")`,
    { tracks: ['a', 'b'] },
  )
  await strudel.page.waitForTimeout(1500)
  expect(Math.min(...(await levels('a', 'b')))).toBeGreaterThan(0.01)
  await strudel.mixer((m) => m.set('a.level', 0))
  await listen(async () => (await levels('a'))[0]).toBe(0)
  expect((await levels('b'))[0]).toBeGreaterThan(0.01) // still gets it
})

test('fxbus goes to several buses, by an amount, until the track is muted', async ({ strudel }) => {
  const levels = levelsOf(strudel)
  const tone = (cables: string) =>
    `setcps(1)\na: note("a4*4").s("sine")${cables}\nb: s("bus:1").attack(.01)\nc: s("bus:2").attack(.01)`
  await strudel.hold(tone('.fxbus("1:2")'), { tracks: ['a'] })
  await listen(async () => Math.min(...(await levels('b', 'c')))).toBeGreaterThan(0.05)
  await strudel.evaluate(tone(".fxbus(1).fxbusgain(knob('a.send', 1, 0, 1))"))
  await listen(async () => (await levels('c'))[0]).toBe(0)
  const [all] = await levels('b')
  await strudel.mixer((m) => m.set('a.send', 0.5))
  await listen(async () => (await levels('b'))[0] / all).toBeLessThan(0.35) // a quarter, by the gain curve of the prebake
  expect((await levels('b'))[0] / all).toBeGreaterThan(0.15)
  await strudel.evaluate(tone('.fxbus(2)'))
  await listen(async () => (await levels('b'))[0]).toBe(0)
  await strudel.expectAudible('c')
  await strudel.alt('Digit1')
  await strudel.expectSilent('c')
})

test('tracks can feed each other, within bounds, until one is muted', async ({ strudel }) => {
  const code = (gain: number) => `setcps(1)
a: stack(note("a4").s("sine").clip(.1).slow(4), s("bus:2").attack(.01).gain(${gain})).fxbus(1)
b: s("bus:1").attack(.01).haze(1).hazedecay(0).hazedegrade(0).fxbus(2)`
  const level = async () => strudel.peak(await strudel.orbitOf('b'), 400)
  await strudel.hold(code(1.5), { tracks: ['a', 'b'] })
  await strudel.page.waitForTimeout(3000)
  const loud = await level()
  expect(loud).toBeGreaterThan(0.1) // it grew
  expect(loud).toBeLessThan(4)
  await strudel.alt('Digit1')
  await strudel.expectSilent('b')
})

// how loud a track is over a while, every 20 ms
const course = async (strudel: Strudel, track: string, ms = 1200) => {
  const orbit = await strudel.orbitOf(track)
  return strudel.page.evaluate(
    async ([orbit, ms]) => {
      const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 1024 })
      nodes[orbit].output.connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      const levels: number[] = []
      for (const end = performance.now() + ms; performance.now() < end;) {
        await new Promise((resolve) => setTimeout(resolve, 20))
        analyser.getFloatTimeDomainData(samples)
        levels.push(samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0))
      }
      nodes[orbit].output.disconnect(analyser)
      return levels
    },
    [orbit, ms],
  )
}
const swing = (levels: number[]) => Math.max(...levels) / Math.max(1e-6, Math.min(...levels))
const LONG = `note("a4").s("sine").slow(16).level(1)`

test('an lfo on a setting of an effect goes on while a note rings, with knobs, until a note without it', async ({
  strudel,
}) => {
  const errors: string[] = []
  strudel.page.on('console', (message) => message.text().includes('Could not') && errors.push(message.text()))
  const lfo = `.lfo({ rate: 5, shape: 'square', depthabs: knob('a.depth', 0, 0, 1) })`
  await strudel.hold(`setcps(1)\na: ${LONG}${lfo}`, { tracks: ['a'] })
  await strudel.page.waitForTimeout(500)
  expect(swing(await course(strudel, 'a'))).toBeLessThan(1.1)
  await strudel.mixer((m) => m.set('a.depth', 1))
  await listen(async () => swing(await course(strudel, 'a'))).toBeGreaterThan(2) // the same note
  expect(errors).toEqual([]) // Strudel doesn't look for it
  await strudel.evaluate(`setcps(1)\na: ${LONG.replace('16', '1')}`)
  // the notes themselves are a bit louder where they meet
  await listen(async () => (await course(strudel, 'a')).filter((x) => x < 0.1).length).toBe(0)
})

test('env opens an effect with each note, and bmod moves one by another track', async ({ strudel }) => {
  await strudel.hold(
    `setcps(1)
a: note("a4").s("sine").level(0).env({ attack: .3, sustain: 1, release: .1, depthabs: 1 }).clip(.6).release(.5)
b: note("a4").s("sine").slow(16).level(0).bmod({ bus: 7, depthabs: .3 })
c: s("sine*4").note("a2").attack(.01).clip(.5).bus(7).dry(0)`,
    { tracks: ['a'] },
  )
  const levels = await course(strudel, 'a')
  expect(swing(levels)).toBeGreaterThan(20)
  expect(levels.filter((x) => x > 0.03 && x < 0.15).length).toBeGreaterThan(5) // on the way
  expect(swing(await course(strudel, 'b'))).toBeGreaterThan(20)
})
