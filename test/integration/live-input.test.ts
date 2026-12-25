import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Strudel, test as base } from './strudel'

// one second of a tone of 440 Hz with harmonics, as a voice has: the browser plays it in a loop as its microphone
function toneWav() {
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
  for (let i = 0; i < rate; i++) {
    let v = 0
    for (let k = 1; k <= 8; k++) v += Math.cos((2 * Math.PI * 440 * k * i) / rate) / k
    wav.writeInt16LE(v * 10000, 44 + i * 2)
  }
  return wav
}

const test = base.extend<{ micRequests: () => Promise<number> }, { microphone: string }>({
  microphone: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const dir = mkdtempSync(join(tmpdir(), 'mixer-microphone-'))
      const file = join(dir, 'tone.wav')
      writeFileSync(file, toneWav())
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

  // the pitch of a track in Hz, by how soon a third of a second of it repeats
  const pitch = async (strudel: Strudel, track = 'a') => {
    const { samples, rate } = await strudel.page.evaluate(
      async (orbit) => {
        const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
        const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 16384 })
        nodes[orbit].output.connect(analyser)
        await new Promise((resolve) => setTimeout(resolve, 450))
        const x = new Float32Array(analyser.fftSize)
        analyser.getFloatTimeDomainData(x)
        nodes[orbit].output.disconnect(analyser)
        return { samples: [...x], rate: audioContext.sampleRate as number }
      },
      await strudel.orbitOf(track),
    )
    const alike = (lag: number) => {
      let [product, energy] = [0, 1e-9]
      for (let i = 0; i < 8000; i++) {
        product += 2 * samples[i] * samples[i + lag]
        energy += samples[i] ** 2 + samples[i + lag] ** 2
      }
      return product / energy
    }
    // the highest point near a lag, also between two samples
    const top = (from: number, to: number) => {
      let best = from
      for (let lag = from; lag <= to; lag++) if (alike(lag) > alike(best)) best = lag
      const [a, b, c] = [alike(best - 1), alike(best), alike(best + 1)]
      return best + (0.5 * (a - c)) / (a - 2 * b + c)
    }
    let lag = Math.floor(rate / 1200)
    while (lag < rate / 100 && !(alike(lag) > 0.9 && alike(lag) >= alike(lag + 1))) lag++
    // then over more and more periods, to be precise
    let period = top(lag - 1, lag + 1)
    for (const n of [2, 4, 8, 16]) period = top(Math.round(period * n) - 2, Math.round(period * n) + 2) / n
    return rate / period
  }

  test('corrects the pitch to a scale, or to a melody', async ({ strudel }) => {
    // the microphone hears an A of 440 Hz
    for (const [effect, hz] of [
      ['', 440],
      ['.autotune(1)', 440],
      ['.autotune(1).tunescale("C:minor:pentatonic")', 466.16],
      [".autotune(1).tunescale('C minor pentatonic')", 466.16],
      ['.autotune(.5).tunescale("C:minor:pentatonic")', 452.89],
      ['.autotune(1).tunescale("C:minor:pentatonic").tuneflex(1)', 440], // too far from a note
      ['.autotune(1).note("c3")', 523.25], // the closest C
      ['.autotune(1).note("g2")', 392],
      ['', 440],
    ] as const) {
      await strudel.evaluate(LIVE + effect)
      await expect.poll(async () => Math.abs((await pitch(strudel)) - hz), { message: effect }).toBeLessThan(0.5)
    }
  })

  test('transposes, and moves formants without moving the pitch', async ({ strudel }) => {
    for (const [effect, hz] of [
      ['.tunetranspose(7)', 659.26],
      ['.tunetranspose(-12)', 220],
      ['.tunetranspose(99)', 880], // an octave at most
      ['.autotune(1).tunescale("C:minor:pentatonic").tunetranspose("-5")', 349.23],
      ['.formant(-4)', 440], // only the vowels move
      ['.formant(4)', 440],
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

  test('transposes and moves formants with a knob while a note rings', async ({ strudel }) => {
    await strudel.evaluate(LIVE + ".slow(16).tunetranspose(knob('t', 0, -12, 12)).formant(knob('f', 0, -12, 12))")
    await strudel.expectAudible('a')
    await expect.poll(() => pitch(strudel)).toBeCloseTo(440, 0)
    await strudel.mixer((m) => m.set('t', -5))
    await expect.poll(() => pitch(strudel)).toBeCloseTo(329.6, 0)
    await strudel.mixer((m) => m.set('f', 3))
    const formant = () => strudel.page.evaluate(() => globalThis.__mixerLive!.tuner!.parameters.get('formant')!.value)
    await expect.poll(formant).toBeCloseTo(3, 1)
    expect(await pitch(strudel)).toBeCloseTo(329.6, 0)
  })

  test('passes the other knobs on while a note rings', async ({ strudel }) => {
    await strudel.evaluate(
      LIVE +
        ".slow(16).autotune(1).tunehumanize(knob('h', 0, 0, 1)).tuneflex(knob('f', 0, 0, 1)).tunevibrato(knob('v', 1, 0, 3))",
    )
    await strudel.expectAudible('a')
    const value = (name: string) =>
      strudel.page.evaluate((n) => globalThis.__mixerLive!.tuner!.parameters.get(n)!.value, name)
    expect(await value('humanize')).toBe(0)
    await strudel.mixer((m) => m.set('h', 0.5))
    await expect.poll(() => value('humanize')).toBeCloseTo(0.5, 2)
    await strudel.mixer((m) => m.set('f', 1))
    await expect.poll(() => value('flex')).toBeCloseTo(1, 2)
    await strudel.mixer((m) => m.set('v', 2))
    await expect.poll(() => value('vibrato')).toBeCloseTo(2, 2)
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
