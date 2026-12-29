import { ENVELOPE_TARGETS } from '../../src/mixer/live-targets'
import { prepare } from './sounds'
import { expect, type Strudel, test, listen } from './strudel'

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
  ['decay', 0.5, 3, SAW + '.sustain(0).k'],
  ['sustain', 0, 0.8, SAW + '.decay(1).k'],
  ['attack', 0.01, 2.5, 'note("c3").s("supersaw").unison(3).k'],
  ['release', 2.5, 1, SAW + '.k'],
  ['decay', 3, 0.5, 'note("c3").s("pulse").sustain(.1).k'],
  ['decay', 0.5, 3, 'note("c3").s("white").k'],
  ['decay', 0.5, 3, WT + '.k'],
  ['decay', 0.5, 3, 'note("c3").s("dco").k'],
  ['warpenv', 0.1, 0.7, 'note("c3").s("dco").warpdecay(2).k'],
  ['warpenv', 0.1, 0.7, 'note("c3").s("complex").warpdecay(2).k'],
  ['decay', 0.5, 3, 'note("c3").s("complex").k'],
  ['sustain', 0.1, 0.9, 'note("c3").s("modal").clip(1).decay(1).k'],
  ['sustain', 0.1, 0.9, 's("tone").clip(1).decay(1).k'],
  ['sustain', 0.1, 0.9, 's("tone").end(.25).decay(1).k'], // held for as long as it lasts, 2 seconds
  ['decay', 0.5, 3, 'note("c4").s("gm_flute").sustain(.1).k'],
  ['release', 2.5, 1, 'note("c4").s("gm_flute").k'],
  ['penv', 2, 12, 'note("c4").s("gm_flute").pdecay(2).k'],
  ['fmdecay', 0.5, 3, SAW + '.fm(2).k'],
  ['fmsustain', 0.1, 0.8, SAW + ".fm(2).fmdecay(1).fmenv('lin').k"],
  ['fmattack2', 0.01, 2.5, 'note("c3").s("supersaw").fm(2).fm2(1).k'],
]
const TIMES = [0.9, 1.4, 1.9, 2.6, 3.4] // seconds. The note is held for 2.

const withKnob = (rest: string, control: string, name: string, value: number) =>
  rest.replace(/\.k$/, `.${control}(knob('${name}', ${value}, -100, 10000))`)
const once = (code: string) =>
  code.replace(/note\("(c\d)"\)/, 'note("$1 ~!7").slow(8)').replace('s("tone")', 's("tone ~!7").slow(8)') +
  (/release\(|end\(/.test(code.replace(/lprelease|wtrelease/g, '')) ? '' : '.release(3)')

// Start notes until all of them play. Strudel drops a note whose sound is still loading, or that it is too
// late for. The next round of the pattern would then get mixed up with the rest of this one.
async function startTogether(strudel: Strudel, code: string, count: number) {
  await expect(async () => {
    await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
    await strudel.page.waitForTimeout(400) // for notes that were already scheduled
    await strudel.page.evaluate(() => ((globalThis as any).modulated = {}))
    await strudel.evaluate(code)
    await strudel.page.waitForFunction((count) => Object.keys((globalThis as any).modulated).length === count, count, {
      timeout: 1500,
      polling: 5,
    })
  }).toPass({ timeout: 20_000 })
}

const GROUPS = 10 // few notes at a time, since a slow computer drops those it can't start in time
for (let g = 0; g < GROUPS; g++) {
  const cases = CASES.filter((_, i) => i % GROUPS === g)
  test('an envelope follows its knobs: ' + cases.map(([c]) => c).join(' '), async ({ strudel }) => {
    await prepare(strudel)
    const code = cases
      .flatMap(([control, from, to, rest], i) =>
        [from, to, from].map((v, j) => `t${i}_${j}: ` + once(withKnob(rest, control, `k${i}_${j}`, v))),
      )
      .join('\n')
    await startTogether(strudel, code, cases.length * 3)
    const seen = await strudel.page.evaluate(
      async ({ times, moves }) => {
        const g = globalThis as any
        const context = g.getSuperdoughAudioController().audioContext as AudioContext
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
      { times: TIMES, moves: cases.map(([, , to], i) => [`k${i}_0`, to] as const) },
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
  const load = async () => {
    await prepare(strudel)
    // load the sample, or its first note is dropped. On an orbit of its own, because it rings on for a bit.
    await strudel.evaluate('warm: s("tone").clip(1).orbit(20)')
    await listen(() => strudel.peak(20, 200), { timeout: 8000 }).toBeGreaterThan(0.01)
    await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
  }
  await strudel.hold(code, { tracks: [...notes.keys()].flatMap((i) => [`t${i}_0`, `t${i}_1`]), prepare: load })
  await strudel.page.waitForTimeout(300)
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
  for (const [name, { controls }] of Object.entries(ENVELOPE_TARGETS))
    // pitch has a test of its own, and the envelopes of FM only differ in their number
    if (!/^penv|^fm[3-8]/.test(name))
      expect(
        tested.some((c) => controls.includes(c)),
        name,
      ).toBe(true)
})
