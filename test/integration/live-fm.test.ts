import { prepare } from './sounds'
import { expect, test } from './strudel'

// FM is made of several nodes that have to change together, so compare what is heard: a note whose knob is
// moved while it rings, one that started with the new value, and one that keeps the old one.
// Not the amounts of a modulator of another one: changing those shifts the phase of the other for good, so
// the notes sound a bit different with the same settings. live-targets.test.ts compares their settings.
// For the same reason, the ratios are odd: it keeps partials from overlapping.
const SINE = 'note("c5").s("sine").fmh(1.37)'
const CASES: [string, number, number, string][] = [
  ['fmi', 0.5, 3, SINE + '.fm2(1).fmh2(.71).k'],
  ['fmi20', 0.5, 3, SINE + '.fm(1).fmh2(.71).k'],
  ['fmh', 1.37, 2.61, SINE + '.fm(2).k'],
  ['fmh2', 0.71, 1.83, SINE + '.fm(2).fm2(1).k'],
  ['note', 72, 79, SINE + '.fm(2).fm2(1).fmh2(.71).k'],
  ['freq', 523, 987, SINE + '.fm(2).fm20(1).fmh2(.71).k'],
  ['octave', 0, 1, SINE + '.fm(2).k'],
  ['fmi', 0, 2, 'note("c5").s("wt_test").fmh(1.37).k'],
  ['note', 72, 79, 'note("c5").s("wt_test").fmh(1.37).fm(2).k'],
]

const GROUPS = 5
for (let g = 0; g < GROUPS; g++) {
  const cases = CASES.filter((_, i) => i % GROUPS === g)
  test('FM follows its knobs: ' + cases.map(([c]) => c).join(' '), async ({ strudel }) => {
    const problems: string[] = []
    strudel.page.on('console', (msg) => {
      if (/Could not|not found|failed|superdough.*error/i.test(msg.text())) problems.push(msg.text())
    })
    const tracks = cases.flatMap(([control, from, to, rest], i) =>
      [from, to, from].map((v, j) => {
        const knob = `.${control}(knob('k${i}_${j}', ${v}, -100, 10000))`
        return `t${i}_${j}: ${rest.replace(/\.k$/, knob)}.sustain(1).clip(1).slow(32).orbit(${20 + i * 3 + j})`
      }),
    )
    // again from the start when a note is missing: Strudel drops those it can't start in time
    await expect(async () => {
      await strudel.reload()
      await prepare(strudel)
      await strudel.evaluate('warm: s("wt_test").clip(.5)') // load it
      await strudel.page.waitForTimeout(1200)
      await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
      await strudel.evaluate(tracks.join('\n'))
      await strudel.page.waitForTimeout(500)
      for (const n of tracks.keys()) expect(await strudel.peak(20 + n, 100)).toBeGreaterThan(0.01)
    }).toPass({ timeout: 25_000 })
    const distances = await strudel.page.evaluate(
      async (moves) => {
        const { mixer, getSuperdoughAudioController } = globalThis as any
        const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
        moves.forEach((to, i) => mixer.set(`k${i}_0`, to))
        await wait(200)
        const { nodes, audioContext } = getSuperdoughAudioController()
        const analysers = moves.flatMap((_, i) =>
          [0, 1, 2].map((j) => {
            const analyser: AnalyserNode = audioContext.createAnalyser()
            analyser.fftSize = 32768
            nodes[20 + i * 3 + j].output.connect(analyser)
            return analyser
          }),
        )
        await wait(1000)
        const spectra = analysers.map((analyser) => {
          const db = new Float32Array(analyser.frequencyBinCount)
          analyser.getFloatFrequencyData(db)
          return db.map((v) => 10 ** (v / 20))
        })
        const distance = (a: Float32Array, b: Float32Array) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0)
        return moves.map((_, i) => {
          const [moved, fresh, old] = spectra.slice(i * 3, i * 3 + 3)
          return distance(moved, fresh) / distance(old, fresh)
        })
      },
      cases.map(([, , to]) => to),
    )
    cases.forEach(([control, from, to, rest], i) => {
      expect.soft(distances[i], `${control} ${from} -> ${to} ${rest}`).toBeLessThan(0.05)
    })
    expect(problems).toEqual([])
  })
}
