import { test } from './microphone'
import { expect } from './strudel'

test.use({ permissions: ['microphone'] })

// The browser keeps a worklet that tells the page something, unless its port is closed
test('what has ended leaves nothing in the audio thread', async ({ strudel }) => {
  const { page } = strudel
  await page.evaluate(async () => {
    await liveInput.recordTake(1, 1)
    const { audioContext } = (globalThis as any).getSuperdoughAudioController()
    const code = `registerProcessor('collector', class extends AudioWorkletProcessor {
      constructor() {
        super()
        this.port.onmessage = () => this.port.postMessage(gc())
      }
      process() {
        return true
      }
    })`
    await audioContext.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
    Object.assign(globalThis, { collector: new AudioWorkletNode(audioContext, 'collector') })
  })
  const devtools = await page.context().newCDPSession(page)
  await devtools.send('Performance.enable')
  const processors = async () => {
    for (let i = 0; i < 3; i++)
      await page.evaluate(async () => {
        const g = globalThis as any
        await new Promise((resolve) => {
          g.collector.port.onmessage = resolve
          g.collector.port.postMessage(0)
        })
        g.gc()
      })
    const { metrics } = await devtools.send('Performance.getMetrics')
    return metrics.find(({ name }) => name === 'AudioWorkletProcessors')!.value
  }

  const tracks = [
    'a: note("c4*16").s("string").clip(.5)',
    'b: s("take1*4").note("c4")',
    'c: s("sawtooth*8").clip(.5).vocoder(8)',
  ]
  const loop = (order: string) => `master(x => x.looper(.9).haze(.5).fxorder("${order}"))`
  for (let i = 0; i < 3; i++)
    for (const code of ['d: s("sine").gain(levelOf("a"))', loop('looper:haze'), loop('haze:looper')]) {
      await strudel.evaluate([...tracks, code].join('\n'))
      await page.waitForTimeout(500)
    }
  expect(await processors()).toBeGreaterThan(10)
  await strudel.evaluate('a: s("sine")')
  // two for the microphone, the one that cleans the mix for master(), and the collector
  await expect.poll(processors).toBe(4)
})
