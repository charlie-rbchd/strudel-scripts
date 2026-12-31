import type { Locator } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { pitch, test } from './microphone'
import { expect, type Strudel, listen } from './strudel'

const LIVE = 'a: s("liveinput").clip(1)'

test.describe('with permission for the microphone', () => {
  test.use({ permissions: ['microphone'] })

  const running = (strudel: Strudel) => strudel.mixer(() => liveInput.status().running)

  test.beforeEach(({ strudel }) => strudel.mixer(() => liveInput.start()))

  test('remembers whether you left it on or off', async ({ strudel }) => {
    await strudel.reload()
    await expect.poll(() => running(strudel)).toBe(true) // starts by itself
    await strudel.alt('KeyM')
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
    await listen(async () => (await loud()) / plain).toBeCloseTo(0.25, 1)
    await strudel.reload()
    await expect.poll(() => running(strudel)).toBe(true)
    await strudel.evaluate(LIVE)
    await strudel.expectAudible('a')
    await listen(async () => (await loud()) / plain).toBeCloseTo(0.25, 1)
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
      await listen(async () => Math.abs((await pitch(strudel)) - hz), { message: effect }).toBeLessThan(0.5)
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
      await listen(async () => Math.abs((await pitch(strudel)) - hz), { message: effect }).toBeLessThan(0.5)
    }
  })

  test('follows a knob while a note rings', async ({ strudel }) => {
    await strudel.hold(
      LIVE + ".slow(16).tunescale('C:minor:pentatonic').tunespeed(knob('s', 0, 0, 5)).tuneamount(knob('k', 0, 0, 1))",
    )
    await listen(() => pitch(strudel)).toBeCloseTo(440, 0)
    await strudel.mixer((m) => m.set('k', 1))
    await listen(() => pitch(strudel)).toBeCloseTo(466.2, 0)
  })

  test('transposes and moves formants with a knob while a note rings', async ({ strudel }) => {
    await strudel.hold(LIVE + ".slow(16).tunetranspose(knob('t', 0, -12, 12)).formant(knob('f', 0, -12, 12))")
    await listen(() => pitch(strudel)).toBeCloseTo(440, 0)
    await strudel.mixer((m) => m.set('t', -5))
    await listen(() => pitch(strudel)).toBeCloseTo(329.6, 0)
    await strudel.mixer((m) => m.set('f', 3))
    await expect.poll(async () => (await tuners(strudel, 'a', 'formant'))[0]).toBeCloseTo(3, 1)
    await listen(() => pitch(strudel)).toBeCloseTo(329.6, 0)
  })

  test('passes the other knobs on while a note rings', async ({ strudel }) => {
    await strudel.hold(
      LIVE +
        ".slow(16).tunescale('C:major').tunehumanize(knob('h', 0, 0, 1)).tuneflex(knob('f', 0, 0, 1)).tunevibrato(knob('v', 1, 0, 3)).tunebreath(knob('b', 1, 0, 1)).tunedrift(knob('l', 0, 0, 1))",
    )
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
      .dock()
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

  test('plays a synth at the pitch you sing', async ({ strudel }) => {
    await expect(strudel.dock()).toContainText('mic A4') // no pitch, no note
    for (const [scale, hz] of [
      ["'liveinput'", 440],
      ['"liveinput", "C:minor:pentatonic"', 466.16],
      ["'liveinput', 'C:minor:pentatonic'", 466.16],
    ] as const) {
      await strudel.evaluate(`a: s("sawtooth*4").note(pitchOf(${scale}))`)
      await strudel.expectAudible('a') // there is nothing to measure before the first note
      await listen(async () => Math.abs((await pitch(strudel)) - hz), { message: scale }).toBeLessThan(2)
    }
  })

  test('moves the pitch of a held note along with yours', async ({ strudel }) => {
    await expect(strudel.dock()).toContainText('mic A4')
    await strudel.hold(`a: s("sawtooth").slow(64).note(pitchOf('liveinput'))`)
    await listen(async () => Math.abs((await pitch(strudel)) - 440)).toBeLessThan(2)
    await strudel.page.evaluate(() => {
      const { gain, source, gateNode } = globalThis.__liveInput!
      source!.disconnect(gateNode!)
      const tone = new OscillatorNode(gain!.context, { type: 'sawtooth', frequency: 330 })
      tone.connect(new GainNode(gain!.context, { gain: 0.3 })).connect(gain!)
      tone.start()
      ;(globalThis as any).tone = tone
    })
    await listen(async () => Math.abs((await pitch(strudel)) - 330)).toBeLessThan(2)
    await strudel.page.evaluate(() => (globalThis as any).tone.stop())
    await strudel.page.waitForTimeout(300)
    await listen(async () => Math.abs((await pitch(strudel)) - 330)).toBeLessThan(2) // stays there
  })

  test('plays a note with each tap, by trigBy', async ({ strudel }) => {
    await strudel.mixer(() => liveInput.setBoost(-40))
    await strudel.evaluate(`a: note("c3 e3").trigBy('liveinput').s("spy")`)
    await strudel.page.evaluate(() => {
      const g = globalThis as any
      g.notes = []
      g.registerSound('spy', (_: number, { note }: any) => void g.notes.push(note))
    })
    await strudel.page.waitForTimeout(500)
    for (let tap = 0; tap < 3; tap++) {
      await strudel.mixer(() => liveInput.setBoost(0))
      await strudel.page.waitForTimeout(200)
      await strudel.mixer(() => liveInput.setBoost(-40))
      await strudel.page.waitForTimeout(400)
    }
    expect(await strudel.page.evaluate(() => (globalThis as any).notes)).toEqual(['c3', 'e3', 'c3'])
  })

  test('moves a control by how loud you sing, also while a note rings', async ({ strudel }) => {
    await strudel.hold(`a: s("sawtooth").slow(64).note("c3").gain(levelOf('liveinput', 0.05, 1))`)
    const loud = async () => strudel.peak(await strudel.orbitOf('a'), 300)
    const singing = await loud()
    await strudel.mixer(() => liveInput.setGate(0))
    await listen(async () => (await loud()) / singing).toBeLessThan(0.2)
    await strudel.mixer(() => liveInput.setGate(-100))
    await listen(async () => (await loud()) / singing).toBeGreaterThan(0.9)
  })

  test('keeps the last note on the mode line, still and faint, while you do not sing', async ({ strudel }) => {
    const mic = strudel
      .dock()
      .locator('span', { hasText: /^● mic/ })
      .last()
    const note = mic.locator('span').last()
    await strudel.evaluate(LIVE + '.tunescale("C:minor:pentatonic")')
    await expect(mic).toHaveText('● mic A4 → A#4')
    const left = async () => (await mic.boundingBox())!.x
    const before = await left()
    // short sounds with a pitch, as noise has at times
    await strudel.page.evaluate(() => {
      const { gain, source, gateNode } = globalThis.__liveInput!
      source!.disconnect(gateNode!)
      const g = globalThis as any
      const line = document.querySelector('#mixer-dock [data-r=mode]')!
      g.seen = new Set()
      new MutationObserver(() => g.seen.add(/mic[^●-]*/.exec(line.textContent!)?.[0].trim())).observe(line, {
        childList: true,
        subtree: true,
        characterData: true,
      })
      const { currentTime } = gain!.context
      for (let i = 0; i < 10; i++) {
        const tone = new OscillatorNode(gain!.context, { type: 'sawtooth', frequency: 200 + 70 * i })
        tone.connect(new GainNode(gain!.context, { gain: 0.1 })).connect(gain!)
        tone.start(currentTime + 0.1 + i * 0.15)
        tone.stop(currentTime + 0.13 + i * 0.15)
      }
    })
    await strudel.page.waitForTimeout(2000)
    const color = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).color)
    await expect.poll(() => color(note)).not.toBe(await color(mic))
    await expect(mic).toHaveText('● mic A4 → A#4')
    expect(Math.abs((await left()) - before)).toBeLessThan(0.5)
    expect(await strudel.page.evaluate(() => (globalThis as any).seen.size)).toBe(1) // it only became faint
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
    await strudel.hold(LIVE + ".slow(16).tunescale('C:major').tuneharmony(knob('h', 0, -7, 7, 1))")
    await strudel.mixer((m) => m.set('h', -3))
    await listen(() => pitch(strudel)).toBeCloseTo(329.6, 0)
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
    await strudel.hold(
      `
      a: s("liveinput").clip(1).slow(16)
      b: s("liveinput*2").clip(1).tuneamount(1).note("c4")`,
      { tracks: ['a', 'b'] },
    )
    await listen(() => pitch(strudel, 'a')).toBeCloseTo(440, 0)
    await listen(async () => Math.abs((await pitch(strudel, 'b')) - 523.3)).toBeLessThan(1.5)
  })

  test('moves a chord with a knob, unless its notes would become the same', async ({ strudel }) => {
    await strudel.hold(
      LIVE + ".slow(16).tunetranspose(\"[0,4,7]\".add(knob('t', 0, 0, 5))).formant(knob('f', 0, -12, 12))",
    )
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
    await listen(() => pitch(strudel)).toBeCloseTo(523.3, 0)
  })
})

test('without permission, waits for you to start the microphone', async ({ strudel, micRequests }) => {
  await strudel.evaluate(LIVE)
  await strudel.page.waitForTimeout(300)
  expect(await micRequests()).toBe(0)
  expect(await strudel.mixer(() => liveInput.status())).toMatchObject({ running: false, starting: false })
  await strudel.alt('KeyM') // the prompt is accepted
  await strudel.expectAudible('a')
  expect(await micRequests()).toBe(1)
})

test.describe('without the mixer', () => {
  const LINES = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').split('\n')
  const lines = LINES.filter((line) => /^await import.*(live-input|patterns)\.js/.test(line))
  test.use({ permissions: ['microphone'], prebake: lines.join('\n') })

  test('sings by itself', async ({ strudel }) => {
    await expect(strudel.dock()).toHaveCount(0)
    await strudel.page.evaluate(() => liveInput.start())
    await strudel.evaluate('a: s("liveinput").clip(1).tunescale("C:minor").orbit(2)')
    await listen(() => strudel.peak(2, 200)).toBeGreaterThan(0.01)
    // the input as a control needs a new note to be heard
    await strudel.evaluate(
      `a: s("sawtooth*8").note(pitchOf('liveinput', "C:minor")).gain(levelOf('liveinput')).orbit(2)`,
    )
    await listen(() => strudel.peak(2, 200)).toBeGreaterThan(0.01)
    await strudel.page.evaluate(() => liveInput.stop())
    await listen(() => strudel.peak(2, 200)).toBeLessThan(0.0001)
  })
})
