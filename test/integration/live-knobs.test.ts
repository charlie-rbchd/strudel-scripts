import { expect, type Strudel, test } from './strudel'

// one note that rings for 32 cycles, so only a live knob can change it
const held = (rest: string) => `a: note("c3").s("sawtooth").slow(32)${rest}`
const level = async (strudel: Strudel) => strudel.peak(await strudel.orbitOf('a'), 300)
const set = async (strudel: Strudel, name: string, value: number) => {
  await strudel.page.evaluate(([name, value]) => (globalThis as any).mixer.set(name, value), [name, value] as const)
  await strudel.page.waitForTimeout(150)
}

test('a ringing note follows its gain, along the gain curve', async ({ strudel }) => {
  await strudel.evaluate(held(".gain(knob('a.gain', 0.4, 0, 1))"))
  await strudel.expectAudible('a')
  const start = await level(strudel)
  await set(strudel, 'a.gain', 0.8)
  expect((await level(strudel)) / start).toBeCloseTo(4, 1) // the prebake squares gains
  await set(strudel, 'a.gain', 0)
  expect(await level(strudel)).toBeLessThan(0.0001)
  await set(strudel, 'a.gain', 0.4)
  expect((await level(strudel)) / start).toBeCloseTo(1, 1)
})

for (const [name, chain, from, to] of [
  ['cutoff', ".lpf(knob('k', 3000, 60, 8000, 'log'))", 3000, 100],
  ['24db cutoff', ".lpf(knob('k', 3000, 60, 8000, 'log')).ftype('24db')", 3000, 200],
  ['ladder cutoff', ".lpf(knob('k', 3000, 60, 8000, 'log')).ftype('ladder')", 3000, 200],
  ['resonance', ".lpf(400).lpq(knob('k', 1, 0, 20))", 1, 18],
  ['high-pass', ".hpf(knob('k', 50, 20, 12000, 'log'))", 50, 12000],
  ['a calculation', ".lpf(knob('k', 3000, 60, 8000, 'log').mul(.5))", 3000, 200],
  ['a calculation with a pattern', ".lpf(knob('k', 3000, 60, 8000, 'log').mul(sine.range(.2, .6)))", 3000, 300],
  ['a later change', ".gain(knob('k', 0.3, 0, 1)).mul(gain(.9))", 0.3, 0.8],
  ['postgain', ".postgain(knob('k', 1, 0, 1))", 1, 0.3],
  ['a linked knob', ".gain(.5)\nknob('k', 0, 0, 1)", 0, 1],
  ['velocity and gain', ".velocity(.5).gain(knob('k', 0.7, 0, 1))", 0.7, 1],
] as const) {
  test(`${name}: a ringing note sounds like one started with the new value`, async ({ strudel }) => {
    const code =
      name === 'a linked knob' ? "knob('k', 0, 0, 1)\n" + held(".lpf(knobLink('k', 100, 4000, 'log'))") : held(chain)
    await strudel.evaluate(code)
    await strudel.expectAudible('a')
    await strudel.page.waitForTimeout(200)
    const before = await level(strudel)
    await set(strudel, 'k', to)
    const ringing = await level(strudel)
    // the same note, started with that value. On a new page, because stopping doesn't end a ringing note.
    await strudel.reload()
    await strudel.evaluate(code.replace(`knob('k', ${from},`, `knob('k', ${to},`))
    await strudel.expectAudible('a')
    await strudel.page.waitForTimeout(200)
    const fresh = await level(strudel)
    expect(Math.abs(ringing / before - 1)).toBeGreaterThan(0.1)
    expect(Math.abs(ringing / fresh - 1)).toBeLessThan(0.03)
  })
}

test('a scene changes a ringing note on the launch boundary', async ({ strudel }) => {
  await strudel.evaluate('setcps(1)\n' + held(".gain(knob('k', 0.9, 0, 1))"))
  await strudel.mixer((m) => {
    m.set('k', 0)
    m.storeScene(2)
    m.set('k', 0.9)
    m.setLaunchQuant(2)
  })
  await strudel.expectAudible('a')
  await strudel.waitForCycle(0.2, 0.6, 2)
  const silent = strudel.page.evaluate(
    async (orbit) => {
      const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const { scheduler } = (globalThis as any).strudelMirror.repl
      const analyser: AnalyserNode = audioContext.createAnalyser()
      analyser.fftSize = 512
      nodes[orbit].output.connect(analyser)
      await new Promise((resolve) => setTimeout(resolve, 100)) // until it has samples
      const samples = new Float32Array(analyser.fftSize)
      for (const end = performance.now() + 5000; performance.now() < end;) {
        analyser.getFloatTimeDomainData(samples)
        if (Math.max(...samples.map(Math.abs)) < 0.005) {
          const { lastBegin, lastTick, latency, cps } = scheduler
          return lastBegin + (audioContext.currentTime - lastTick - latency) * cps
        }
        await new Promise((resolve) => setTimeout(resolve, 2))
      }
      return NaN
    },
    await strudel.orbitOf('a'),
  )
  await strudel.alt('KeyQ', 'Digit2')
  const cycle = await silent
  expect(Math.abs(cycle - 2 * Math.round(cycle / 2))).toBeLessThan(0.06) // 60 ms
  expect(cycle).toBeGreaterThan(1)
})

test('a knob in all() reaches ringing notes', async ({ strudel }) => {
  await strudel.evaluate(held('') + "\nall((x) => x.postgain(knob('k', 1, 0, 1)))")
  await strudel.expectAudible('a')
  await set(strudel, 'k', 0)
  expect(await level(strudel)).toBeLessThan(0.0001)
})

test('a knob that all() overrides leaves ringing notes alone', async ({ strudel }) => {
  await strudel.evaluate(held(".lpf(knob('k', 3000, 60, 8000, 'log'))") + '\nall((x) => x.lpf(300))')
  await strudel.expectAudible('a')
  await strudel.page.waitForTimeout(200)
  const before = await level(strudel)
  await set(strudel, 'k', 100)
  expect((await level(strudel)) / before).toBeCloseTo(1, 2)
})

test('the signals of single notes go when the notes do', async ({ strudel }) => {
  const count = () => strudel.page.evaluate(() => (globalThis as any).__mixerKnobSources.size as number)
  await strudel.evaluate(
    `setcps(1)\na: s("sawtooth*8").lpf(knob('k', 800, 100, 5000).mul(2)).gain(knob('g', .3, 0, 1))`,
  )
  await strudel.expectAudible('a')
  await strudel.page.waitForTimeout(2000)
  expect(await count()).toBeLessThan(8) // 16 notes have been played
  await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
  await expect.poll(count, { timeout: 8000 }).toBe(1) // that of the gain is shared
})

// how sharply the sound bends at most, around the starts of some notes. A click is a sharp bend.
const sharpest = async (strudel: Strudel, move: boolean) =>
  strudel.page.evaluate(
    async ([orbit, move]) => {
      const g = globalThis as any
      const { nodes, audioContext } = g.getSuperdoughAudioController()
      const { scheduler } = g.strudelMirror.repl
      // on the audio thread, since the main thread can miss samples
      const code = `registerProcessor('sharpest', class extends AudioWorkletProcessor {
        constructor() {
          super()
          this.last = this.before = this.most = 0
          this.port.onmessage = () => { this.port.postMessage(this.most); this.most = 0 }
        }
        process([[samples = []]]) {
          for (const x of samples) {
            this.most = Math.max(this.most, Math.abs(x - 2 * this.last + this.before))
            this.before = this.last
            this.last = x
          }
          return true
        }
      })`
      if (!g.sharpestLoaded)
        await audioContext.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent(code))
      g.sharpestLoaded = true
      const meter = new AudioWorkletNode(audioContext, 'sharpest')
      const read = () =>
        new Promise<number>((resolve) => {
          meter.port.onmessage = ({ data }) => resolve(data)
          meter.port.postMessage('')
        })
      nodes[orbit].output.connect(meter)
      await new Promise((resolve) => setTimeout(resolve, 100))
      await read()
      const { checkpoint, latency, cps } = scheduler
      const now = () => (audioContext.currentTime - checkpoint.seconds - latency) * cps + checkpoint.cycles
      for (let i = 0, cycle = Math.ceil(now() + 0.2); i < 4; i++, cycle++) {
        while (now() < cycle - 0.05) await new Promise((resolve) => setTimeout(resolve, 1))
        if (move) g.mixer.set('k', i % 2 ? 0.9 : 0.2) // the note is already planned
      }
      await new Promise((resolve) => setTimeout(resolve, 300))
      nodes[orbit].output.disconnect(meter)
      return read()
    },
    [await strudel.orbitOf('a'), move] as const,
  )
for (const [name, chain] of [
  ['gain', ".gain(knob('k', .9, 0, 1))"],
  ['cutoff', ".s('sawtooth').lpf(knob('k', .9, 0, 1).mul(3000)).lpq(5)"],
  ['envelope', '.s("sine").sustain(knob(\'k\', .9, 0, 1))'],
] as const)
  test(`${name}: a note that starts right after its knob moved does not click`, async ({ strudel }) => {
    // the other track keeps the signal of the knob going, or it would only start to move with the note
    const other = name === 'cutoff' ? '' : `\nb: note("c2").s("sine").slow(64).clip(1)${chain}`
    await strudel.evaluate(`setcps(1)\na: note("c3").s("sine").clip(.8).release(.05)${chain}${other}`)
    await strudel.expectAudible('a')
    const still = await sharpest(strudel, false)
    const moved = await sharpest(strudel, true)
    // a jump is 50 times as sharp as the note, or more
    expect(moved).toBeLessThan(still * 3)
  })
