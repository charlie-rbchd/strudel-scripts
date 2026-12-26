import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

  const running = (strudel: Strudel) => strudel.mixer(() => liveInput.status().running)

  test.beforeEach(({ strudel }) => strudel.mixer(() => liveInput.start()))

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
    await strudel.mixer(() => liveInput.stop())
    await strudel.expectSilent('a')
    await strudel.mixer(() => liveInput.start())
    await strudel.expectAudible('a')
  })

  test('is as loud as you set it, also after a reload', async ({ strudel }) => {
    const loud = async () => strudel.peak(await strudel.orbitOf('a'), 300)
    await strudel.evaluate(LIVE)
    await strudel.expectAudible('a')
    const plain = await loud()
    await strudel.mixer(() => liveInput.setBoost(-12))
    await expect.poll(async () => (await loud()) / plain).toBeCloseTo(0.25, 1)
    await strudel.reload()
    await expect.poll(() => running(strudel)).toBe(true)
    await strudel.evaluate(LIVE)
    await strudel.expectAudible('a')
    await expect.poll(async () => (await loud()) / plain).toBeCloseTo(0.25, 1)
  })

  test('uses the device you chose, also after a reload', async ({ strudel }) => {
    const device = () => strudel.page.evaluate(() => globalThis.__liveInput!.stream?.getAudioTracks()[0].label)
    const devices = await strudel.mixer(() => liveInput.devices())
    const other = devices.find((d) => d.id !== 'default')!
    expect(await device()).not.toBe(other.label)
    await strudel.page.evaluate((id) => liveInput.start(id), other.id)
    expect(await device()).toBe(other.label)
    await strudel.reload()
    await expect.poll(device).toBe(other.label)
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

  // a parameter of the correctors of a track, one for each note of a chord
  const tuners = async (strudel: Strudel, track: string, name: string) =>
    strudel.page.evaluate(
      ([orbit, name]) =>
        [...globalThis.__liveInput!.tuners!]
          .filter(([key]) => key.startsWith(orbit + ':'))
          .map(([, { node }]) => node.parameters.get(name)!.value),
      [await strudel.orbitOf(track), name] as const,
    )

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
      ['.tuneamount(1)', 440],
      ['.tunescale("C:minor:pentatonic")', 466.16], // a scale turns it on
      ['.tuneamount(0).tunescale("C:minor:pentatonic")', 440],
      [".tuneamount(1).tunescale('C minor pentatonic')", 466.16],
      ['.tuneamount(.5).tunescale("C:minor:pentatonic")', 452.89],
      ['.tuneamount(1).tunescale("C:minor:pentatonic").tuneflex(1)', 440], // too far from a note
      ['.note("c3")', 523.25], // the closest C. A note turns it on too.
      ['.freq(131)', 523.7],
      ['.tuneamount(0).note("c3")', 440],
      ['.tuneamount(1).note("g2")', 392],
      ['', 440],
    ] as const) {
      await strudel.evaluate(LIVE + effect)
      await expect.poll(async () => Math.abs((await pitch(strudel)) - hz), { message: effect }).toBeLessThan(0.5)
    }
  })

  test('transposes, and moves formants without moving the pitch', async ({ strudel }) => {
    for (const [effect, hz] of [
      ['.tunetranspose(7)', 659.26],
      ['.tuneamount(1).tunescale("C:major").tuneharmony(2)', 523.25], // from A, a minor third
      ['.tunetranspose(-12)', 220],
      ['.tunetranspose(99)', 880], // an octave at most
      ['.tuneamount(1).tunescale("C:minor:pentatonic").tunetranspose("-5")', 349.23],
      ['.formant(-4)', 440], // only the vowels move
      ['.formant(4)', 440],
    ] as const) {
      await strudel.evaluate(LIVE + effect)
      await expect.poll(async () => Math.abs((await pitch(strudel)) - hz), { message: effect }).toBeLessThan(0.5)
    }
  })

  test('follows a knob while a note rings', async ({ strudel }) => {
    await strudel.evaluate(
      LIVE + ".slow(16).tunescale('C:minor:pentatonic').tunespeed(knob('s', 0, 0, 5)).tuneamount(knob('k', 0, 0, 1))",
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
    await expect.poll(async () => (await tuners(strudel, 'a', 'formant'))[0]).toBeCloseTo(3, 1)
    await expect.poll(() => pitch(strudel)).toBeCloseTo(329.6, 0)
  })

  test('passes the other knobs on while a note rings', async ({ strudel }) => {
    await strudel.evaluate(
      LIVE +
        ".slow(16).tunescale('C:major').tunehumanize(knob('h', 0, 0, 1)).tuneflex(knob('f', 0, 0, 1)).tunevibrato(knob('v', 1, 0, 3)).tunebreath(knob('b', 1, 0, 1)).tunedrift(knob('l', 0, 0, 1))",
    )
    await strudel.expectAudible('a')
    const value = async (name: string) => (await tuners(strudel, 'a', name))[0]
    expect(await value('humanize')).toBe(0)
    await strudel.mixer((m) => m.set('h', 0.5))
    await expect.poll(() => value('humanize')).toBeCloseTo(0.5, 2)
    await strudel.mixer((m) => m.set('f', 1))
    await expect.poll(() => value('flex')).toBeCloseTo(1, 2)
    await strudel.mixer((m) => m.set('v', 2))
    await expect.poll(() => value('vibrato')).toBeCloseTo(2, 2)
    await strudel.mixer((m) => m.set('b', 0.2))
    await expect.poll(() => value('breath')).toBeCloseTo(0.2, 2)
    await strudel.mixer((m) => m.set('l', 0.5))
    await expect.poll(() => value('drift')).toBeCloseTo(0.5, 2)
    await strudel.expectAudible('a') // it has a pitch
  })

  test('shows the note you sing, and the one it goes to when there is one', async ({ strudel }) => {
    const mic = strudel
      .overlay()
      .locator('span', { hasText: /^● mic/ })
      .last()
    await expect(mic).toHaveText('● mic A4') // without any track
    await strudel.evaluate(LIVE)
    await expect(mic).toHaveText('● mic A4')
    const track = (name: string, effect: string) => `${name}: s("liveinput").clip(1)${effect}\n`
    const inKey = track('a', '.tunescale("C:minor:pentatonic")')
    await strudel.evaluate(inKey)
    await expect(mic).toHaveText('● mic A4 → A#4')
    // harmonies go to the same note, and then move away from it
    await strudel.evaluate(inKey + track('b', '.tunescale("C:minor:pentatonic").tuneharmony("[1,2]")'))
    await expect(mic).toHaveText('● mic A4 → A#4')
    await strudel.evaluate(inKey + track('b', '.tuneamount(1).note("c4")') + track('c', '.tunetranspose(3)'))
    await expect(mic).toHaveText('● mic A4')
    await strudel.alt('Digit1')
    await expect(mic).toHaveText('● mic A4 → C5')
    await strudel.mixer(() => liveInput.stop())
    await expect(mic).toHaveCount(0)
  })

  // how loud a track is at some frequencies, in dB
  const levels = async (strudel: Strudel, track: string, hz: number[]) =>
    strudel.page.evaluate(
      async ([orbit, hz]) => {
        const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
        const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 32768, smoothingTimeConstant: 0 })
        nodes[orbit].output.connect(analyser)
        await new Promise((resolve) => setTimeout(resolve, 750))
        const bins = new Float32Array(analyser.frequencyBinCount)
        analyser.getFloatFrequencyData(bins)
        nodes[orbit].output.disconnect(analyser)
        const near = (f: number) => Math.round((f * analyser.fftSize) / audioContext.sampleRate)
        return hz.map((f) => Math.max(...bins.slice(near(f) - 2, near(f) + 3)))
      },
      [await strudel.orbitOf(track), hz] as const,
    )

  test('changes a harmony with a knob while a note rings', async ({ strudel }) => {
    await strudel.evaluate(LIVE + ".slow(16).tunescale('C:major').tuneharmony(knob('h', 0, -7, 7, 1))")
    await strudel.expectAudible('a')
    await strudel.mixer((m) => m.set('h', -3))
    await expect.poll(() => pitch(strudel)).toBeCloseTo(329.6, 0)
  })

  test('is silent below the level of its gate, also after a reload', async ({ strudel }) => {
    await strudel.evaluate(LIVE + "\nb: s('liveinput').clip(1).tunetranspose(3)")
    const each = async (expected: 'expectAudible' | 'expectSilent') => {
      for (const track of ['a', 'b']) await strudel[expected](track)
    }
    await each('expectAudible')
    await strudel.mixer(() => liveInput.setGate(0))
    await each('expectSilent')
    await strudel.mixer(() => liveInput.setBoost(20)) // it is about the input itself
    await each('expectSilent')
    await strudel.mixer(() => liveInput.setGate(-40))
    await each('expectAudible')
    await strudel.mixer(() => (liveInput.setGate(0), liveInput.setBoost(0)))
    await strudel.reload()
    await expect.poll(() => running(strudel)).toBe(true)
    await strudel.evaluate(LIVE)
    await strudel.page.waitForTimeout(500) // time for the notes to start
    await strudel.expectSilent('a')
    await strudel.mixer(() => liveInput.setGate(-100))
    await strudel.expectAudible('a')
  })

  test('sings a chord, and another one after it', async ({ strudel }) => {
    // in the octave closest to the A that the microphone hears, below the harmonics of the lowest one
    const [e, f, a, c] = [329.63, 349.23, 440, 523.25]
    for (const [effect, on, off] of [
      ['.note("[a3,c4,e4]")', [a, c, e], [f]],
      ['.tuneamount(1).note("[f4,c2]")', [f, c], [a, e]],
      ['.tunetranspose("[0,3,-5]")', [a, c, e], [f]],
      ['.tunescale("C:major").tuneharmony("[0,2,-3]")', [a, c, e], [f]],
      ['.tuneamount(1).note("c4")', [c], [a, e, f]],
    ] as const) {
      await strudel.evaluate(LIVE + effect)
      await expect
        .poll(
          async () => {
            const all = await levels(strudel, 'a', [...on, ...off])
            return Math.min(...all.slice(0, on.length)) - Math.max(...all.slice(on.length))
          },
          { message: effect },
        )
        .toBeGreaterThan(10) // a note that also sounds is about as loud, and the start of one spreads to the others
    }
  })

  test('plays in several tracks at once, each with its own notes', async ({ strudel }) => {
    await strudel.evaluate(`
      a: s("liveinput").clip(1).slow(16)
      b: s("liveinput*2").clip(1).tuneamount(1).note("c4")`)
    await strudel.expectAudible('b')
    await expect.poll(() => pitch(strudel, 'a')).toBeCloseTo(440, 0)
    await expect.poll(async () => Math.abs((await pitch(strudel, 'b')) - 523.3)).toBeLessThan(1.5)
  })

  test('moves a chord with a knob, unless its notes would become the same', async ({ strudel }) => {
    await strudel.evaluate(
      LIVE + ".slow(16).tunetranspose(\"[0,4,7]\".add(knob('t', 0, 0, 5))).formant(knob('f', 0, -12, 12))",
    )
    await strudel.expectAudible('a')
    const sorted = async (name: string) => (await tuners(strudel, 'a', name)).map(Math.round).sort((a, b) => a - b)
    await expect.poll(() => sorted('transpose')).toEqual([0, 4, 7])
    await strudel.mixer((m) => m.set('t', 2))
    await strudel.mixer((m) => m.set('f', 5))
    await expect.poll(() => sorted('formant')).toEqual([5, 5, 5])
    expect(await sorted('transpose')).toEqual([0, 4, 7])
  })

  test('keeps the microphone open when the prebake is evaluated again', async ({ strudel, micRequests }) => {
    await strudel.evaluate(LIVE)
    await strudel.expectAudible('a')
    const stream = await strudel.page.evaluateHandle(() => globalThis.__liveInput!.stream!)
    await strudel.evaluatePrebake()
    await strudel.page.waitForTimeout(300) // time for the new run to start it, if it wanted to
    expect(await stream.evaluate((s) => s.active && s === globalThis.__liveInput!.stream)).toBe(true)
    expect(await micRequests()).toBe(1)
    await strudel.expectAudible('a')
    await strudel.evaluate(LIVE + '.tuneamount(1).note("c3")')
    await expect.poll(() => pitch(strudel)).toBeCloseTo(523.3, 0)
  })
})

test('without permission, waits for you to start the microphone', async ({ strudel, micRequests }) => {
  await strudel.evaluate(LIVE)
  await strudel.page.waitForTimeout(300)
  expect(await micRequests()).toBe(0)
  expect(await strudel.mixer(() => liveInput.status())).toMatchObject({ running: false, starting: false })
  await strudel.alt('KeyL') // the prompt is accepted
  await strudel.expectAudible('a')
  expect(await micRequests()).toBe(1)
})

test.describe('without the mixer', () => {
  const LINES = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').split('\n')
  const line = LINES.find((line) => line.startsWith('await import') && line.includes('live-input.js'))!
  test.use({ permissions: ['microphone'], prebake: line })

  test('sings by itself', async ({ strudel }) => {
    await expect(strudel.overlay()).toHaveCount(0)
    await strudel.page.evaluate(() => liveInput.start())
    await strudel.evaluate('a: s("liveinput").clip(1).tunescale("C:minor").orbit(2)')
    await expect.poll(() => strudel.peak(2, 200)).toBeGreaterThan(0.01)
    await strudel.page.evaluate(() => liveInput.stop())
    await expect.poll(() => strudel.peak(2, 200)).toBeLessThan(0.0001)
  })
})
