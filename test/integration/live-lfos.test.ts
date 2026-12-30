import { prepare } from './sounds'
import { expect, listen, type Strudel, test } from './strudel'

// What the LFOs of ringing notes put out, over 0.7 s: from, to, and how often each second
const watchLfos = (strudel: Strudel) =>
  strudel.page.evaluate(() => {
    const g = globalThis as any
    g.lfos = []
    g.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...args)
        if (args[1] === 'lfo-processor') g.lfos.push(this)
      }
    }
  })
const lastLfo = (strudel: Strudel) =>
  strudel.page.evaluate(async () => {
    const lfo: AudioWorkletNode = (globalThis as any).lfos.at(-1)
    if (!lfo) return { from: NaN, to: NaN, hz: NaN }
    const analyser = new AnalyserNode(lfo.context, { fftSize: 32768 })
    lfo.connect(analyser)
    await new Promise((resolve) => setTimeout(resolve, 900))
    const x = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(x)
    lfo.disconnect(analyser)
    const [from, to] = [Math.min(...x), Math.max(...x)]
    const middle = (from + to) / 2
    const ups = [...x].flatMap((v, i) => (i && x[i - 1] < middle && v >= middle ? [i] : []))
    return { from, to, hz: ((ups.length - 1) * lfo.context.sampleRate) / (ups.at(-1)! - ups[0]) }
  })

// `k` is the knob: where it starts, where it goes, and what the LFO should do then
const CASES: [string, number, number, { from?: number; to?: number; hz?: number }][] = [
  ['s("sawtooth").lfo({ c: "s", r: 5, depth: k })', 0, 0.1, { from: -6.54, to: 6.54, hz: 5 }], // c3 is 130.8 Hz
  ['s("sawtooth").lpf(800).lfo({ r: 5, depth: k.mul(.5) })', 0.2, 1, { from: -200, to: 200, hz: 5 }],
  ['s("sawtooth").gain(.5).lfo({ r: 5, depth: k })', 0.1, 0.8, { from: -0.1, to: 0.1 }], // the prebake squares gains
  // superdough would cut these off at the depth they started with
  ['s("pulse").pw(.1).lfo({ c: "pw", r: 5, da: k })', 0.1, 0.6, { from: -0.3, to: 0.3 }],
  ['s("pulse").pw(.1).lfo({ c: "pw", r: 5, da: .4, dc: k })', -0.5, 0.5, { from: 0.2, to: 0.6 }],
  ['s("pulse").pw(.1).pwrate(5).pwsweep(k)', 0, 0.6, { from: -0.3, to: 0.3, hz: 5 }],
  ['s("sawtooth").phaser(5).phasersweep(k)', 100, 2000, { from: -2000, to: 2000, hz: 5 }],
  ['s("sawtooth").lfo({ c: "s", r: k, da: 4 })', 3, 12, { from: -2, to: 2, hz: 12 }],
  ['s("sawtooth").lfo({ c: "s", s: k, da: 4 })', 8, 30, { hz: 15 }], // half a cycle each second
  ['s("dco").lfo({ c: "warp", r: 5, da: k })', 0.1, 0.6, { from: -0.3, to: 0.3, hz: 5 }],
  ['s("dco").lfo({ c: "s", r: 5, depth: k })', 0, 0.1, { from: -6.54, to: 6.54, hz: 5 }],
  // the second of two, which the code gave a name
  ['s("sawtooth").lpf(800).lfo({ c: "s", r: 3 }).lfo({ c: "lpf", r: k }, "my_lfo")', 3, 9, { hz: 9 }],
]
for (const [code, from, to, expected] of CASES)
  test(`a ringing note follows a knob in ${code}`, async ({ strudel }) => {
    const problems: string[] = []
    strudel.page.on('console', (msg) => /Could not|not found/.test(msg.text()) && problems.push(msg.text()))
    const near = (v: number, wanted: number) => Math.abs(v - wanted) <= Math.abs(wanted) * 0.03
    const matches = (is: { from: number; to: number; hz: number }) =>
      Object.entries(expected).every(([name, wanted]) => near(is[name as keyof typeof is], wanted))
    await strudel.hold(`setcps(.5)\na: note("c3").${code.replace(/\bk\b/, `knob('k', ${from}, -1, 50)`)}.slow(64)`, {
      prepare: () => watchLfos(strudel),
    })
    expect(matches(await lastLfo(strudel))).toBe(false)
    await strudel.page.evaluate((to) => (globalThis as any).mixer.set('k', to), to)
    await listen(async () => {
      const is = await lastLfo(strudel)
      return matches(is) || is
    }).toBe(true)
    expect(problems).toEqual([])
  })

test('the random LFOs hold a value or glide, follow a knob, and leave the others alone', async ({ strudel }) => {
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    g.lfos = {}
    g.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...args)
        const name = args[1].replace(/^random-lfo-.*/, args[2]?.processorOptions.shape)
        if (this.numberOfInputs && /^(steps|drift|lfo-processor)$/.test(name)) (g.lfos[name] ??= []).push(this)
      }
    }
  })
  // how many different values there are in 0.6 s, and between which they are
  const hear = (name: string) =>
    strudel.page.evaluate(async (name) => {
      const lfo: AudioWorkletNode | undefined = (globalThis as any).lfos[name]?.at(-1)
      if (!lfo) return { held: 0, from: 0, to: 0 }
      const analyser = new AnalyserNode(lfo.context, { fftSize: 32768 })
      lfo.connect(analyser)
      await new Promise((resolve) => setTimeout(resolve, 900))
      const x = new Float32Array(analyser.fftSize)
      analyser.getFloatTimeDomainData(x)
      lfo.disconnect(analyser)
      const counts = new Map<number, number>()
      x.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1))
      return { held: [...counts.values()].filter((n) => n > 500).length, from: Math.min(...x), to: Math.max(...x) }
    }, name)
  await strudel.hold(`a: note("c3").s("sawtooth").lpf(800)
    .lfo({ c: "lpf", shape: "steps", r: knob('a.rate', 5, 1, 50), da: 600 }).lfo({ c: "s", r: 5, da: 4 })
    .lfo({ c: "lpq", shape: "drift", r: 5, da: 10 }).slow(64)`)
  const slow = await hear('steps')
  expect(slow.held).toBeGreaterThanOrEqual(3)
  expect(slow.held).toBeLessThanOrEqual(5)
  expect(slow.from).toBeGreaterThanOrEqual(-300)
  expect(slow.to).toBeLessThanOrEqual(300)
  expect(slow.to - slow.from).toBeGreaterThan(50)
  await strudel.mixer((m) => m.set('a.rate', 30))
  await expect.poll(async () => (await hear('steps')).held).toBeGreaterThan(12)
  expect((await hear('lfo-processor')).held).toBe(0) // a triangle
  expect((await hear('drift')).held).toBe(0)
  // it can stay near the same value for a while
  const moves = async () => {
    const { from, to } = await hear('drift')
    return to - from
  }
  await expect.poll(moves, { timeout: 15_000 }).toBeGreaterThan(2)
})

test('all controls that take a shape have the random ones too', async ({ strudel }) => {
  await prepare(strudel)
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    g.shapes = []
    g.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...args)
        if (args[1] === 'lfo-processor') g.shapes.push('other')
        if (args[1].startsWith('random-lfo-') && args[2]?.processorOptions.shape) {
          g.shapes.push(args[2].processorOptions.shape)
        }
      }
    }
  })
  for (const code of [
    's("sawtooth").lpf(800).lprate(5).lpshape(SHAPE)',
    's("sawtooth").hpf(300).hprate(5).hpshape(SHAPE)',
    's("sawtooth").bpf(800).bprate(5).bpshape(SHAPE)',
    's("sawtooth").tremolo(5).tremoloshape(SHAPE)',
    's("sawtooth").tremolo(5).tremshape(SHAPE)',
    's("dco").warprate(5).warpshape(SHAPE)',
    's("wt_test").wtrate(5).wtshape(SHAPE)',
  ]) {
    await strudel.evaluate(`setcps(4)\na: note("c3").${code.replace('SHAPE', '"<steps drift sine>"')}`)
    await strudel.page.evaluate(() => void ((globalThis as any).shapes = []))
    const made = () => strudel.page.evaluate(() => [...new Set((globalThis as any).shapes as string[])].sort())
    await expect.poll(made, { message: code }).toEqual(['drift', 'other', 'steps'])
    await strudel.expectAudible('a')
  }
})
