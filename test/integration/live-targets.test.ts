import { NOTE_TARGETS, orbitTargets } from '../../src/mixer/live-targets'
import { prepare } from './sounds'
import { expect, type Strudel, test } from './strudel'

// Every control a knob can change on a ringing note: [control, from, to, the rest of the note].
// `k` in the rest is the control with the knob.
const SAW = 'note("c3").s("sawtooth")'
const CASES: [string, number, number, string?][] = [
  ['gain', 0.3, 0.9, SAW + '.velocity(.5).k'],
  ['velocity', 0.3, 0.9, SAW + '.gain(.5).k'],
  ['postgain', 0.3, 0.9],
  ['pan', 0.1, 0.8],
  ['room', 0.2, 2],
  ['delay', 0.2, 0.7],
  ['cutoff', 3000, 200],
  ['cutoff', 3000, 200, SAW + ".ftype('ladder').k"],
  ['resonance', 1, 15, SAW + '.lpf(800).k'],
  ['resonance', 1, 15, SAW + ".lpf(800).ftype('ladder').k"],
  ['lprate', 1, 7, SAW + '.lpf(800).k'],
  ['lpsync', 1, 7, SAW + '.lpf(800).k'],
  ['lpdepth', 0.2, 0.9, SAW + '.lpf(800).lprate(2).k'],
  ['lpdepthfrequency', 100, 500, SAW + '.lpf(800).k'],
  ['lpskew', 0.2, 0.7, SAW + '.lpf(800).lprate(2).k'],
  ['lpdc', -0.5, 0.2, SAW + '.lpf(800).lprate(2).k'],
  ['hcutoff', 100, 2000],
  ['hresonance', 1, 15, SAW + '.hpf(800).k'],
  ['hprate', 1, 7, SAW + '.hpf(800).k'],
  ['hpsync', 1, 7, SAW + '.hpf(800).k'],
  ['hpdepth', 0.2, 0.9, SAW + '.hpf(800).hprate(2).k'],
  ['hpdepthfrequency', 100, 500, SAW + '.hpf(800).k'],
  ['hpskew', 0.2, 0.7, SAW + '.hpf(800).hprate(2).k'],
  ['hpdc', -0.5, 0.2, SAW + '.hpf(800).hprate(2).k'],
  ['bandf', 100, 2000],
  ['bandq', 1, 15, SAW + '.bpf(800).k'],
  ['bprate', 1, 7, SAW + '.bpf(800).k'],
  ['bpsync', 1, 7, SAW + '.bpf(800).k'],
  ['bpdepth', 0.2, 0.9, SAW + '.bpf(800).bprate(2).k'],
  ['bpdepthfrequency', 100, 500, SAW + '.bpf(800).k'],
  ['bpskew', 0.2, 0.7, SAW + '.bpf(800).bprate(2).k'],
  ['bpdc', -0.5, 0.2, SAW + '.bpf(800).bprate(2).k'],
  // effects that a note at 0 wouldn't have
  ['room', 0, 1],
  ['delay', 0, 0.7],
  ['vib', 0, 6],
  ['fmi', 0, 4],
  ['lpdepth', 0, 0.8, SAW + '.lpf(800).lprate(2).k'],
  ['lpdepthfrequency', 0, 400, SAW + '.lpf(800).k'],
  ['hpdepth', 0, 0.8, SAW + '.hpf(800).hprate(2).k'],
  // with more modulators after it, or in a matrix
  ['fmi', 1, 6, SAW + '.fm2(1).k'],
  ['fmi2', 1, 6, SAW + '.fm(1).fm3(2).fm20(3).k'],
  ['fmi2', 0, 6, SAW + '.fm(1).k'],
  ['fmi31', 1, 6, SAW + '.fm(1).fm2(2).fm3(3).k'],
  ['stretch', 0.5, 1.5],
  ['coarse', 2, 12],
  ['crush', 12, 3],
  ['shape', 0.1, 0.8],
  ['distort', 0.5, 4],
  ['distortvol', 0.9, 0.3, SAW + '.distort(2).k'],
  ['compressor', -10, -40],
  ['compressorRatio', 4, 15, SAW + '.compressor(-20).k'],
  ['compressorKnee', 5, 30, SAW + '.compressor(-20).k'],
  ['compressorAttack', 0.01, 0.4, SAW + '.compressor(-20).k'],
  ['compressorRelease', 0.05, 0.6, SAW + '.compressor(-20).k'],
  ['tremolo', 2, 9],
  ['tremolosync', 2, 8],
  ['tremoloskew', 0.2, 0.7, SAW + '.tremolo(4).k'],
  ['phaserrate', 1, 6],
  ['phasercenter', 500, 3000, SAW + '.phaser(2).k'],
  ['phasersweep', 500, 4000, SAW + '.phaser(2).k'],
  ['phaserdepth', 0.2, 0.7, SAW + '.phaser(2).k'],
  ['note', 48, 55, 's("sawtooth").octave(1).k'],
  ['note', 48, 55, 's("supersaw").k'],
  ['note', 36, 43, 's("tone").k'],
  ['freq', 200, 330, 's("sine").k'],
  ['freq', 200, 330, 's("tone").k'],
  ['note', 60, 67, 's("gm_flute").k'],
  ['freq', 200, 330, 's("gm_flute").k'],
  ['octave', 0, 1.5, SAW + '.k'],
  ['speed', 0.5, 1.5, 's("tone").k'],
  ['vib', 2, 9],
  ['vib', 2, 9, 's("tone").k'],
  ['vib', 0, 6, 's("gm_flute").k'],
  ['vibmod', 0.5, 3, 's("gm_flute").vib(4).k'],
  ['gain', 0.3, 0.9, 's("gm_flute").k'],
  ['cutoff', 3000, 200, 's("gm_flute").k'],
  ['vibmod', 0.5, 3, SAW + '.vib(4).k'],
  ['detune', 0.1, 0.8, 'note("c3").s("supersaw").k'],
  ['spread', 0.1, 0.8, 'note("c3").s("supersaw").k'],
  ['pw', 0.2, 0.7, 'note("c3").s("pulse").k'],
  ['pwrate', 1, 7, 'note("c3").s("pulse").pwsweep(.2).k'],
  ['pwsweep', 0.1, 0.6, 'note("c3").s("pulse").k'],
  ['pwsweep', 0, 0.6, 'note("c3").s("pulse").pwrate(5).k'],
  ['wtdepth', 0.1, 0.6, 'note("c3").s("wt_test").wtrate(5).k'],
  ['warpdepth', 0, 0.6, 'note("c3").s("wt_test").warprate(5).k'],
  ['dcoramp', 0.2, 0.9, 'note("c3").s("dco").k'],
  ['dcopulse', 0, 0.7, 'note("c3").s("dco").k'],
  ['dcosub', 0, 0.7, 'note("c3").s("dco").k'],
  ['pw', 0.2, 0.7, 'note("c3").s("dco").k'],
  ['pwsweep', 0, 0.6, 'note("c3").s("dco").pwrate(5).k'],
  ['pwrate', 1, 7, 'note("c3").s("dco").k'],
  ['warp', 0, 0.6, 'note("c3").s("dco").k'],
  ['warprate', 1, 7, 'note("c3").s("dco").k'],
  ['warpdepth', 0, 0.6, 'note("c3").s("dco").warprate(5).k'],
  ['note', 48, 55, 's("dco").k'],
  ['vib', 0, 6, 'note("c3").s("dco").k'],
  ['fmi', 0, 4, 'note("c3").s("dco").k'],
  ['warp', 0, 0.6, 'note("c3").s("complex").k'],
  ['foldbias', 0, 0.6, 'note("c3").s("complex").warp(.5).k'],
  ['foldwidth', 0, 0.6, 'note("c3").s("complex").warp(.5).k'],
  ['cross', 0, 0.6, 'note("c3").s("complex").k'],
  ['crossratio', 1, 3.5, 'note("c3").s("complex").cross(.5).k'],
  ['crossback', 0, 0.6, 'note("c3").s("complex").cross(.5).k'],
  ['crossfold', 0, 0.6, 'note("c3").s("complex").warp(.3).k'],
  ['complexsub', 0, 0.6, 'note("c3").s("complex").k'],
  ['selfmod', 0, 0.6, 'note("c3").s("complex").k'],
  ['fmi', 0, 4, 'note("c3").s("complex").k'],
  ['structure', 0.2, 0.9, 'note("c3").s("modal").k'],
  ['brightness', 0.2, 0.9, 'note("c3").s("string").damping(1).k'],
  ['damping', 0.7, 0.95, 'note("c3").s("string").k'],
  ['position', 0.2, 0.5, 'note("c3").s("sympathetic").k'],
  ['note', 48, 55, 's("string").damping(1).k'],
  ['vib', 0, 6, 'note("c3").s("modal").damping(1).k'],
  ['wtdc', 0.1, 0.4, 'note("c3").s("wt_test").wtrate(5).k'],
  ['warpdc', 0.1, 0.4, 'note("c3").s("wt_test").warprate(5).k'],
  ['wt', 0.1, 0.8, 'note("c3").s("wt_test").k'],
  ['wtrate', 1, 7, 'note("c3").s("wt_test").k'],
  ['wtsync', 1, 7, 'note("c3").s("wt_test").k'],
  ['wtskew', 0.2, 0.7, 'note("c3").s("wt_test").wtrate(2).k'],
  ['warp', 0.1, 0.8, 'note("c3").s("wt_test").k'],
  ['warprate', 1, 7, 'note("c3").s("wt_test").k'],
  ['warpsync', 1, 7, 'note("c3").s("wt_test").k'],
  ['warpskew', 0.2, 0.7, 'note("c3").s("wt_test").warprate(2).k'],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((i): [string, number, number, string] => [
    'fmi' + (i > 1 ? i : ''),
    1,
    6,
    SAW + [...Array(i - 1).keys()].map((j) => `.fm${j + 1}(1)`).join('') + '.k',
  ]),
]

const SEMITONES: Record<string, (from: number, to: number) => number> = {
  note: (from, to) => to - from,
  freq: (from, to) => 12 * Math.log2(to / from),
  speed: (from, to) => 12 * Math.log2(to / from),
}

// the parameters that knobs are connected to, with what is added to them
const modulated = (strudel: Strudel, names: string[]) =>
  strudel.page.evaluate(async (names) => {
    const all = names.map((name) => (globalThis as any).modulated[name] as { by: GainNode; param: AudioParam })
    const analysers = all.map((m) => {
      const analyser = m?.by.context.createAnalyser()
      if (analyser) m.by.connect(analyser)
      return analyser
    })
    await new Promise((resolve) => setTimeout(resolve, 150))
    return all.map((m, i) => {
      if (!m) return NaN
      const added = new Float32Array(analysers[i].fftSize)
      analysers[i].getFloatTimeDomainData(added)
      m.by.disconnect(analysers[i])
      return m.param.value + added.at(-1)!
    })
  }, names)
// Strudel drops notes that it gets to too late, which happens on a slow computer such as a CI runner. So then play
// them again. Those that are still missing after that are reported one by one.
async function start(strudel: Strudel, code: string, names: string[]) {
  for (let i = 0; i < 3; i++) {
    await strudel.page.evaluate(() => {
      const g = globalThis as any
      g.strudelMirror.stop()
      g.modulated = {}
    })
    await strudel.evaluate(code)
    const complete = await strudel.page
      .waitForFunction((names) => names.every((n) => (globalThis as any).modulated[n]), names, { timeout: 6000 })
      .catch(() => null)
    if (complete) return
  }
}

test('every control is tested', () => {
  const others = Object.keys(NOTE_TARGETS).filter((control) => !/^fmh|^fmi\d\d/.test(control)) // see live-fm.test.ts
  expect(CASES.map(([control]) => control)).toEqual(expect.arrayContaining(others))
})

const GROUPS = 8 // more notes at a time are too many for a slow computer
for (let g = 0; g < GROUPS; g++) {
  const cases = CASES.filter((_, i) => i % GROUPS === g)
  test(
    'a knob on a ringing note sets the value of a new one: ' + cases.map(([c]) => c).join(' '),
    async ({ strudel }) => {
      test.setTimeout(90_000)
      const errors: string[] = []
      strudel.page.on('console', (msg) => {
        const text = msg.text()
        if (/sounds in the past|still loading/.test(text)) return // see start()
        if (/superdough|Could not|not found|failed/.test(text) && !/ (loaded|ready) /.test(text)) errors.push(text)
      })
      await prepare(strudel)
      const code = (prefix: string, pick: 1 | 2) =>
        cases
          .map(([control, ...c], i) => {
            const knob = `.${control}(knob('${prefix}${i}', ${c[pick - 1]}, -100, 10000))`
            return (
              `t${i}: ` +
              ((c[2] as string) ?? SAW + '.k').replace(/\.k$/, knob) +
              `.clip(1).slow(16).late(${1 + i / 16})`
            ) // not all at once, and once the scheduler is up to speed
          })
          .join('\n')
      const from = cases.map((_, i) => 'from' + i)
      const to = cases.map((_, i) => 'to' + i)
      await start(strudel, code('from', 1), from) // the sample is loaded by the first note
      await start(strudel, code('from', 1), from)
      const before = await modulated(strudel, from)
      await strudel.page.evaluate(
        (values) => values.forEach((v, i) => (globalThis as any).mixer.set('from' + i, v)),
        cases.map(([, , v]) => v),
      )
      await strudel.page.waitForTimeout(150)
      const ringing = await modulated(strudel, from)
      await start(strudel, code('to', 2), to)
      const fresh = await modulated(strudel, to)
      cases.forEach(([control, a, b, rest = ''], i) => {
        // a sample starts at the right speed, and is only detuned after that
        const semitones = /tone|gm_/.test(rest) && SEMITONES[control]?.(a, b)
        const expected = semitones ? semitones * 100 : fresh[i]
        const what = `${control} ${rest}: ${before[i]} -> ${ringing[i]}, new note ${expected}`
        expect.soft(Math.abs(expected - before[i]), what).toBeGreaterThan(0)
        expect.soft(Math.abs(ringing[i] - expected), what).toBeLessThan(Math.abs(expected - before[i]) * 0.01)
      })
      expect(errors).toEqual([])
    },
  )
}

test('settings of the orbit follow the knob, also with overlapping notes', async ({ strudel }) => {
  const value = (control: string) =>
    strudel.page.evaluate((control) => {
      const { djfNode, delayNode } = (globalThis as any).getSuperdoughAudioController().nodes[
        (globalThis as any).mixer.diag().orbitOf.a
      ]
      const param = { djf: djfNode?.parameters.get('value'), delayfeedback: delayNode?.feedback }[control]
      return (param ?? delayNode.delayTime).value as number
    }, control)
  for (const [control, from, to, expected] of [
    ['djf', 0.5, 0.2, 0.2],
    ['delaytime', 0.2, 0.6, 0.6],
    ['delaysync', 0.1, 0.3, 0.6], // at half a cycle per second
    ['delayfeedback', 0.2, 0.7, 0.7],
  ] as const) {
    await strudel.page.evaluate(() => (globalThis as any).strudelMirror.stop())
    await strudel.evaluate(
      `a: note("c3,e3,g3").s("sine").clip(1).slow(8).delay(.3).${control}(knob('k', ${from}, 0, 1))`,
    )
    await strudel.expectAudible('a')
    await strudel.mixer(new Function('m', `m.set('k', ${to})`) as any)
    await expect.poll(() => value(control), { message: control }).toBeCloseTo(expected, 2)
  }
  expect(Object.keys(orbitTargets())).toHaveLength(4) // those of the live input are in live-input.test.ts
})
