import { ENVELOPE_TARGETS } from '../../src/mixer/live-targets'
import { prepare } from './sounds'
import { expect, type Strudel, test } from './strudel'

// Three notes that start together: one whose knob is moved while it rings, one that started with the new
// value, and one that keeps the old one. The first has to become the second.
// [control, from, to, the rest of the note]. `k` in the rest is the control with the knob.
const SAW = 'note("c3").s("sawtooth")'
const LP = SAW + '.lpf(200).lpdecay(1.8).lpsustain(.3).lprelease(2)'
const WT = 'note("c3").s("wt_test")'
const CASES: [string, number, number, string][] = [
  ['lpenv', 2, 5, LP + '.k'],
  ['lpenv', 5, 1, LP + '.k'],
  ['lpenv', 3, -2, LP + '.lpf(800).k'],
  ['lpenv', 2, 5, LP + ".ftype('24db').k"],
  ['lpenv', 2, 5, LP + ".ftype('ladder').k"],
  ['cutoff', 200, 900, LP + '.lpenv(3).k'],
  ['lpattack', 0.01, 2.5, LP + '.lpenv(4).k'],
  ['lpdecay', 1, 4, SAW + '.lpf(200).lpenv(4).k'],
  ['lpsustain', 0.1, 0.8, SAW + '.lpf(200).lpenv(4).lpdecay(1).k'],
  ['lprelease', 0.5, 2.5, SAW + '.lpf(200).lpenv(4).lpsustain(1).k'],
  ['fanchor', 0, 0.5, LP + '.lpenv(4).k'],
  ['hpenv', 1, 4, SAW + '.hpf(200).hpdecay(2).k'],
  ['bpenv', 1, 4, SAW + '.bpf(200).bpdecay(2).k'],
  ['wtenv', 0.2, 0.8, WT + '.wt(.1).wtdecay(2).k'],
  ['wt', 0, 0.4, WT + '.wtenv(.5).wtdecay(2).k'],
  ['wtdecay', 0.6, 3, WT + '.wtenv(.8).k'],
  ['wtenv', 0.2, 0.8, WT + '.wtdecay(2).wtsustain(.5).wtrelease(2).clip(.8).k'],
  ['warpenv', 0.2, 0.8, WT + '.warpdecay(2).k'],
]
const TIMES = [0.9, 1.4, 1.9, 2.6, 3.4] // seconds. The note is held for 2.

const withKnob = (rest: string, control: string, name: string, value: number) =>
  rest.replace(/\.k$/, `.${control}(knob('${name}', ${value}, -100, 10000))`)
const once = (code: string) => code.replace('note("c3")', 'note("c3 ~!7").slow(8)') + '.release(3)'

const GROUPS = 3
for (let g = 0; g < GROUPS; g++) {
  const cases = CASES.filter((_, i) => i % GROUPS === g)
  test('an envelope follows its knobs: ' + cases.map(([c]) => c).join(' '), async ({ strudel }) => {
    await prepare(strudel)
    const code = cases
      .flatMap(([control, from, to, rest], i) =>
        [from, to, from].map((v, j) => `t${i}_${j}: ` + once(withKnob(rest, control, `k${i}_${j}`, v))),
      )
      .join('\n')
    // the sample is loaded by the first note
    await strudel.evaluate(code)
    await strudel.page.waitForTimeout(700)
    await strudel.reload()
    await prepare(strudel)
    await strudel.evaluate(code)
    const seen = await strudel.page.evaluate(
      async ({ count, times, moves }) => {
        const g = globalThis as any
        const context = g.getSuperdoughAudioController().audioContext as AudioContext
        while (Object.keys(g.modulated).length < count) await new Promise((r) => setTimeout(r, 5))
        const begin = context.currentTime
        const names = Object.keys(g.modulated).sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))
        const taps = names.map((name) => {
          const analyser = context.createAnalyser()
          analyser.fftSize = 128
          g.modulated[name].by.connect(analyser)
          return { analyser, param: g.modulated[name].param as AudioParam }
        })
        const until = async (t: number) => {
          while (context.currentTime < begin + t) await new Promise((r) => setTimeout(r, 2))
        }
        await until(0.6)
        moves.forEach(([name, value]) => g.mixer.set(name, value))
        const samples = new Float32Array(128)
        const seen: number[][] = []
        for (const t of times) {
          await until(t)
          seen.push(
            taps.map(({ analyser, param }) => {
              analyser.getFloatTimeDomainData(samples)
              return param.value + samples.at(-1)!
            }),
          )
        }
        return seen
      },
      { count: cases.length * 3, times: TIMES, moves: cases.map(([, , to], i) => [`k${i}_0`, to] as const) },
    )
    cases.forEach(([control, from, to, rest], i) => {
      const notes = seen.map((all) => all.slice(i * 3, i * 3 + 3))
      const what = `${control} ${from} -> ${to} ${rest}: ${JSON.stringify(notes)}`
      const range = Math.max(...notes.map(([, fresh, old]) => Math.abs(fresh - old)))
      expect.soft(range, what).toBeGreaterThan(0.01)
      notes.forEach(([moved, fresh]) => expect.soft(Math.abs(moved - fresh), what).toBeLessThan(range * 0.03))
    })
  })
}

const pitch = async (strudel: Strudel, track: string) =>
  strudel.page.evaluate(
    async (orbit) => {
      const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser: AnalyserNode = audioContext.createAnalyser()
      analyser.fftSize = 8192
      nodes[orbit].output.connect(analyser)
      await new Promise((resolve) => setTimeout(resolve, 300))
      const x = new Float32Array(analyser.fftSize)
      analyser.getFloatTimeDomainData(x)
      const ups = [...x.keys()].filter((i) => i && x[i - 1] < 0 && x[i] >= 0).map((i) => i - x[i] / (x[i] - x[i - 1]))
      return (audioContext.sampleRate * (ups.length - 1)) / (ups.at(-1)! - ups[0])
    },
    await strudel.orbitOf(track),
  )
test('a pitch envelope follows its knobs', async ({ strudel }) => {
  await prepare(strudel)
  const notes = [
    ['penv', 2, 9, 'note("c4").s("sine").pattack(.01).k'],
    ['psustain', 1, 0.4, 'note("c4").s("sine").penv(12).panchor(0).pdecay(.1).k'],
    ['penv', 2, 9, 's("tone").pattack(.01).k'],
  ] as const
  const code = notes
    .flatMap(([control, from, to, rest], i) =>
      [from, to].map(
        (v, j) => `t${i}_${j}: ` + withKnob(rest, control, `k${i}_${j}`, v) + '.panchor(0).clip(1).slow(16)',
      ),
    )
    .join('\n')
  await strudel.evaluate(code)
  await strudel.expectAudible('t0_0')
  await strudel.page.waitForTimeout(500)
  const all = () => Promise.all(notes.flatMap((_, i) => [0, 1].map((j) => pitch(strudel, `t${i}_${j}`))))
  const before = await all()
  await strudel.page.evaluate(
    (values) => values.forEach((v, i) => (globalThis as any).mixer.set(`k${i}_0`, v)),
    notes.map(([, , to]) => to),
  )
  await strudel.page.waitForTimeout(150)
  const after = await all()
  notes.forEach(([control], i) => {
    const what = `${control}: ${before.join()} -> ${after.join()}`
    expect.soft(Math.abs(before[2 * i] / after[2 * i + 1] - 1), what).toBeGreaterThan(0.05)
    expect.soft(after[2 * i] / after[2 * i + 1], what).toBeCloseTo(1, 2)
  })
})

test('every envelope is tested', () => {
  const tested = CASES.map(([control]) => control)
  for (const name of Object.keys(ENVELOPE_TARGETS)) if (!name.startsWith('penv')) expect(tested).toContain(name)
})
