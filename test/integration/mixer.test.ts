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
  await expect(strudel.dock()).toHaveCount(1)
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

// On a Mac, alt+N starts a ~ that waits for its letter. A test has no such keyboard, so this sends what one does.
test('a key that starts an accent leaves the editor alone', async ({ strudel }) => {
  const { page } = strudel
  const code = drones('a', 'b')
  await strudel.evaluate(code)
  const editor = page.locator('.cm-content')
  await editor.focus()
  const keyboard = await page.context().newCDPSession(page)
  const accent = { code: 'KeyN', key: 'Dead', windowsVirtualKeyCode: 229, modifiers: 1 }
  await page.keyboard.down('Alt')
  await keyboard.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...accent })
  await keyboard.send('Input.imeSetComposition', { text: '˜', selectionStart: 1, selectionEnd: 1 })
  await expect(strudel.dock()).toContainText('NEXT')
  await keyboard.send('Input.dispatchKeyEvent', { type: 'keyUp', ...accent })
  await page.keyboard.up('Alt')
  await expect(editor).toBeFocused()
  expect(await strudel.code()).toBe(code)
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

test('code that waits for something first leaves the tracks alone until it plays', async ({ strudel }) => {
  await strudel.evaluate(drones('a', 'b'))
  await strudel.expectAudible('a')
  await strudel.page.evaluate(
    (code) => {
      const editor = (globalThis as any).strudelMirror
      editor.setCode(code)
      void editor.evaluate()
    },
    `await new Promise((go) => (globalThis.go = go))\n${drones('c')}`,
  )
  await strudel.page.waitForFunction(() => 'go' in globalThis)
  await strudel.alt('Digit1')
  await strudel.expectSilent('a')
  await strudel.expectAudible('b')
  await expect(strudel.cells()).toHaveText([/1 a/, /2 b/])
  await strudel.page.evaluate(() => (globalThis as any).go())
  await strudel.expectAudible('c')
  await expect(strudel.cells()).toHaveText([/1 c/])
})

test('a muted track stays silent when the prebake is evaluated again', async ({ strudel }) => {
  await strudel.evaluate(drones('a', 'b'))
  await strudel.mixer((m) => m.mute('a'))
  await strudel.expectSilent('a')
  const listening = strudel.peak(await strudel.orbitOf('a'), 1000)
  await strudel.evaluatePrebake()
  expect(await listening).toBeLessThan(SILENT)
  await expect(strudel.dock()).toHaveCount(1)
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
  const dial = (await strudel.dock().locator('[data-r=dial]').boundingBox())!
  const x = dial.x + dial.width / 2
  const y = dial.y + dial.height / 2
  await strudel.page.mouse.move(x, y)
  await strudel.page.mouse.down()
  await strudel.page.mouse.move(x, y - 160, { steps: 4 })
  await strudel.page.mouse.up()
  await expect(strudel.dock().locator('[data-r=val]')).toHaveText('1')
  await strudel.expectAudible('a')
})

test('sweeps the same knob of every track, which jumps back on the beat', async ({ strudel }) => {
  const code = (n: string) => drone(n, `.slow(32).gain(knob('${n}.gain', 0.8, 0, 1))`)
  await strudel.evaluate(`setcps(1)\n${code('a')}\n${code('b')}`)
  await strudel.expectAudible('a')
  await strudel.expectAudible('b')
  await strudel.mixer((m) => {
    m.setMode('momentary')
    m.setLaunchQuant(4)
  })
  const dial = (await strudel.dock().locator('[data-r=dial]').first().boundingBox())!
  const [x, y] = [dial.x + dial.width / 2, dial.y + dial.height / 2]
  await strudel.page.keyboard.down('Alt')
  await strudel.page.keyboard.down('KeyA')
  await strudel.page.mouse.move(x, y)
  await strudel.page.mouse.down()
  await strudel.page.mouse.move(x, y + 160, { steps: 4 })
  await strudel.expectSilent('a')
  await strudel.expectSilent('b')
  await strudel.page.keyboard.up('KeyA')
  await strudel.page.mouse.up()
  await strudel.page.keyboard.up('Alt')
  await expect(strudel.dock()).toContainText('LANDS in')
  await strudel.expectAudible('a')
  await strudel.expectAudible('b')
  await expect(strudel.dock().locator('[data-r=val]')).toHaveText(['0.8', '0.8'])
})

test('the editor keeps its shortcuts after a click on a knob', async ({ strudel }) => {
  const started = () => strudel.page.evaluate(() => (globalThis as any).strudelMirror.repl.scheduler.started as boolean)
  await strudel.evaluate(`a: s("sine").gain(knob('a.gain', 0.5, 0, 1))`)
  await strudel.page.locator('.cm-content').focus()
  await strudel.dock().locator('[data-r=dial]').click()
  await strudel.page.keyboard.press('Control+.')
  await expect.poll(started).toBe(false)
  await strudel.dock().locator('[data-r=dial]').click()
  await strudel.page.keyboard.press('Control+Enter')
  await expect.poll(started).toBe(true)
})

test('a button waits for the beat, and only lasts while you hold it in momentary mode', async ({ strudel }) => {
  await strudel.evaluate(`setcps(1)\na: s("sine*8").gain(knob('a.on', 0, 0, 1, 1))`)
  await strudel.expectSilent('a')
  await strudel.mixer((m) => m.setLaunchQuant(2))
  const button = strudel.dock().locator('[data-r=button]')
  const value = strudel.dock().locator('[data-r=val]')
  await button.click()
  await expect(strudel.dock().locator('[data-r=was]')).toHaveText('→ on')
  await expect(value).toHaveText('on')
  await strudel.expectAudible('a')
  await strudel.mixer((m) => m.setMode('momentary'))
  await button.hover()
  await strudel.page.mouse.down()
  await expect(value).toHaveText('off')
  await strudel.expectSilent('a')
  await strudel.page.mouse.up()
  await expect(value).toHaveText('on')
  await strudel.expectAudible('a')
})

test('a knob lets go when its dial moved while you dragged it', async ({ strudel }) => {
  const code = (...names: string[]) => names.map((n) => `${n}: s("sine").gain(knob('${n}.gain', 0.5, 0, 1))`).join('\n')
  const { mouse } = strudel.page
  const values = strudel.dock().locator('[data-r=val]')
  const center = async (n: number) => {
    const dial = (await strudel.dock().locator('[data-r=dial]').nth(n).boundingBox())!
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
  await strudel.page.waitForTimeout(100) // for the dock to redraw
  await expect(values).toHaveText(['0.5', '0.6', '0.5'])
})

for (const [error, breakIt, message] of [
  ['a syntax error', (code: string) => code + '\nc: note(', 'Unexpected token'],
  ['an error halfway', (code: string) => code.replace('\n', '\nnope()\n'), 'nope is not defined'],
] as const)
  test(`${error} leaves the knobs and tracks alone`, async ({ strudel }) => {
    const code = ['a', 'b'].map((n) => drone(n, `.gain(knob('${n}.gain', 0.5, 0, 1))`)).join('\n')
    await strudel.evaluate(code)
    await strudel.mixer((m) => m.set('b.gain', 0.8))
    await strudel.evaluate(breakIt(code))
    expect(strudel.problems.splice(0)).toEqual([expect.stringContaining(message)])
    await expect(strudel.dock().locator('[data-r=val]')).toHaveText(['0.5', '0.8'])
    await strudel.expectAudible('b') // the previous code still plays
    await strudel.alt('Digit2')
    await strudel.expectSilent('b')
    await strudel.evaluate(code)
    await expect(strudel.dock().locator('[data-r=val]')).toHaveText(['0.5', '0.8'])
  })

test('without the knobs, the tracks stay on one line', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate(drones(...Array.from({ length: 18 }, (_, i) => 't' + (i + 1))) + "\nknob('t2.x', 1)")
  await strudel.alt('KeyH')
  await expect(strudel.dock().locator('[data-r=dial]')).toBeHidden()
  for (const width of [2200, 1200]) {
    await page.setViewportSize({ width, height: 800 })
    const pane = (await page.locator('.code-container').boundingBox())!
    const boxes = await Promise.all((await strudel.cells().all()).map((cell) => cell.boundingBox()))
    expect(new Set(boxes.map((box) => box!.y)).size).toBe(1)
    expect(boxes[17]!.x + boxes[17]!.width).toBeLessThanOrEqual(pane.x + pane.width - 12)
  }
})

test('the numbers of tracks out of sight are in line with the arrows', async ({ strudel }) => {
  await strudel.evaluate(
    Array.from({ length: 12 }, (_, i) => drone('t' + (i + 1), `.gain(knob('t${i + 1}.x', 1))`)).join('\n'),
  )
  const away = strudel.dock().locator('[data-r=away] > div')
  const middles = async () => {
    const boxes = await Promise.all(
      [strudel.dock().getByText('›'), ...(await away.all())].map((locator) => locator.boundingBox()),
    )
    return new Set(boxes.map((box) => Math.round(box!.x + box!.width / 2))).size
  }
  await strudel.page.setViewportSize({ width: 1400, height: 800 }) // from the ninth on
  await expect(away).toHaveText(['X1', 'X2', 'X3'])
  expect(await middles()).toBe(1)
  const { height } = (await strudel.dock().boundingBox())!
  await strudel.page.setViewportSize({ width: 850, height: 800 }) // more than fit in a column
  await expect.poll(() => away.count()).toBeGreaterThan(4)
  expect(await middles()).toBe(2 + 1) // the arrow is between two columns
  expect((await strudel.dock().boundingBox())!.height).toBe(height)
})

test('the code ends above the mixer, and scrolls to keep the cursor in view', async ({ strudel }) => {
  const { page } = strudel
  const lines = Array.from({ length: 50 }, (_, i) => `// ${i}`).join('\n')
  await strudel.evaluate(lines + '\n' + drones('a', 'b'))
  const bottomOf = (selector: string) =>
    page.locator(selector).evaluate((el) => Math.round(el.getBoundingClientRect().bottom))
  const top = () => strudel.dock().evaluate((el) => Math.round(el.getBoundingClientRect().top))
  const editor = () => bottomOf('.cm-editor')
  const cursor = () => bottomOf('.cm-cursor-primary')
  await expect.poll(async () => (await editor()) - (await top())).toBe(0)
  await page.locator('.cm-content').focus()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('ControlOrMeta+ArrowDown')
  await expect.poll(async () => (await cursor()) <= (await top())).toBe(true)

  // knobs take more room
  const before = await top()
  await strudel.evaluate(lines + `\n${drone('a', ".gain(knob('a.x', 1)).lpf(knob('a.y', 500))")}\n${drone('b')}`)
  await expect.poll(top).toBeLessThan(before - 100)
  await expect.poll(async () => (await editor()) - (await top())).toBe(0)

  // and when hidden, Strudel looks as it did
  const pane = await bottomOf('.code-container')
  await strudel.alt('KeyH')
  await strudel.alt('KeyH')
  await expect.poll(editor).toBe(pane)
  await page.keyboard.press('ControlOrMeta+ArrowDown')
  await strudel.alt('KeyH')
  await expect.poll(async () => (await editor()) - (await top())).toBe(0)
  await expect.poll(async () => (await cursor()) <= (await top())).toBe(true)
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

test('a click on a scene goes to it, and in momentary mode for as long as you hold it', async ({ strudel }) => {
  const { mouse } = strudel.page
  await strudel.hold(drones('a', 'b'), { tracks: ['a', 'b'] })
  await strudel.mixer((m) => {
    m.storeScene(2)
    m.mute('b')
    m.storeScene(1)
  })
  const over = async (scene: number) => {
    const { x, y } = (await strudel.dock().locator(`[data-scene="${scene}"]`).boundingBox())!
    await mouse.move(x + 9, y + 9)
  }
  const scene = () => strudel.mixer((m) => m.diag().scene)
  await strudel.expectSilent('b')
  await over(2)
  await mouse.down()
  await mouse.up()
  await strudel.expectAudible('b')
  expect(await scene()).toBe(2)
  await over(4) // an empty one
  await mouse.down()
  await mouse.up()
  expect(await scene()).toBe(2)
  await strudel.mixer((m) => m.setMode('momentary'))
  await over(1)
  await mouse.down()
  await strudel.expectSilent('b')
  await mouse.up()
  await strudel.expectAudible('b')
  expect(await scene()).toBe(2)
})

test('clicks mute a track, restore what was before, and play a chain', async ({ strudel }) => {
  await strudel.hold(drones('a', 'b'), { tracks: ['a', 'b'] })
  const dock = strudel.dock()
  const names = dock.locator('[data-r=track]')
  await names.nth(1).click()
  await strudel.expectSilent('b')
  await strudel.mixer((m) => m.revert())
  await strudel.expectAudible('b')
  await dock.locator('[data-r=restore]').click()
  await strudel.expectSilent('b')
  await names.nth(1).click()
  await strudel.expectAudible('b')
  await names.nth(0).click({ modifiers: ['Shift'] })
  await strudel.expectSilent('b')
  await names.nth(0).click({ modifiers: ['Shift'] })
  await strudel.mixer((m) => {
    m.storeScene(1)
    m.playChain([1])
  })
  const chain = dock.locator('[data-r=chain]')
  await expect(chain).toHaveCSS('opacity', '1')
  await chain.locator('[data-r=toggle]').click()
  await expect(chain).toHaveCSS('opacity', '0.5')
  await chain.locator('[data-r=toggle]').click()
  await expect(chain).toHaveCSS('opacity', '1')
})

test('clicks on the mode line change the settings, and the editor keeps the focus', async ({ strudel }) => {
  await strudel.hold(drones('a'), { tracks: ['a'] })
  const settings = strudel.dock().locator('[data-r=settings]')
  await strudel.page.locator('.cm-content').focus()
  await settings.locator('[data-r=launch]').click()
  await settings.locator('[data-choice]', { hasText: '4' }).click()
  await expect(settings).toContainText('launch 4')
  await settings.locator('[data-r=launch]').click()
  await expect(settings.locator('[data-choice]')).toHaveCount(5)
  await strudel.page.locator('.cm-content').click()
  await expect(settings.locator('[data-choice]')).toHaveCount(0)
  await settings.locator('[data-r=switch]').click()
  await expect(settings).toContainText('MOMENTARY')
  await expect(strudel.page.locator('.cm-content')).toBeFocused()
})

test('a tapped letter stays on until you let go of alt', async ({ strudel }) => {
  const { keyboard } = strudel.page
  await strudel.hold(drones('a', 'b'), { tracks: ['a', 'b'] })
  await strudel.mixer((m) => {
    m.storeScene(1)
    m.mute('b')
    m.storeScene(2)
  })
  const code = await strudel.code()
  await strudel.page.locator('.cm-content').focus()
  await keyboard.down('Alt')
  await keyboard.press('KeyN')
  for (const scene of ['Digit1', 'Digit2']) await keyboard.press(scene)
  await keyboard.press('KeyQ')
  await keyboard.press('Digit1')
  await strudel.expectAudible('b')
  await keyboard.press('Digit2')
  await strudel.expectSilent('b')
  await keyboard.press('KeyQ')
  await keyboard.press('Digit2') // the track
  await strudel.expectAudible('b')
  await keyboard.up('Alt')
  await expect(strudel.dock().locator('[data-step]')).toHaveText(['1', '2'])
  expect(await strudel.code()).toBe(code)
})

test('hints take the place of the settings when there is no room for both, and are never cut', async ({ strudel }) => {
  const { page } = strudel
  await strudel.evaluate(drones('a'))
  await strudel.mixer((m) => m.setLaunchQuant(4))
  const mode = strudel.dock().locator('[data-r=mode]')
  // the parts that are in sight, and whether all of each is
  const shown = () =>
    mode.evaluate((el) => {
      const line = el.getBoundingClientRect()
      const parts = [...el.querySelectorAll('span')].filter(
        (part) => !part.querySelector('span span') && part.textContent,
      )
      return parts
        .map((part) => ({ text: part.textContent!.trim(), box: part.getBoundingClientRect() }))
        .filter(({ box }) => box.top >= line.top - 4 && box.bottom <= line.bottom + 4)
        .map(({ text, box }) => text + (box.right > line.right + 1 ? ' (cut)' : ''))
        .join(' | ')
    })
  await page.setViewportSize({ width: 1800, height: 800 })
  await page.keyboard.down('Alt')
  await page.keyboard.down('KeyQ')
  await expect.poll(shown).toMatch(/RECALL.*import.*IMMEDIATE.*launch 4/)
  await page.setViewportSize({ width: 1150, height: 800 })
  await expect.poll(shown).toMatch(/^RECALL/)
  expect(await shown()).toContain('go')
  expect(await shown()).not.toMatch(/IMMEDIATE|launch|cut/)
  await page.keyboard.up('KeyQ')
  await page.keyboard.up('Alt')
  await expect.poll(shown).toMatch(/IMMEDIATE.*launch 4/)
  // the settings are at the right
  const right = (selector: string) => mode.locator(selector).evaluate((el) => el.getBoundingClientRect().right)
  const end = await mode.evaluate((el) => el.getBoundingClientRect().right)
  expect(await right('[data-r=settings]')).toBeCloseTo(end, 0)
})

test('a chain survives a page reload, and Enter plays it', async ({ strudel }) => {
  await strudel.evaluate(drones('a', 'b'))
  await strudel.mixer((m) => {
    m.storeScene(2)
    m.mute('b')
    m.storeScene(1)
  })
  const chain = strudel.dock().locator('[data-r=chain]')
  await strudel.alt('KeyN', 'Digit1')
  await expect(chain).toContainText('1')
  await strudel.alt('KeyN', 'Shift', 'Digit2')
  await expect(chain).toContainText('↗2')
  await strudel.reload()
  await strudel.evaluate(drones('a', 'b'))
  await strudel.expectAudible('a')
  await strudel.mixer((m) => m.recallScene(2))
  await strudel.expectAudible('b')
  await expect(chain).toContainText('1')
  await expect(chain).toContainText('↗2')
  await strudel.alt('KeyN', 'Enter')
  await strudel.expectSilent('b')
  // Enter goes to the selected scene, and not to the editor, which has the focus
  const code = await strudel.code()
  const isFocused = () => strudel.page.locator('.cm-content').evaluate((el) => el === document.activeElement)
  expect(await isFocused()).toBe(true)
  await strudel.page.keyboard.down('Alt')
  for (const key of ['BracketRight', 'Enter', 'Digit0', 'Enter']) {
    await strudel.page.keyboard.down('KeyN')
    await strudel.page.keyboard.press(key)
  }
  await strudel.page.keyboard.up('KeyN')
  await strudel.page.keyboard.up('Alt')
  expect(await strudel.code()).toBe(code)
  await strudel.expectSilent('b')
  // in one go, as it is drawn again all the time
  const { x, y } = await strudel.page.evaluate(() => {
    const { x, y } = document.querySelector('#mixer-dock [data-step="1"]')!.getBoundingClientRect()
    return { x, y }
  })
  await strudel.page.mouse.click(x + 5, y + 5)
  await strudel.expectAudible('b')
  // and it starts over by itself, if it plays
  await strudel.mixer((m) =>
    m.playChain([
      { scene: 2, cycles: 1 },
      { scene: 1, cycles: 64 },
    ]),
  )
  await strudel.expectAudible('b')
  await strudel.expectSilent('b')
  await strudel.reload()
  await strudel.evaluate(drones('a', 'b'))
  await strudel.expectAudible('b')
  await expect(chain).toHaveCSS('opacity', '1')
  expect(await strudel.mixer((m) => m.diag().scene)).toBe(2)
})

test('the numbers of knobs survive a page reload', async ({ strudel }) => {
  const code = drone('a', ".gain(knob('a.x', 1)).lpf(knob('a.y', 500))")
  const labels = strudel.dock().locator('[data-r=label]')
  await strudel.evaluate(code)
  await strudel.alt('BracketRight')
  await strudel.alt('KeyK', 'Shift', 'Digit7')
  await expect(labels).toHaveText(['x', '7 y'])
  await strudel.reload()
  await strudel.evaluate(code)
  await expect(labels).toHaveText(['x', '7 y'])
  await strudel.alt('KeyK', 'Digit7')
  expect(await strudel.page.evaluate(() => globalThis.__mixerState!.selected)).toBe('a.y')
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
  await expect(strudel.dock()).toContainText('-- MOMENTARY --')
  await keyboard.down('Alt')
  await keyboard.press('KeyP')
  await expect(strudel.dock()).toContainText('PREPARE')
  await keyboard.press('Digit1')
  await keyboard.down('KeyX')
  await keyboard.press('Digit2')
  await keyboard.up('KeyX')
  await expect(strudel.dock()).toContainText('RELEASE to apply')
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
  await expect(strudel.dock()).toContainText('1 scene imported')
  await strudel.alt('KeyQ', 'Digit2')
  await strudel.expectSilent('a')
  await strudel.expectAudible('b')
})

test('knobs are in two rows, and scroll sideways to the one you select', async ({ strudel }) => {
  const { page } = strudel
  const knobs = (track: string, count: number) =>
    `${track}: s("sine")` +
    Array.from(
      { length: count },
      (_, i) => `.gain(knob('${track}.k${i}${i === 1 ? ' with a long name' : ''}', 1))`,
    ).join('')
  await strudel.evaluate([knobs('a', 11), knobs('b', 4), knobs('c', 1)].join('\n'))
  const strip = strudel.dock().locator('[data-r=groups]')
  const [before, after] = [strudel.dock().getByText('‹'), strudel.dock().getByText('›')]
  const boxOf = async (locator: typeof strip) => (await locator.boundingBox())!
  const dial = (n: number) => strip.locator('[data-r=dial]').nth(n)

  // they are next to each other, whatever their names
  await page.setViewportSize({ width: 1800, height: 1000 })
  await expect(strip.locator('[data-r=dial]')).toHaveCount(16)
  // the page can take a moment to follow its new size
  const bottomOf = async (locator: typeof strip) => boxOf(locator).then(({ y, height }) => y + height)
  for (const part of [page.locator('.code-container'), strudel.dock().locator('> div').last()])
    await expect.poll(() => bottomOf(part)).toBeGreaterThan(1000 - 10)
  const groups = await Promise.all((await strip.locator('> div').all()).map(boxOf))
  expect(groups.map(({ width }) => width)).toEqual([368, 128, 80])
  expect(new Set(groups.map(({ y }) => y)).size).toBe(1)
  expect(groups[1].x).toBeGreaterThan(groups[0].x)

  // they start at the left, on a bar along the whole bottom of the pane, and a hint doesn't move them
  const pane = await boxOf(page.locator('.code-container'))
  const bar = await boxOf(strudel.dock().locator('> div').last())
  expect([bar.x, bar.width]).toEqual([pane.x, pane.width])
  expect(bar.y + bar.height).toBeCloseTo(pane.y + pane.height, 0)
  expect(groups[0].x).toBe(pane.x + 12)
  expect(groups[0].y + groups[0].height).toBeCloseTo(bar.y - 8, 0)
  await page.keyboard.down('Alt')
  await page.keyboard.down('KeyF')
  await expect(strudel.dock()).toContainText('FILL')
  expect(await boxOf(strip.locator('> div').first())).toEqual(groups[0])
  await page.keyboard.up('KeyF')
  await page.keyboard.up('Alt')
  expect(new Set(await Promise.all([...Array(11).keys()].map(async (n) => (await boxOf(dial(n))).y))).size).toBe(2)
  await expect(after).toBeHidden()

  // they stay as high in a narrow pane, where you scroll
  const { height } = await boxOf(strip)
  await page.setViewportSize({ width: 1000, height: 600 })
  await expect(after).toBeVisible()
  await expect(before).toBeHidden()
  expect((await boxOf(strip)).height).toBe(height)
  const isInside = async (n: number) => {
    const [{ x, width }, around] = [await boxOf(dial(n)), await boxOf(strip)]
    return x >= around.x && x + width <= around.x + around.width
  }
  expect(await isInside(15)).toBe(false)
  const away = strudel.dock().locator('[data-r=away] > div')
  await expect(away).toHaveText(['2', '3']) // the tracks that are out of sight
  await strudel.alt('BracketLeft') // from the first to the last
  await expect.poll(() => isInside(15)).toBe(true)
  await expect(after).toBeHidden()
  await expect(away).toHaveText(['1'])
  await strudel.alt('BracketRight')
  await expect.poll(() => isInside(0)).toBe(true)

  // the edge tells that a knob out of sight has changed
  const color = () => after.evaluate((el) => el.style.color)
  expect(await color()).not.toContain('changed')
  await strudel.mixer((m) => m.set('c.k0', 0.5))
  await expect.poll(color).toContain('changed')
  await expect(async () => {
    await after.click({ timeout: 500 })
    expect(await isInside(15)).toBe(true)
  }).toPass()
  await page.waitForTimeout(200)
  expect(await isInside(15)).toBe(true) // it stays there, away from the selected knob

  // the help takes their place, with more room for the code, and they come back as they were
  const code = async () => (await boxOf(page.locator('.cm-scroller'))).height
  const room = await code()
  await page.keyboard.down('Alt')
  await page.keyboard.down('Slash')
  await expect(strip).toBeHidden()
  await expect.poll(code).toBeGreaterThan(room + height - 2)
  await page.keyboard.up('Slash')
  await page.keyboard.up('Alt')
  await expect.poll(code).toBe(room)
  expect(await isInside(15)).toBe(true)
})
