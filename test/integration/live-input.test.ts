import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Strudel, test as base } from './strudel'

// one second of a 440 Hz sine: the browser plays it in a loop as its microphone
function sineWav() {
  const rate = 48000
  const wav = Buffer.alloc(44 + rate * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16) // size of the format chunk
  wav.writeUInt16LE(1, 20) // PCM
  wav.writeUInt16LE(1, 22) // mono
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28) // bytes per second
  wav.writeUInt16LE(2, 32) // bytes per sample
  wav.writeUInt16LE(16, 34) // bits per sample
  wav.write('data', 36)
  wav.writeUInt32LE(rate * 2, 40)
  for (let i = 0; i < rate; i++) wav.writeInt16LE(Math.sin((2 * Math.PI * 440 * i) / rate) * 16000, 44 + i * 2)
  return wav
}

const test = base.extend<{ micRequests: () => Promise<number> }, { microphone: string }>({
  microphone: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const dir = mkdtempSync(join(tmpdir(), 'mixer-microphone-'))
      const file = join(dir, 'sine.wav')
      writeFileSync(file, sineWav())
      await use(file)
      rmSync(dir, { recursive: true })
    },
    { scope: 'worker' },
  ],
  launchOptions: [
    async ({ launchOptions, microphone }, use) => {
      const fake = [
        '--use-fake-device-for-media-stream',
        '--use-file-for-fake-audio-capture=' + microphone,
        '--use-fake-ui-for-media-stream', // accepts the permission prompt, which a headless browser can't show
      ]
      await use({ ...launchOptions, args: [...(launchOptions.args ?? []), ...fake] })
    },
    { scope: 'worker' },
  ],
  // how many times the page asked for the microphone since it loaded
  micRequests: [
    async ({ page }, use) => {
      await page.addInitScript(() => {
        const devices = navigator.mediaDevices
        const getUserMedia = devices.getUserMedia.bind(devices)
        const g = globalThis as any
        g.micRequests = 0
        devices.getUserMedia = (constraints) => {
          g.micRequests++
          return getUserMedia(constraints)
        }
      })
      await use(() => page.evaluate(() => (globalThis as any).micRequests as number))
    },
    { auto: true }, // before the page opens
  ],
})

const LIVE = 'a: s("liveinput").clip(1)'

test.describe('with permission for the microphone', () => {
  test.use({ permissions: ['microphone'] })

  const running = (strudel: Strudel) => strudel.mixer((m) => m.liveInput.status().running)

  test.beforeEach(({ strudel }) => strudel.mixer((m) => m.liveInput.start()))

  test('remembers whether you left it on or off', async ({ strudel }) => {
    await strudel.reload()
    await expect.poll(() => running(strudel)).toBe(true) // starts by itself
    await strudel.alt('KeyL')
    expect(await running(strudel)).toBe(false)
    await strudel.evaluatePrebake()
    await strudel.page.waitForTimeout(300) // time to start it, if it wanted to
    expect(await running(strudel)).toBe(false)
    await strudel.reload()
    await strudel.page.waitForTimeout(300)
    expect(await running(strudel)).toBe(false)
  })

  test('plays the microphone until it is stopped', async ({ strudel }) => {
    await strudel.evaluate(LIVE)
    await strudel.expectAudible('a')
    await strudel.mixer((m) => m.liveInput.stop())
    await strudel.expectSilent('a')
    await strudel.mixer((m) => m.liveInput.start())
    await strudel.expectAudible('a')
  })

  test('is silent during a rest', async ({ strudel }) => {
    await strudel.evaluate('a: s("liveinput ~@7").slow(8)') // plays one cycle, then rests for seven
    await strudel.expectAudible('a')
    await strudel.expectSilent('a')
  })

  test('mutes the microphone like any track', async ({ strudel }) => {
    await strudel.evaluate(LIVE)
    await strudel.expectAudible('a')
    await strudel.alt('Digit1')
    await strudel.expectSilent('a')
    await strudel.alt('Digit1')
    await strudel.expectAudible('a')
  })

  // the pitch of a track in Hz, by how often it crosses zero in a quarter of a second
  const pitch = async (strudel: Strudel, track = 'a') =>
    strudel.page.evaluate(
      async (orbit) => {
        const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
        const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 16384 })
        nodes[orbit].output.connect(analyser)
        await new Promise((resolve) => setTimeout(resolve, 450))
        const x = new Float32Array(analyser.fftSize)
        analyser.getFloatTimeDomainData(x)
        nodes[orbit].output.disconnect(analyser)
        const ups: number[] = []
        for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) ups.push(i - x[i] / (x[i] - x[i - 1]))
        return ((ups.length - 1) * audioContext.sampleRate) / (ups.at(-1)! - ups[0])
      },
      await strudel.orbitOf(track),
    )

  test('corrects the pitch to a scale, or to a melody', async ({ strudel }) => {
    // the microphone hears an A of 440 Hz
    for (const [effect, hz] of [
      ['', 440],
      ['.autotune(1)', 440],
      ['.autotune(1).tunescale("C:minor:pentatonic")', 466.16],
      [".autotune(1).tunescale('C minor pentatonic')", 466.16],
      ['.autotune(.5).tunescale("C:minor:pentatonic")', 452.89],
      ['.autotune(1).note("c3")', 523.25], // the closest C
      ['.autotune(1).note("g2")', 392],
      ['', 440],
    ] as const) {
      await strudel.evaluate(LIVE + effect)
      await expect.poll(async () => Math.abs((await pitch(strudel)) - hz), { message: effect }).toBeLessThan(0.5)
    }
  })

  test('follows a knob while a note rings', async ({ strudel }) => {
    await strudel.evaluate(
      LIVE + ".slow(16).tunescale('C:minor:pentatonic').tunespeed(knob('s', 0, 0, 5)).autotune(knob('k', 0, 0, 1))",
    )
    await strudel.expectAudible('a')
    await expect.poll(() => pitch(strudel)).toBeCloseTo(440, 0)
    await strudel.mixer((m) => m.set('k', 1))
    await expect.poll(() => pitch(strudel)).toBeCloseTo(466.2, 0)
  })

  test('keeps the microphone open when the prebake is evaluated again', async ({ strudel, micRequests }) => {
    await strudel.evaluate(LIVE)
    await strudel.expectAudible('a')
    const stream = await strudel.page.evaluateHandle(() => globalThis.__mixerLive!.stream!)
    await strudel.evaluatePrebake()
    await strudel.page.waitForTimeout(300) // time for the new run to start it, if it wanted to
    expect(await stream.evaluate((s) => s.active && s === globalThis.__mixerLive!.stream)).toBe(true)
    expect(await micRequests()).toBe(1)
    await strudel.expectAudible('a')
    await strudel.evaluate(LIVE + '.autotune(1).note("c3")')
    await expect.poll(() => pitch(strudel)).toBeCloseTo(523.3, 0)
  })
})

test('without permission, waits for you to start the microphone', async ({ strudel, micRequests }) => {
  await strudel.evaluate(LIVE)
  await strudel.page.waitForTimeout(300)
  expect(await micRequests()).toBe(0)
  expect(await strudel.mixer((m) => m.liveInput.status())).toEqual({ running: false, starting: false })
  await strudel.alt('KeyL') // the prompt is accepted
  await strudel.expectAudible('a')
  expect(await micRequests()).toBe(1)
})
