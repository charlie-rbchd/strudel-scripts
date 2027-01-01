import { readFileSync } from 'node:fs'
import { expect, listen, test } from './strudel'

test('strum starts the notes of a chord one after the other, in seconds', async ({ strudel }) => {
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    g.starts = []
    g.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...args)
        if (args[1].startsWith('resonator')) g.starts.push(args[2]!.processorOptions.start)
      }
    }
  })
  await strudel.evaluate('a: note("[c3,e3,g3]*2").strum("<.2 -.2>*2").s("string").cps(.5)')
  await strudel.page.waitForFunction(() => (globalThis as any).starts.length > 8)
  const starts: number[] = await strudel.page.evaluate(() =>
    (globalThis as any).starts.sort((a: number, b: number) => a - b),
  )
  const apart = starts.slice(1, 9).map((time, i) => time - starts[i])
  for (const gap of apart) expect(Math.min(Math.abs(gap - 0.1), Math.abs(gap - 0.8))).toBeLessThan(0.01)
  await strudel.expectAudible('a')
  expect(strudel.problems).toEqual([])
})

test('open takes the notes of any scale of Strudel', async ({ strudel }) => {
  const play = (scale: string, count: number) =>
    strudel.page.evaluate(
      ([scale, count]) => {
        const g = globalThis as any
        const line = g.n(g.mini('0 1 2 3 4 5 6 7')).scale(g.mini(scale))
        const show = (pat: any) =>
          pat
            .queryArc(0, 1)
            .map((hap: any) => hap.value.note)
            .join(' ')
        return count ? show(line.open(count)) : show(line)
      },
      [scale, count] as const,
    )
  expect(await play('C:minor', 3)).toBe('C3 Eb3 Eb3 G3 G3 G3 C4 C4')
  expect(await play('F#4:major', 2)).toBe('F#4 F#4 C#5 C#5 C#5 C#5 F#5 F#5')
  expect(await play('C:major:blues', 2)).toBe('C3 C3 C3 G3 G3 G3 C4 C4')
  for (const scale of ['C:minor', 'Bb2:minor:pentatonic', 'E:chromatic', 'Cb4:bebop:major'])
    expect(await play(scale, 12)).toBe(await play(scale, 0))
  await strudel.evaluate('a: n("0 .. 7").scale("C:minor").open(3).s("sine")')
  await strudel.expectAudible('a')
  expect(strudel.problems).toEqual([])
})

test('tie plays a note until the next one comes, and follows a knob', async ({ strudel }) => {
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    g.notes = []
    g.registerSound('spy', (_: number, value: any) => void g.notes.push([value.note, value.duration]))
  })
  await strudel.evaluate(`setcps(1)\na: n("0 .. 7").scale("C:minor").open(knob('a.open', 1, 1, 7)).tie().s("spy")`)
  const notes = () => strudel.page.evaluate(() => (globalThis as any).notes as [string, number][])
  await expect.poll(async () => (await notes()).length).toBeGreaterThanOrEqual(2)
  // half a cycle around each C, where one is an octave above the other
  for (const [note, duration] of (await notes()).slice(1)) {
    expect(note).toMatch(/^C[34]$/)
    expect(duration).toBeCloseTo(0.5, 2)
  }
  await strudel.mixer((m) => m.set('a.open', 7))
  await expect.poll(async () => new Set((await notes()).map(([note]) => note)).size).toBe(8)
  expect(strudel.problems).toEqual([])
})

test('trail plays the notes before each one, as many as a knob says', async ({ strudel }) => {
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    g.notes = []
    g.registerSound('spy', (time: number, value: any) => void g.notes.push([time, value.note, value.pan]))
  })
  await strudel.evaluate(
    `setcps(1)\na: note("c e g b").trail(knob('a.trail', 1, 1, 4), (x, i) => x.pan(i / 10)).s("spy")`,
  )
  // the notes that started last together, the newest first
  const last = () =>
    strudel.page.evaluate(() => {
      const notes = (globalThis as any).notes as [number, string, number][]
      const time = notes.at(-1)?.[0]
      return notes
        .filter(([start]) => start === time)
        .sort((a, b) => a[2] - b[2])
        .map(([, note]) => note)
        .join(' ')
    })
  await expect.poll(last).toMatch(/^[cegb]$/)
  await strudel.mixer((m) => m.set('a.trail', 3))
  await expect.poll(last).toMatch(/^(c b g|e c b|g e c|b g e)$/)
  expect(strudel.problems).toEqual([])
})

const read = (name: string) => readFileSync(new URL('../../' + name, import.meta.url), 'utf8')
const examplesIn = (text: string) => [...text.matchAll(/```js\n([^]*?)```/g)].map(([, code]) => code)

test('the examples of the manual play', async ({ strudel }) => {
  const examples = examplesIn(/\n## Patterns\n([^]*?)\n## /.exec(read('MANUAL.md'))![1])
  expect(examples).toHaveLength(13)
  await strudel.evaluate(examples.join('\n'))
  for (const track of [
    'guitar',
    'harp',
    'drift',
    'hold',
    'back',
    'tree',
    'paths',
    'wood',
    'uneven',
    'free',
    'bloom',
    'tide',
    'steps',
    'ebb',
    'pad',
    'choir',
    'canon',
    'thick',
    'swarm',
    'opens',
    'hides',
    'beat',
    'melody',
    'answers',
    'ping',
    'pong',
    'accents',
    'burble',
    'robot',
    'drone',
  ])
    await strudel.expectAudible(track)
})

test('the recipes play, each by itself', async ({ strudel }) => {
  test.slow()
  const recipes = examplesIn(read('RECIPES.md'))
  const tracks = [
    ['walk', 'cross'],
    ['touch'],
    ['kick', 'snare', 'hats'],
    ['kick', 'snare', 'high', 'low'],
    ['maze', 'folds'],
    ['krell'],
    ['twins'],
    ['plucks'],
    ['drone'],
    ['kick', 'snare', 'hats', 'bass', 'chords'], // the echo waits for a send
    ['tape'],
  ]
  expect(recipes).toHaveLength(tracks.length)
  for (const [i, recipe] of recipes.entries()) {
    await strudel.evaluate(recipe)
    for (const track of tracks[i]) await strudel.expectAudible(track)
  }
  expect(strudel.problems).toEqual([])
})

test('levelOf moves a control by how loud another track is, also while a note rings', async ({ strudel }) => {
  await strudel.hold(
    'drums: s("square*8").note("c3").gain(.8)\na: s("sawtooth").slow(64).note("c3").gain(levelOf("drums", .02, 1))',
    { tracks: ['a', 'drums'] },
  )
  const loud = async () => strudel.peak(await strudel.orbitOf('a'), 300)
  await listen(loud).toBeGreaterThan(0.1)
  await strudel.mixer((m) => m.mute('drums'))
  await listen(loud).toBeLessThan(0.05)
  await strudel.mixer((m) => m.unmute('drums'))
  await listen(loud).toBeGreaterThan(0.1)
})

test('levelOf lets go of a track that nothing follows anymore', async ({ strudel }) => {
  const ears = () => strudel.page.evaluate(() => [...globalThis.__ears!.values()].map(({ ears }) => ears.size))
  await strudel.evaluate('drums: s("square*8").note("c3")\na: s("sine*8").note("c3").gain(levelOf("drums"))')
  await expect.poll(ears).toEqual([1])
  await strudel.evaluate('drums: s("square*8").note("c3")')
  await expect.poll(ears, { timeout: 15_000 }).toEqual([])
})

test('trigBy plays the next note with each hit of another track, at once or on the grid', async ({ strudel }) => {
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    g.notes = []
    g.registerSound('spy', (time: number, { note, pan }: any) => void g.notes.push([time, note, pan]))
    // when the noise of the beat starts
    const { start } = AudioBufferSourceNode.prototype
    g.beats = []
    AudioBufferSourceNode.prototype.start = function (time = 0, ...rest) {
      if (time > 0) g.beats.push(time)
      return start.call(this, time, ...rest)
    }
  })
  await strudel.evaluate(`beat: s("white ~ ~ white ~ white ~ ~").decay(.05).sustain(0)
now: note("c [e ~] g").trigBy('beat').s("spy").pan(0)
later: note("c [e ~] g").trigBy('beat', 1/8).s("spy").pan(1)`)
  type Note = [time: number, note: string, pan: number]
  const read = () =>
    strudel.page.evaluate(() => {
      const { notes, beats } = globalThis as any
      return { notes: notes as Note[], beats: beats as number[] }
    })
  const row = async (pan: number) => (await read()).notes.filter((note) => note[2] === pan)
  await expect.poll(async () => (await row(1)).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(6)
  const { beats } = await read()
  const after = (time: number) => time - Math.max(...beats.filter((beat) => beat < time - 0.001))
  const [now, later] = [await row(0), await row(1)]
  for (const notes of [now, later])
    expect(
      notes
        .slice(0, 6)
        .map(([, note]) => note)
        .join(' '),
    ).toBe('c e g c e g')
  for (const [time] of now) expect(after(time)).toBeLessThan(0.08) // a busy computer takes longer
  for (const [time] of later) expect(after(time)).toBeCloseTo(0.25, 2)

  await strudel.mixer((m) => m.mute('beat'))
  await strudel.page.waitForTimeout(500)
  const { length } = (await read()).notes
  await strudel.page.waitForTimeout(1500)
  expect((await read()).notes).toHaveLength(length)
  expect(strudel.problems).toEqual([])
})

test('trigBy only hears hits above its threshold, which a knob moves', async ({ strudel }) => {
  await strudel.page.evaluate(() => {
    const g = globalThis as any
    g.notes = []
    g.registerSound('spy', (_: number, { note }: any) => void g.notes.push(note))
  })
  await strudel.evaluate(`setcps(1)
beat: s("white*4").decay(.05).sustain(0).gain("1 .4")
all: note("c").trigBy('beat').s("spy")
loud: note("e").trigBy('beat', 0, knob('loud.level', -20, -40, 0)).s("spy")`)
  // how many of each in 3 cycles
  const counts = async () => {
    await strudel.page.waitForTimeout(500)
    await strudel.page.evaluate(() => ((globalThis as any).notes.length = 0))
    await strudel.page.waitForTimeout(3000)
    const notes: string[] = await strudel.page.evaluate(() => (globalThis as any).notes)
    return ['c', 'e'].map((name) => Math.round(notes.filter((note) => note === name).length / 2))
  }
  expect(await counts()).toEqual([6, 3])
  await strudel.mixer((m) => m.set('loud.level', -40))
  expect(await counts()).toEqual([6, 6])
  expect(strudel.problems).toEqual([])
})

test('played() holds the notes that you play on the letters, and nothing is typed', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate(
    'lead: played().s("sawtooth").release(.1).add(note("0,7"))\nbeat: s("square*4").decay(.02).sustain(0).gain(.4)',
  )
  await strudel.expectAudible('beat')
  await page.locator('.cm-content').click()
  const code = await strudel.code()
  await strudel.alt('KeyJ')
  await expect(strudel.dock()).toContainText('keys c4')
  await page.keyboard.down('a')
  await strudel.expectAudible('lead')
  await page.waitForTimeout(1500)
  await strudel.expectAudible('lead')
  await page.keyboard.up('a')
  await strudel.expectSilent('lead')
  await page.keyboard.press('x')
  await expect(strudel.dock()).toContainText('keys c5')
  await page.keyboard.press('q') // plays nothing
  expect(await strudel.code()).toBe(code)
  await strudel.alt('KeyJ')
  await page.keyboard.press('a')
  expect(await strudel.code()).not.toBe(code)
  expect(strudel.problems).toEqual([])
})
