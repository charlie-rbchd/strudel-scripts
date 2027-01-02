import { note } from '@strudel/core'
import { describe, expect, it, vi } from 'vitest'
import { extend } from '../../src/shared/extensions'
import { evaluate, key, dock, press, releaseAlt, state, SYNC, tracks, useMixer, wait } from './helpers'

useMixer()

const text = (els: HTMLElement[]) => els.map((el) => (el.firstElementChild ?? el).textContent!.trim())
const many = (n: number) => tracks(...Array.from({ length: n }, (_, i) => 't' + (i + 1)))

describe('tracks', () => {
  it('are numbered like the keys, with or without knobs', () => {
    evaluate(() => {
      knob('t2.x', 1)
      knob('volume', 1)
      many(10)()
    })
    expect(text(dock().cells)).toEqual([...Array.from({ length: 9 }, (_, i) => `${i + 1} t${i + 1}`), 'X1 t10'])
  })

  it('marks tracks that differ from the scene, and queued changes', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('a')
    expect(text(dock().cells)).toEqual(['1 a •', '2 b'])
    press('KeyP')
    press('Digit2')
    expect(dock().cells[1].textContent).toContain('on → mute')
  })

  it('escapes track names', () => {
    evaluate(tracks('<img>'))
    expect(dock().cells[0].querySelector('img')).toBeNull()
  })

  it('shows which tracks have a fill', () => {
    evaluate(() => {
      note('c').fill(note('d')).p('a')
      note('c').p('b')
    })
    expect(dock().cells.map((c) => c.textContent!.includes('fill'))).toEqual([true, false])
  })
})

describe('the mouse', () => {
  const send = (el: HTMLElement, type: string, options: MouseEventInit = {}) => {
    el.setPointerCapture = () => {}
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, ...options }))
  }
  const click = (el: HTMLElement, options?: MouseEventInit) => {
    send(el, 'pointerdown', options)
    send(el, 'pointerup', options)
  }
  const restore = () => dock().mode.querySelector<HTMLElement>('[data-r=restore]')

  it('mutes a track with a click on its name, and solos it with shift', () => {
    evaluate(tracks('a', 'b'))
    const [a, b] = dock().cells
    click(a)
    click(b, { shiftKey: true })
    expect([[...state().live.muted], [...state().live.soloed]]).toEqual([['a'], ['b']])
    click(a)
    click(b, { shiftKey: true })
    click(a, { button: 2 })
    expect([state().live.muted.size, state().live.soloed.size]).toEqual([0, 0])
  })
  it('mutes it for as long as you hold it in momentary mode, and prepares it with alt+P', () => {
    evaluate(tracks('a', 'b'))
    const [a] = dock().cells
    mixer.setMode('momentary')
    send(a, 'pointerdown')
    expect(state().hold).toEqual({ a: 'mute' })
    send(a, 'pointermove') // the button was let go elsewhere
    expect(state().hold).toEqual({})
    press('KeyP')
    click(a)
    expect(state().live.muted.size).toBe(0)
    releaseAlt()
    expect([...state().live.muted]).toEqual(['a'])
  })
  it('does nothing on the name of knobs that are of no track', () => {
    evaluate(() => {
      knob('volume', 1)
      tracks('a')()
    })
    const names = [...dock().knobs.querySelector('[data-r=groups]')!.children].map((g) => g.firstElementChild!)
    click(names[1] as HTMLElement)
    expect([state().live.muted.size, state().live.soloed.size]).toEqual([0, 0])
  })
  it('restores with a click on ⟲, and back', () => {
    evaluate(tracks('a'))
    expect(restore()).toBeNull()
    mixer.mute('a')
    mixer.revert()
    expect(state().live.muted.size).toBe(0)
    click(restore()!)
    expect([...state().live.muted]).toEqual(['a'])
    click(restore()!)
    expect(state().live.muted.size).toBe(0)
  })

  const on = (name: string) => dock().mode.querySelector<HTMLElement>(`[data-r=${name}]`)!
  const choices = () => [...dock().mode.querySelectorAll<HTMLElement>('[data-choice]')]
  const choose = (text: string) => click(choices().find((x) => x.textContent === text)!)

  it('switches the mode with a click on it', () => {
    click(on('switch'))
    expect(state().mode).toBe('momentary')
    click(on('switch'), { button: 2 })
    expect(state().mode).toBe('momentary')
    click(on('switch'))
    expect(state().mode).toBe('immediate')
  })
  it('opens the menus of launch and the fill grid, and applies the choice that you click', () => {
    mixer.setLaunchQuant(0)
    evaluate(() => note('c').fill(note('d')).p('a'))
    click(on('launch'))
    expect(choices().map((x) => x.textContent)).toEqual(['off', '1', '2', '4', '8'])
    choose('4')
    expect([state().launchQuant, state().picked]).toEqual([4, {}])
    click(on('fill'))
    choose('1/8')
    expect([state().fillQuant, state().fillSteps, choices()]).toEqual(['step', 8, []])
  })
  it('closes the menu with a click elsewhere or a key, and keeps what was set', () => {
    mixer.setLaunchQuant(2)
    click(on('launch'))
    click(choices()[0].parentElement!) // next to the choices
    expect([state().launchQuant, state().picked]).toEqual([2, {}])
    click(on('launch'))
    click(document.body)
    expect([state().launchQuant, state().picked]).toEqual([2, {}])
    click(on('launch'))
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a' }))
    expect([state().launchQuant, state().picked]).toEqual([2, {}])
  })
  it('applies a choice of a menu that a key opened', () => {
    press('KeyH')
    choose('tracks')
    releaseAlt()
    expect(state().view).toBe('tracks')
    mixer.setView('full')
  })
})

describe('knob panel', () => {
  const dials = () => [...dock().knobs.querySelectorAll<HTMLElement>('[data-r=dial]')]

  it('groups knobs by track, and adds and removes dials', () => {
    evaluate(() => {
      knob('a.x', 1)
      knob('b.x', 1)
      knobLink('a.x', 0, 10)
      tracks('a', 'b')()
    })
    expect(
      [...dock().knobs.querySelector('[data-r=groups]')!.children].map(
        (g) => g.firstElementChild!.firstElementChild!.textContent,
      ),
    ).toEqual(['1 a', '2 b'])
    expect(dock().knobs.textContent).toContain('↳ a.x.1')
    expect(dials()).toHaveLength(2)
    evaluate(() => {
      knob('b.x', 1)
      tracks('a', 'b')()
    })
    expect(dials()).toHaveLength(1)
  })

  it('leaves the dials in place while nothing changes', () => {
    evaluate(() => void knob('x', 1))
    dock()
    const append = vi.spyOn(Node.prototype, 'appendChild')
    dock()
    expect(append).not.toHaveBeenCalled()
  })

  it('drags a dial, also through a re-evaluation', () => {
    const code = () => {
      knob('x', 0.5, 0, 1)
      tracks('a')()
    }
    evaluate(code)
    const [dial] = dials()
    dial.setPointerCapture = () => {}
    dial.dispatchEvent(new MouseEvent('pointerdown', { clientY: 100 }))
    dial.dispatchEvent(new MouseEvent('pointermove', { clientY: 85, buttons: 1 })) // 150px is the full range
    expect(state().live.params.x).toBeCloseTo(0.6)
    evaluate(code)
    expect(dials()[0]).toBe(dial)
    dial.dispatchEvent(new MouseEvent('pointermove', { clientY: 70, buttons: 1 }))
    expect(state().live.params.x).toBeCloseTo(0.7)
    dial.dispatchEvent(new MouseEvent('dblclick'))
    expect(state().live.params.x).toBe(0.5)
  })

  it('shows a knob with two values as a button', () => {
    const code = (step?: number) => () => {
      knob('x', 0, 0, 1, step)
      knob('y', 0, 0, 12, 12)
      tracks('a')()
    }
    evaluate(code(1))
    const text = () => [...dock().knobs.querySelectorAll('[data-r=val]')].map((el) => el.textContent)
    const [x, y] = dock().knobs.querySelectorAll<HTMLElement>('[data-r=button]')
    const click = (el: HTMLElement, init: MouseEventInit = {}) => {
      el.setPointerCapture = () => {}
      el.dispatchEvent(new MouseEvent('pointerdown', init))
      const during = text()
      el.dispatchEvent(new MouseEvent('pointerup'))
      return during
    }
    expect(text()).toEqual(['off', '0'])
    click(x, { button: 2 })
    expect(text()).toEqual(['off', '0'])
    click(x)
    click(y)
    expect(text()).toEqual(['on', '12'])
    expect(state().live.params).toEqual({ x: 1, y: 12 })
    expect(state().selected).toBe('y')
    press('Minus')
    expect(state().live.params.y).toBe(0)
    press('Equal')
    press('Equal')
    expect(state().live.params.y).toBe(12)
    press('Backspace')
    expect(state().live.params.y).toBe(0)
    // it lasts for as long as you hold it, and isn't saved
    mixer.setMode('momentary')
    expect(click(x)).toEqual(['off', '0'])
    expect(text()).toEqual(['on', '0'])
    const holding = (code: string) => {
      key('keydown', code)
      key('keydown', code, { repeat: true })
      const during = text()
      key('keyup', code)
      return during
    }
    expect(holding('Minus')).toEqual(['off', '0'])
    expect(text()).toEqual(['on', '0'])
    expect(holding('Equal')).toEqual(['on', '0'])
    expect(holding('Backspace')).toEqual(['off', '0'])
    expect(text()).toEqual(['on', '0'])
    expect(state().live.params.x).toBe(1)
    evaluate(code())
    expect(dials()).toHaveLength(1)
    expect(dock().knobs.querySelectorAll('[data-r=button]')).toHaveLength(1)
  })

  it('only drags with the main button, and stops when a release was missed', () => {
    evaluate(() => {
      knob('x', 0.5, 0, 1)
      tracks('a')()
    })
    const [dial] = dials()
    dial.setPointerCapture = () => {}
    const move = (clientY: number, buttons: number) =>
      dial.dispatchEvent(new MouseEvent('pointermove', { clientY, buttons }))
    dial.dispatchEvent(new MouseEvent('pointerdown', { clientY: 100, button: 2 }))
    move(85, 2)
    expect(state().live.params.x).toBeUndefined() // still the default
    dial.dispatchEvent(new MouseEvent('pointerdown', { clientY: 100 }))
    move(85, 1)
    move(70, 0) // hovering, without a pointerup before it
    move(55, 1) // and pressed elsewhere
    expect(state().live.params.x).toBeCloseTo(0.6)
  })
})

describe('the rest of the dock', () => {
  const hints = () => dock().mode.querySelector('[data-r=hints]')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  it('shows what you did last: a message, until you press another key', () => {
    evaluate(tracks('a'))
    key('keydown', 'KeyQ')
    wait(1)
    press('Digit2', { shiftKey: true })
    key('keydown', 'ShiftLeft', { key: 'Shift' }) // on its own, this does nothing
    expect(hints()).toBe('scene 2 stored alt+z undo')
    wait(1)
    press('Delete')
    expect(hints()).toBe('CLEAR 1-9 one ⌫ all scenes')
    press('Digit2')
    expect(hints()).toBe('scene 2 cleared alt+z undo')
    wait(4000)
    expect(hints()).toContain('RECALL 1-9 go')
    key('keyup', 'KeyQ')
    expect(hints()).toBe('')
  })
  it('shows the last one of two messages', () => {
    const says = (text: string, at: number) => ({
      code: text, label: text, doc: '', hint: () => null, message: () => ({ text, at }),
    }) // prettier-ignore
    const now = performance.now()
    const end = extend('test', { arms: [says('first', now + 1), says('second', now + 2)] })
    wait(SYNC)
    expect(hints()).toBe('second')
    end()
  })
  it('escapes names in a message', () => {
    extend('test', {
      arms: [{ code: 'KeyY', label: 'Y', doc: '', hint: () => ({ title: '<img>', keys: [['<b>', '<i>']] }) }],
    })
    key('keydown', 'KeyY')
    expect(dock().mode.querySelector('img, i')).toBeNull()
    key('keyup', 'KeyY')
    extend('test', {})()
  })
  it('shows the mode and the hint of a held key', () => {
    press('Tab')
    expect(dock().mode.textContent).toContain('-- MOMENTARY --')
    press('Tab')
    expect(dock().mode.textContent).toContain('-- IMMEDIATE --')
    press('KeyP')
    expect(dock().mode.textContent).toContain('PREPARE')
    key('keydown', 'KeyQ')
    expect(dock().mode.textContent).toContain('RECALL 1-9 go')
  })

  it('leaves no room on the mode line for what it does not show', () => {
    const items = () =>
      [...dock().mode.querySelectorAll('[data-r=settings] > span')].map((el) => el.textContent).filter(Boolean)
    mixer.setLaunchQuant(0)
    evaluate(tracks('a'))
    expect(items()).toEqual(['-- IMMEDIATE --', 'launch off'])
    evaluate(() => note('c').fill(note('d')).p('a'))
    expect(items()).toEqual(['-- IMMEDIATE --', 'launch off', 'fill cycle'])
  })

  it('shows more scene slots once higher ones are used', () => {
    expect(dock().scenes.children).toHaveLength(4)
    mixer.storeScene(6)
    expect(dock().scenes.children).toHaveLength(6)
  })

  it('shows the help panel in place of the knobs while / is held', () => {
    const shown = () => [dock().help.style.display, dock().knobs.style.display]
    expect(shown()).toEqual(['none', 'flex'])
    key('keydown', 'Slash')
    wait(500)
    expect(shown()).toEqual(['block', 'none'])
    key('keyup', 'Slash')
    expect(shown()).toEqual(['none', 'flex'])
  })

  it('shows only the tracks, then nothing, then everything', () => {
    evaluate(() => {
      knob('a.x', 1)
      knob('volume', 1)
      tracks('a', 'b')()
    })
    const shown = () => {
      const { el, knobs } = dock()
      const groups = [...knobs.querySelector('[data-r=groups]')!.children] as HTMLElement[]
      const isShown = (x: Element) => (x as HTMLElement).style.display !== 'none'
      return (
        isShown(el) &&
        groups.filter(isShown).map((g) => [text([g.firstElementChild as HTMLElement])[0], isShown(g.lastElementChild!)])
      )
    }
    const all = [
      ['1 a', true],
      ['2 b', true],
      ['global', true],
    ]
    const onlyTracks = [
      ['1 a', false],
      ['2 b', false],
    ]
    expect(shown()).toEqual(all)
    for (const [view, expected] of [
      ['tracks', onlyTracks],
      ['hidden', false],
      ['full', all],
    ]) {
      press('KeyH')
      const { mode } = dock()
      expect(mode.textContent).toContain('view full tracks hidden')
      expect(mode.querySelector('[style*=background]')!.textContent).toBe(view)
      if (view !== 'hidden') expect(shown()).toEqual(expected) // already while you pick
      releaseAlt()
      expect(shown()).toEqual(expected)
      expect(state().view).toBe(view)
    }
  })

  it('keeps the bar while you pick to hide it, and forgets that with escape', () => {
    evaluate(tracks('a'))
    press('KeyH')
    press('KeyH')
    expect(dock().el.style.display).toBe('flex')
    expect((dock().knobs.parentElement as HTMLElement).style.display).toBe('none')
    press('Escape')
    releaseAlt()
    expect(state().view).toBe('full')
    expect((dock().knobs.parentElement as HTMLElement).style.display).toBe('')
  })
})

describe('keyboard', () => {
  it('only takes alt shortcuts it knows', () => {
    evaluate(tracks('a'))
    expect(key('keydown', 'Digit1', { altKey: false }).defaultPrevented).toBe(false)
    expect(key('keydown', 'KeyV').defaultPrevented).toBe(false)
    expect(key('keydown', 'Digit1').defaultPrevented).toBe(true)
  })

  it('keeps those from the editor, and no others', () => {
    const editor = document.body.appendChild(document.createElement('div'))
    const seen: string[] = []
    editor.addEventListener('keydown', (e) => seen.push(e.code))
    for (const [code, altKey] of [
      ['Digit1', true],
      ['Digit1', false],
      ['KeyV', true],
    ] as const)
      editor.dispatchEvent(new KeyboardEvent('keydown', { code, altKey, bubbles: true }))
    expect(seen).toEqual(['Digit1', 'KeyV'])
  })

  it('shows what each key that you hold is for', () => {
    const hint = (code: string) => {
      key('keydown', code)
      const text = dock().mode.querySelector('[data-r=hints]')!.textContent!.replace(/\s+/g, ' ').trim()
      key('keyup', code)
      releaseAlt()
      return text
    }
    expect(['KeyQ', 'KeyW', 'KeyN', 'KeyX', 'KeyF', 'KeyK', 'KeyA', 'Slash'].map((code) => hint(code))).toEqual([
      expect.stringMatching(/^RECALL 1-9 go/),
      expect.stringMatching(/^MORPH 1-9 go/),
      expect.stringMatching(/^NEXT 1-9 add/),
      expect.stringMatching(/^TRACKS 10-18 1-9 mute/),
      'FILL tap once hold go on',
      expect.stringMatching(/^KNOB 1-9 select/),
      expect.stringMatching(/^ALL - = or drag/),
      'HELP',
    ])
  })

  it('drops what a held key has not done yet when the window loses focus', () => {
    evaluate(tracks('a'))
    mixer.storeScene(1)
    key('keydown', 'KeyN')
    press('Digit1')
    window.dispatchEvent(new Event('blur'))
    key('keyup', 'KeyN')
    expect(state().steps).toEqual([])
  })

  it('undoes the last change, whichever feature it is of', () => {
    const undone: string[] = []
    const change = (name: string) => ({ at: performance.now(), run: () => undone.push(name) })
    evaluate(tracks('a'))
    mixer.storeScene(2)
    wait(1)
    let latest = change('first')
    const undo = extend('test', { undo: () => latest })
    press('KeyZ')
    expect([undone, Object.keys(state().scenes)]).toEqual([['first'], ['2']])
    wait(1)
    press('KeyZ') // the same one isn't undone again, nor are those before it
    expect([undone, Object.keys(state().scenes)]).toEqual([['first'], ['2']])
    latest = change('second')
    wait(1)
    mixer.clearScene(2)
    press('KeyZ')
    expect([undone, Object.keys(state().scenes)]).toEqual([['first'], ['2']])
    undo()
  })
})
