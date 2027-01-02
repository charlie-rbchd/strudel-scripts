import { test } from './microphone'
import { expect } from './strudel'

test.use({ permissions: ['microphone'] })

// Takes what is no longer used out of memory. In a task of its own, as an old address on the stack can keep one of them.
const CLEAR = `gc({ type: 'major', execution: 'async' })`

// The browser keeps a worklet that tells the page something, unless its port is closed
test('what has ended leaves nothing in the audio thread', async ({ strudel }) => {
  const { page } = strudel
  await page.evaluate(async (clear) => {
    await liveInput.recordTake(1, 1)
    const { audioContext } = (globalThis as any).getSuperdoughAudioController()
    const code = `registerProcessor('collector', class extends AudioWorkletProcessor {
      constructor() {
        super()
        this.port.onmessage = async () => this.port.postMessage(await ${clear})
      }
      process() {
        return true
      }
    })`
    await audioContext.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
    Object.assign(globalThis, { collector: new AudioWorkletNode(audioContext, 'collector') })
  }, CLEAR)
  const devtools = await page.context().newCDPSession(page)
  await devtools.send('Performance.enable')
  const processors = async () => {
    await page.evaluate(async () => {
      const { port } = (globalThis as any).collector
      await new Promise((resolve) => {
        port.onmessage = resolve
        port.postMessage(0)
      })
    })
    await page.evaluate(CLEAR)
    const { metrics } = await devtools.send('Performance.getMetrics')
    return metrics.find(({ name }) => name === 'AudioWorkletProcessors')!.value
  }

  const tracks = [
    'a: note("c4*16").s("string").clip(.5)',
    'b: s("take1*4").note("c4")',
    'c: s("sawtooth*8").clip(.5).vocoder(8)',
    'e: s("sine*8").clip(.5).FX(delay(.5))', // a delay for each note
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
