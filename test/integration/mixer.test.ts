import { AUDIBLE, expect, SILENT, test, listen } from './strudel'

// a note without gaps, so silence can only come from the mixer
const drone = (name: string, rest = '') => `${name}: note("c3").s("sine").clip(1)${rest}`
const drones = (...names: string[]) => names.map((n) => drone(n)).join('\n')

test('finds everything it needs in Strudel', async ({ strudel }) => {
  await strudel.evaluate(drones('a'))
  const { userPatterns: _, ...found } = await strudel.mixer((m) => m.check()) // only there once a pattern was saved
  expect(Object.values(found)).not.toContain(false)
  await expect(strudel.cells()).toHaveText([/1 a/])
})

test('a shared link, prebake and pattern in one, keeps its mini-notation', async ({ strudel }) => {
  const prebake = await strudel.page.evaluate(() => localStorage.getItem('strudel-settingsprebakeScript'))
  await strudel.evaluate(prebake + '\n' + 'a: s("sine*4")')
  await expect(strudel.overlay()).toHaveCount(1)
  await strudel.expectAudible('a')
})

test('mutes and solos what you hear, from the keyboard', async ({ strudel }) => {
  const code = drones('a', 'b')
  await strudel.evaluate(code)
  await strudel.expectAudible('a')
  await strudel.expectAudible('b')
  await strudel.alt('Digit1')
  await strudel.expectSilent('a')
  await strudel.expectAudible('b')
  await strudel.alt('Digit1')
  await strudel.alt('Shift', 'Digit1')
  await strudel.expectAudible('a')
  await strudel.expectSilent('b')
  expect(await strudel.code()).toBe(code) // the editor had focus, but got none of the keys
})

test('a track can be muted during its very first note', async ({ strudel }) => {
  await strudel.hold(drone('a', '.slow(8)'))
  await strudel.mixer((m) => m.mute('a'))
  await strudel.expectSilent('a')
})

for (const effect of ['.room(1).size(8)', '.delay(0.8).delaytime(0.3).delayfeedback(0.9)'])
  test('a muted track keeps the tail of ' + effect, async ({ strudel }) => {
    // the effect comes in on an orbit that already plays
    await strudel.evaluate(drone('a'))
    await strudel.expectAudible('a')
    await strudel.evaluate(drone('a', effect))
    await strudel.page.waitForTimeout(2500)
    await strudel.mixer((m) => m.mute('a'))
    await strudel.page.waitForTimeout(300) // the dry sound is gone after a few ms
    expect(await strudel.peak(await strudel.orbitOf('a'), 200)).toBeGreaterThan(SILENT * 10)
  })

test('a muted track stays silent when it is deleted', async ({ strudel }) => {
  await strudel.evaluate('setcps(2)\n' + drones('a', 'b'))
  await strudel.expectAudible('b')
  // a note of 8 cycles, 4 seconds, so it is still ringing when the track goes
  await strudel.evaluate('setcps(2)\n' + drones('a') + '\n' + drone('b', '.slow(8)'))
  await strudel.waitForCycle(0.2, 1, 8)
  await strudel.expectAudible('b')
  await strudel.mixer((m) => m.mute('b'))
  await strudel.expectSilent('b')
  const listening = strudel.peak(await strudel.orbitOf('b'), 1000) // from before the evaluation until well after
  await strudel.evaluate('setcps(2)\n' + drones('a'))
  expect(await listening).toBeLessThan(SILENT)
  await strudel.expectAudible('a')
})

test('deleting a soloed track brings the others back', async ({ strudel }) => {
  await strudel.evaluate(drones('a', 'b'))
  await strudel.mixer((m) => m.solo('b'))
  await strudel.expectSilent('a')
  await strudel.evaluate(drones('a'))
  await strudel.expectAudible('a')
})

test('a muted track stays silent when the prebake is evaluated again', async ({ strudel }) => {
  await strudel.evaluate(drones('a', 'b'))
  await strudel.mixer((m) => m.mute('a'))
  await strudel.expectSilent('a')
  const listening = strudel.peak(await strudel.orbitOf('a'), 1000)
  await strudel.evaluatePrebake()
  expect(await listening).toBeLessThan(SILENT)
  await expect(strudel.overlay()).toHaveCount(1)
  await strudel.expectAudible('b')
})

test('holding the fill key plays the fill', async ({ strudel }) => {
  await strudel.evaluate('setcps(2)\na: s("sine*4").gain(0).fill(s("sine*4"))')
  await strudel.expectSilent('a')
  await strudel.page.keyboard.down('Alt')
  await strudel.page.keyboard.down('KeyF')
  await strudel.expectAudible('a')
  await strudel.page.keyboard.up('KeyF')
  await strudel.page.keyboard.up('Alt')
  await strudel.expectSilent('a')
})

test('a fill can be made from the track', async ({ strudel }) => {
  await strudel.evaluate('setcps(2)\na: s("sine*4").gain(0).fill(x => x.ply("<2 3>").gain(1))')
  await strudel.expectSilent('a')
  await strudel.page.keyboard.down('Alt')
  await strudel.page.keyboard.down('KeyF')
  await strudel.expectAudible('a')
  await strudel.page.keyboard.up('KeyF')
  await strudel.page.keyboard.up('Alt')
  await strudel.expectSilent('a')
})

test('perFill moves on after each fill', async ({ strudel }) => {
  // silent until the first fill is over, and again after the second
  await strudel.evaluate('setcps(2)\na: s("sine*4").gain("<0 1>".perFill())')
  await strudel.expectSilent('a')
  await strudel.alt('KeyF')
  await strudel.expectAudible('a')
  await strudel.alt('KeyF')
  await strudel.expectSilent('a')
})

test('a fill can start in the first cycles', async ({ strudel }) => {
  await strudel.evaluate('a: s("sine*8").gain(0).fill(s("sine*8"))')
  await strudel.page.keyboard.down('Alt')
  await strudel.page.keyboard.down('KeyF')
  await strudel.expectAudible('a', 4000) // cycle 1 starts after 2 seconds
  await strudel.page.keyboard.up('KeyF')
  await strudel.page.keyboard.up('Alt')
})

test('dragging a knob changes the sound', async ({ strudel }) => {
  await strudel.evaluate(`a: s("sine*8").gain(knob('a.gain', 0, 0, 1))`)
  await strudel.expectSilent('a')
  const dial = (await strudel.overlay().locator('[data-r=dial]').boundingBox())!
  const x = dial.x + dial.width / 2
  const y = dial.y + dial.height / 2
  await strudel.page.mouse.move(x, y)
  await strudel.page.mouse.down()
  await strudel.page.mouse.move(x, y - 160, { steps: 4 })
  await strudel.page.mouse.up()
  await expect(strudel.overlay().locator('[data-r=val]')).toHaveText('1')
  await strudel.expectAudible('a')
})

test('the editor keeps its shortcuts after a click on a knob', async ({ strudel }) => {
  const started = () => strudel.page.evaluate(() => (globalThis as any).strudelMirror.repl.scheduler.started as boolean)
  await strudel.evaluate(`a: s("sine").gain(knob('a.gain', 0.5, 0, 1))`)
  await strudel.page.locator('.cm-content').focus()
  await strudel.overlay().locator('[data-r=dial]').click()
  await strudel.page.keyboard.press('Control+.')
  await expect.poll(started).toBe(false)
  await strudel.overlay().locator('[data-r=dial]').click()
  await strudel.page.keyboard.press('Control+Enter')
  await expect.poll(started).toBe(true)
})

test('a knob lets go when its dial moved while you dragged it', async ({ strudel }) => {
  const code = (...names: string[]) => names.map((n) => `${n}: s("sine").gain(knob('${n}.gain', 0.5, 0, 1))`).join('\n')
  const { mouse } = strudel.page
  const values = strudel.overlay().locator('[data-r=val]')
  const center = async (n: number) => {
    const dial = (await strudel.overlay().locator('[data-r=dial]').nth(n).boundingBox())!
    return [dial.x + dial.width / 2, dial.y + dial.height / 2] as const
  }
  await strudel.evaluate(code('a', 'b'))
  const [x, y] = await center(0)
  await mouse.move(x, y)
  await mouse.down()
  await mouse.move(x, y - 15)
  await strudel.evaluate(code('c', 'a', 'b'))
  await expect(values).toHaveText(['0.5', '0.6', '0.5'])
  await mouse.move(x - 200, y - 200)
  await mouse.up()
  for (const n of [0, 1, 2]) {
    const [x, y] = await center(n)
    await mouse.move(x, y + 12)
    await mouse.move(x, y - 12)
  }
  await strudel.page.waitForTimeout(100) // for the overlay to redraw
  await expect(values).toHaveText(['0.5', '0.6', '0.5'])
})

for (const [error, breakIt] of [
  ['a syntax error', (code: string) => code + '\nc: note('],
  ['an error halfway', (code: string) => code.replace('\n', '\nnope()\n')],
] as const)
  test(`${error} leaves the knobs and tracks alone`, async ({ strudel }) => {
    const code = ['a', 'b'].map((n) => drone(n, `.gain(knob('${n}.gain', 0.5, 0, 1))`)).join('\n')
    await strudel.evaluate(code)
    await strudel.mixer((m) => m.set('b.gain', 0.8))
    await strudel.evaluate(breakIt(code))
    await expect(strudel.overlay().locator('[data-r=val]')).toHaveText(['0.5', '0.8'])
    await strudel.expectAudible('b') // the previous code still plays
    await strudel.alt('Digit2')
    await strudel.expectSilent('b')
    await strudel.evaluate(code)
    await expect(strudel.overlay().locator('[data-r=val]')).toHaveText(['0.5', '0.8'])
  })

test('the last row of tracks is completed, and lines up', async ({ strudel }) => {
  await strudel.evaluate(drones(...Array.from({ length: 10 }, (_, i) => 't' + (i + 1))))
  await expect(strudel.cells()).toHaveCount(18)
  const boxes = await Promise.all((await strudel.cells().all()).map((cell) => cell.boundingBox()))
  for (let i = 0; i < 9; i++) {
    expect(boxes[i + 9]!.x).toBe(boxes[i]!.x)
    expect(boxes[i + 9]!.width).toBe(boxes[i]!.width)
    expect(boxes[i + 9]!.height).toBe(boxes[9]!.height)
  }
})

test('scenes survive a page reload', async ({ strudel }) => {
  await strudel.evaluate(drones('a', 'b'))
  await strudel.alt('Digit2')
  await strudel.alt('KeyQ', 'Shift', 'Digit3')
  await strudel.reload()
  await strudel.evaluate(drones('a', 'b'))
  await strudel.alt('Digit2') // it was still muted
  await strudel.expectAudible('b')
  await strudel.alt('KeyQ', 'Digit3')
  await strudel.expectSilent('b')
  expect(await strudel.peak(await strudel.orbitOf('a'))).toBeGreaterThan(AUDIBLE)
})

test('mutes a ringing note on the orbit all() gives it', async ({ strudel }) => {
  await strudel.evaluate('a: note("c3").s("sine").clip(1).slow(4)\nall((x) => x.orbit(3))')
  await listen(() => strudel.peak(3, 200)).toBeGreaterThan(AUDIBLE)
  await strudel.alt('Digit1')
  await listen(() => strudel.peak(3, 200)).toBeLessThan(SILENT)
  await strudel.alt('Digit1') // the note is still there
  await listen(() => strudel.peak(3, 200)).toBeGreaterThan(AUDIBLE)
})

test('soloing a track that plays a bus keeps what feeds it', async ({ strudel }) => {
  await strudel.evaluate('a: note("c3").s("sine").clip(1).bus(1).dry(0)\nb: s("bus").n(1).clip(1)')
  await strudel.expectAudible('b')
  await strudel.mixer((m) => m.solo('b'))
  await strudel.page.waitForTimeout(300)
  await strudel.expectAudible('b')
  await strudel.mixer((m) => m.unsolo('b'))
  await strudel.mixer((m) => m.mute('b'))
  await strudel.expectSilent('b')
})

test('mutes a track that shares its orbit from its next note', async ({ strudel }) => {
  await strudel.evaluate(
    'a: note("c3*8").s("sawtooth").gain(.9)\nb: note("c5").s("sine").clip(1).gain(.4)\nall((x) => x.orbit(3))',
  )
  await listen(() => strudel.peak(3, 300)).toBeGreaterThan(0.1)
  await strudel.alt('Digit1')
  await listen(() => strudel.peak(3, 300)).toBeLessThan(0.06)
  expect(await strudel.peak(3, 600)).toBeGreaterThan(AUDIBLE) // b goes on
  await strudel.alt('Digit1')
  await listen(() => strudel.peak(3, 300)).toBeGreaterThan(0.1)
})

test('holds a scene in momentary mode, also for a note that rings', async ({ strudel }) => {
  const code = `a: note("c3").s("sine").clip(1).slow(16).gain(knob('g', 0.8, 0, 1))
b: note("c4").s("sine").clip(1).slow(16)`
  await strudel.hold(code, { tracks: ['a', 'b'] })
  await strudel.mixer((m) => {
    m.mute('b')
    m.set('g', 0)
    m.storeScene(2)
    m.unmute('b')
    m.set('g', 0.8)
    m.storeScene(1)
    m.setMode('momentary')
  })
  await strudel.expectAudible('b')
  await strudel.page.keyboard.down('Alt')
  await strudel.page.keyboard.down('KeyQ')
  await strudel.page.keyboard.down('Digit2')
  await strudel.expectSilent('a')
  await strudel.expectSilent('b')
  await strudel.page.keyboard.up('Digit2')
  await strudel.expectAudible('a')
  await strudel.expectAudible('b')
})

test('prepares changes that land together, also in momentary mode', async ({ strudel }) => {
  const { keyboard } = strudel.page
  const code = drones(...Array.from({ length: 11 }, (_, i) => 't' + (i + 1)))
  await strudel.evaluate(code)
  await strudel.alt('Tab')
  await expect(strudel.overlay()).toContainText('-- MOMENTARY --')
  await keyboard.down('Alt')
  await keyboard.press('KeyP')
  await expect(strudel.overlay()).toContainText('PREPARE')
  await keyboard.press('Digit1')
  await keyboard.down('KeyT')
  await keyboard.press('Digit2')
  await keyboard.up('KeyT')
  await expect(strudel.overlay()).toContainText('RELEASE to apply')
  await strudel.expectAudible('t1')
  await strudel.expectAudible('t11')
  await keyboard.up('Alt')
  await strudel.expectSilent('t1')
  await strudel.expectSilent('t11')
  await strudel.expectAudible('t2')
  expect(await strudel.code()).toBe(code)
})

test('exports scenes to a file, and imports them again', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate(drones('a', 'b'))
  await strudel.mixer((m) => {
    m.mute('a')
    m.storeScene(2)
  })
  const downloading = page.waitForEvent('download')
  await strudel.alt('KeyQ', 'KeyE')
  const path = await (await downloading).path()
  await strudel.mixer((m) => {
    m.clearScenes()
    m.unmute('a')
  })
  const choosing = page.waitForEvent('filechooser')
  await strudel.alt('KeyQ', 'KeyI')
  await (await choosing).setFiles(path)
  await expect(strudel.overlay()).toContainText('1 scene imported')
  await strudel.alt('KeyQ', 'Digit2')
  await strudel.expectSilent('a')
  await strudel.expectAudible('b')
})

test('the brackets go through the knobs as they are on screen', async ({ strudel }) => {
  const { page } = strudel
  const knobs = (track: string, count: number) =>
    `${track}: s("sine")` + Array.from({ length: count }, (_, i) => `.gain(knob('${track}.k${i}', 1))`).join('')
  // b and c fit next to each other, above a
  await strudel.evaluate([knobs('a', 7), knobs('b', 2), knobs('c', 2)].join('\n'))
  const panel = strudel.overlay().locator('> div:nth-child(2)')
  await expect(panel.locator('[data-r=dial]')).toHaveCount(11)
  const boxes = await Promise.all((await panel.locator('> div').all()).map(async (el) => (await el.boundingBox())!))
  expect(boxes[1].y).toBe(boxes[2].y)
  expect(boxes[0].y).toBeGreaterThan(boxes[1].y)
  const order: (string | null)[] = []
  for (let i = 0; i < 11; i++) {
    await strudel.alt('BracketRight')
    order.push(await page.evaluate(() => (globalThis as any).__mixerState.selected))
  }
  const names = (track: string, from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => `${track}.k${from + i}`)
  expect(order).toEqual([...names('a', 1, 7), ...names('b', 0, 2), ...names('c', 0, 2), 'a.k0'])
  await strudel.alt('BracketLeft')
  expect(await page.evaluate(() => (globalThis as any).__mixerState.selected)).toBe('c.k1')
})

test('knobs go up along the side, and only get wider when they do not fit', async ({ strudel }) => {
  const { page } = strudel
  const knobs = (track: string, count: number) =>
    Array.from(
      { length: count },
      (_, i) => `.gain(knob('${track}.k${i}${i === 1 ? ' with a long name' : ''}', 1))`,
    ).join('')
  await strudel.evaluate(`a: s("sine")${knobs('a', 11)}\nb: s("sine")${knobs('b', 4)}\nc: s("sine")${knobs('c', 4)}`)
  const panel = strudel.overlay().locator('> div:nth-child(2)')
  const pane = page.locator('.code-container')
  const boxes = async () => [(await panel.boundingBox())!, (await pane.boundingBox())!]
  // five next to each other in each group, whatever their names, and the first group at the bottom
  await page.setViewportSize({ width: 1800, height: 1000 })
  await expect.poll(async () => (await boxes())[0].width).toBe(308)
  const groups = await Promise.all((await panel.locator('> div').all()).map(async (el) => (await el.boundingBox())!))
  expect(groups.map(({ width }) => width)).toEqual([308, 248, 248])
  expect(groups[0].y).toBeGreaterThan(groups[1].y)
  expect(groups[1].y).toBeGreaterThan(groups[2].y)
  const tall = (await boxes())[0]
  await page.setViewportSize({ width: 1800, height: 500 })
  await expect.poll(async () => (await boxes())[0].width).toBeGreaterThan(tall.width + 50)
  const [short, around] = await boxes()
  expect(short.y).toBeGreaterThanOrEqual(around.y)
  // in a narrow pane, no knob is cut off
  await page.setViewportSize({ width: 800, height: 900 })
  const right = async () => {
    const dials = await panel.locator('[data-r=dial]').all()
    const ends = await Promise.all(dials.map(async (dial) => (await dial.boundingBox())!))
    const [, { x, width }] = await boxes()
    return Math.max(...ends.map((b) => b.x + b.width)) - (x + width)
  }
  await expect.poll(right).toBeLessThan(0)
})
