import { expect, type Strudel, test } from './strudel'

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

// a filter that was used before is silent now and then, too rarely to test
test('each note has a filter of its own', async ({ strudel }) => {
  expect(await filtersUsedAgain(strudel)).toBe(0)
  await strudel.expectAudible('a')
})

test('notes play when the browser is busy as they are made', async ({ strudel }) => {
  expect(await silentWhenBusy(strudel)).toEqual([])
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
})
