import { AUDIBLE, expect, type Strudel, test } from './strudel'

// Worklets of Strudel, with the settings they need to be heard
const WORKLETS: Record<string, Record<string, number>> = {
  'pulse-oscillator': { frequency: 200, pulsewidth: 0.5 },
  'goabd-freq-env-processor': { freq0: 200, freq1: 100 },
  'lfo-processor': { frequency: 2, depth: 1 },
  'envelope-processor': { attack: 0.01, decay: 0.1, sustain: 1, release: 0.1 },
}

// Make each of them, and only tell it when to play after a while, as when the browser is busy. Which are silent?
async function silentWhenBusy(strudel: Strudel) {
  await strudel.evaluate('note("c3").s("pulse")') // loads the worklets
  return strudel.page.evaluate(async (worklets) => {
    const g = globalThis as any
    g.strudelMirror.stop()
    const context = g.getAudioContext() as AudioContext
    const playing = Object.entries(worklets).map(([name, settings]) => {
      const node = new AudioWorkletNode(context, name)
      const analyser = context.createAnalyser()
      node.connect(analyser)
      return { name, settings, node, analyser }
    })
    for (const end = performance.now() + 100; performance.now() < end;);
    playing.forEach(({ settings, node }) => {
      const { currentTime } = context
      const all = { ...settings, begin: currentTime + 0.05, end: currentTime + 2 }
      for (const [name, value] of Object.entries(all)) node.parameters.get(name)!.value = value
    })
    await new Promise((resolve) => setTimeout(resolve, 400))
    return playing
      .filter(({ node, analyser }) => {
        const samples = new Float32Array(analyser.fftSize)
        analyser.getFloatTimeDomainData(samples)
        node.disconnect()
        return samples.every((x) => x === 0)
      })
      .map(({ name }) => name)
  }, WORKLETS)
}

// how often a filter that a note used before is used for another one
async function filtersUsedAgain(strudel: Strudel) {
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    g.filters = []
    const { connect } = AudioNode.prototype
    AudioNode.prototype.connect = function (this: AudioNode, ...args: any[]) {
      if (args[0] instanceof BiquadFilterNode) g.filters.push(args[0])
      return (connect as any).apply(this, args)
    } as typeof connect
  })
  await strudel.evaluate('a: note("c3*16").s("sawtooth").lpf(800)')
  await strudel.page.waitForFunction(() => (globalThis as any).filters.length > 24)
  return strudel.page.evaluate(() => {
    const { filters } = globalThis as any
    return filters.length - new Set(filters).size
  })
}

// Something that isn't a sound goes into the delay of a track. Is it still there after many rounds?
async function staysInDelay(strudel: Strudel) {
  await strudel.evaluate('a: note("c4*4").s("sine").delay(.5).delaytime(.05)')
  await strudel.page.waitForFunction(() =>
    Object.values<any>((globalThis as any).getSuperdoughAudioController().nodes).some((orbit) => orbit.delayNode),
  )
  return strudel.page.evaluate(async () => {
    const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
    const { delayNode } = Object.values<any>(nodes).find((orbit) => orbit.delayNode)
    const buffer = new AudioBuffer({ length: 1, sampleRate: audioContext.sampleRate })
    buffer.getChannelData(0)[0] = NaN
    const source = new AudioBufferSourceNode(audioContext, { buffer })
    source.connect(delayNode)
    source.start()
    const analyser = new AnalyserNode(audioContext, { fftSize: 4096 }) // more than a round
    delayNode.connect(analyser)
    for (const end = audioContext.currentTime + 0.5; audioContext.currentTime < end;)
      await new Promise((resolve) => setTimeout(resolve, 20))
    const samples = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(samples)
    return samples.some(Number.isNaN)
  })
}

// a filter that was used before is silent now and then, too rarely to test
test('each note has a filter of its own', async ({ strudel }) => {
  expect(await filtersUsedAgain(strudel)).toBe(0)
  await strudel.expectAudible('a')
})

test('notes play when the browser is busy as they are made', async ({ strudel }) => {
  expect(await silentWhenBusy(strudel)).toEqual([])
})

test('a delay goes on after a sound that broke', async ({ strudel }) => {
  expect(await staysInDelay(strudel)).toBe(false)
  await strudel.expectAudible('a')
})

test('a delay sounds the same as without the fix, but for what broke', async ({ strudel }) => {
  const { differ, before, plain, fixed } = await strudel.page.evaluate(async () => {
    const rate = 48000
    const context = new OfflineAudioContext(2, 2 * rate, rate) as any
    let worklets = 0
    globalThis.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...args)
        worklets++
      }
    }
    const make = () => context.createFeedbackDelay(1, 0.0501, 0.9)
    const delays = [make()] // a context has the fix once its worklet is loaded
    for (; !worklets; delays[1] = make()) await new Promise((resolve) => setTimeout(resolve, 20))

    // a short noise, and something that isn't a sound a second later
    const buffer = new AudioBuffer({ length: rate + 1, sampleRate: rate })
    const sound = buffer.getChannelData(0)
    for (let i = 0; i < rate / 50; i++) sound[i] = Math.sin(i ** 1.5)
    sound[rate] = NaN
    const source = new AudioBufferSourceNode(context, { buffer })
    const merger = new ChannelMergerNode(context, { numberOfInputs: 2 })
    merger.connect(context.destination)
    delays.forEach((delay, side) => {
      source.connect(delay)
      delay.delayGain.connect(merger, 0, side)
    })
    source.start()
    const played: AudioBuffer = await context.startRendering()
    const [plain, fixed] = [0, 1].map((side) => played.getChannelData(side))
    const peak = (samples: Float32Array) => samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
    return {
      differ: plain.slice(0, rate).filter((x, i) => x !== fixed[i]).length,
      before: peak(plain.slice(rate / 2, rate)),
      plain: peak(plain.slice(1.5 * rate)),
      fixed: peak(fixed.slice(1.5 * rate)),
    }
  })
  expect(before).toBeGreaterThan(AUDIBLE)
  expect(differ).toBe(0)
  expect(plain).toBeNaN()
  expect(fixed).toBeGreaterThan(0)
})

test.describe('without the fix', () => {
  test.use({ prebake: 'globalThis.mixer = {}' })

  // when this fails, Strudel has fixed it, and the fix can go
  test('they are silent', async ({ strudel }) => {
    expect(await silentWhenBusy(strudel)).toEqual(Object.keys(WORKLETS))
  })

  test('notes share their filters', async ({ strudel }) => {
    expect(await filtersUsedAgain(strudel)).toBeGreaterThan(0)
  })

  test('a delay never ends what broke', async ({ strudel }) => {
    expect(await staysInDelay(strudel)).toBe(true)
  })
})
