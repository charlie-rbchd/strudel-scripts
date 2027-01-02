import * as core from '@strudel/core'
import { note } from '@strudel/core'
import { describe, expect, it } from 'vitest'
import { extensions } from '../../src/shared/extensions'
import {
  dock,
  drawnValues,
  evaluate,
  evaluateWithError,
  key,
  playing,
  press,
  releaseAlt,
  state,
  useMixer,
  values,
  wait,
} from './helpers'

useMixer()

const notes = (cycle: number) => values('a', cycle).map((v) => v.note)
const withFill = () => evaluate(() => note('main').fill(note('alt')).p('a'))
const tap = () => {
  key('keydown', 'KeyF')
  wait(50)
  key('keyup', 'KeyF')
}

describe('fills', () => {
  it('play the main events when no fill is on', () => {
    withFill()
    expect(notes(0)).toEqual(['main'])
  })

  it('leave no marker on the events', () => {
    withFill()
    expect(Object.keys(values('a')[0]).sort()).toEqual(['note', 'orbit'])
  })

  it('a tap fills one slot', () => {
    withFill()
    notes(0)
    tap()
    expect([1, 2, 3].map(notes)).toEqual([['alt'], ['main'], ['main']])
  })

  it('a hold fills until it is released', () => {
    withFill()
    key('keydown', 'KeyF')
    wait(250)
    expect([0, 1].map(notes)).toEqual([['alt'], ['alt']])
    key('keyup', 'KeyF')
    expect(notes(2)).toEqual(['main'])
  })

  it('a hold ends when the window loses focus, and a tap is none then', () => {
    withFill()
    key('keydown', 'KeyF')
    wait(250)
    expect(notes(0)).toEqual(['alt'])
    window.dispatchEvent(new Event('blur'))
    expect(notes(1)).toEqual(['main'])
    key('keydown', 'KeyF')
    window.dispatchEvent(new Event('blur'))
    expect(notes(2)).toEqual(['main'])
  })

  it('leave a slot as it was that is only asked for after the next one', () => {
    withFill()
    notes(0)
    key('keydown', 'KeyF')
    wait(250)
    expect([2, 1].map(notes)).toEqual([['alt'], ['main']])
    key('keyup', 'KeyF')
    expect([4, 3].map(notes)).toEqual([['main'], ['alt']])
  })

  it('only remember the last slots', () => {
    evaluate(() => note('main').fill(note('alt').perFill()).p('a'))
    for (let cycle = 0; cycle < 300; cycle++) notes(cycle)
    const sizes = [__mixerFillState!.get('a')!.hist.size, __mixerFillCount!.bySlot.size]
    sizes.forEach((size) => expect(size).toBeLessThan(100))
  })

  it('never change a slot that was already decided', () => {
    withFill()
    notes(0)
    tap()
    expect(notes(0)).toEqual(['main'])
  })

  it('are not decided by drawing code that looks ahead', () => {
    withFill()
    ;[0, 1, 2].forEach((cycle) => drawnValues('a', cycle))
    tap()
    drawnValues('a', 0)
    expect([0, 1].map(notes)).toEqual([['alt'], ['main']])
    expect(drawnValues('a', 0)[0].note).toBe('alt') // drawn the way it was played
  })

  it('start over with the playback, however soon that is', () => {
    withFill()
    notes(0)
    tap()
    expect([1, 2, 3].map(notes)).toEqual([['alt'], ['main'], ['main']])
    wait(300) // stopped, and started again
    expect([0, 1].map(notes)).toEqual([['main'], ['main']])
    tap()
    expect([2, 3].map(notes)).toEqual([['alt'], ['main']])
  })

  it('an unused tap expires', () => {
    withFill()
    tap()
    wait(9000)
    expect(notes(0)).toEqual(['main'])
  })

  it('tell which controls they have before one is on', () => {
    const inFills = () => [...extensions().find((x) => x.inFills)!.inFills!(state().orbitOf.a)]
    evaluate(() =>
      note('main')
        .fill((x: any) => x.lpf(1))
        .p('a'),
    )
    values('a', 0)
    expect(inFills()).toContain('cutoff')
    evaluate(() => note('main').p('a'))
    values('a', 0)
    expect(inFills()).toEqual([])
  })

  it('are still shown when the code has an error after that', () => {
    const shown = () => dock().cells.map((cell) => cell.textContent!.includes('fill'))
    const code = () => {
      note('main').p('a')
      note('main').fill(note('alt')).p('b')
    }
    evaluate(code)
    expect(shown()).toEqual([false, true])
    const before = playing()
    evaluateWithError(() => note('main').p('a'))
    before.forEach((pat) => pat.queryArc(1, 2, { cyclist: 'cyclist' })) // the code from before plays on
    expect(shown()).toEqual([false, true])
  })

  it('fillAdd plays on top, fillSet replaces values', () => {
    evaluate(() => {
      note('main').fillAdd(note('extra')).p('a')
      note('main').fillSet(note('locked')).p('b')
    })
    expect(notes(0)).toEqual(['main'])
    expect(values('b', 0)[0].note).toBe('main')
    tap()
    expect(notes(1).sort()).toEqual(['extra', 'main'])
    expect(values('b', 1)[0].note).toBe('locked')
  })

  it('can be on a part of the value', () => {
    evaluate(() => {
      const { n, reify, sequence } = core as any
      n(sequence(0, 1).fill(sequence(2, 3)))
        .lpf(reify(500).fill(5000))
        .p('a')
    })
    const heard = (cycle: number) => values('a', cycle).map(({ n, cutoff }) => [n, cutoff])
    expect(heard(0)).toEqual([
      [0, 500],
      [1, 500],
    ])
    tap()
    expect(heard(1)).toEqual([
      [2, 5000],
      [3, 5000],
    ])
  })

  it('can come after another one', () => {
    evaluate(() => {
      note('main').fill(note('first')).fill(note('second')).p('a')
      note('main')
        .fillAdd(note('extra'))
        .fill((x: any) => x.gain(0.5))
        .p('b')
    })
    const heard = (cycle: number) => ['a', 'b'].map((id) => values(id, cycle).map((v) => v.note))
    expect(heard(0)).toEqual([['main'], ['main']])
    tap()
    expect(heard(1)).toEqual([['second'], ['main', 'extra']])
  })

  it('can be made from the track, and follow it', () => {
    evaluate(() => {
      const main = (core as any).cat('c', 'e').note()
      main
        .fill((x: any) => x.fast(2))
        .gain(0.5)
        .p('a')
      main.fillAdd((x: any) => x.s('extra')).p('b')
    })
    const heard = (id: string, cycle: number) => values(id, cycle).map(({ note, s, gain }) => [note, s, gain])
    expect(heard('a', 0)).toEqual([['c', undefined, 0.5]])
    expect(heard('b', 0)).toEqual([['c', undefined, undefined]])
    tap()
    expect(heard('a', 1).map(([note]) => note)).toEqual(['c', 'e']) // cycles 2 and 3 of the track, twice as fast
    expect(heard('a', 1).map(([, , gain]) => gain)).toEqual([0.5, 0.5]) // what comes after goes for both
    expect(heard('b', 1)).toEqual([
      ['e', undefined, undefined],
      ['e', 'extra', undefined],
    ])
    expect(heard('a', 2)).toEqual([['c', undefined, 0.5]])
  })

  it('follow the step grid', () => {
    mixer.setFillQuant('step', 4)
    evaluate(() => note('main').fast(4).fill(note('alt').fast(4)).p('a'))
    tap()
    expect(notes(0).sort()).toEqual(['alt', 'main', 'main', 'main'])
  })

  describe('perFill', () => {
    const { cat, s } = core as any
    const sounds = (id: string, ...cycles: number[]) => cycles.map((c) => values(id, c).map((v) => v.s ?? v.note))

    it('moves on to the next cycle of a pattern with each fill', () => {
      evaluate(() =>
        note('main')
          .fill(cat(note('x'), note('y'), note('z')).perFill())
          .p('a'),
      )
      expect(sounds('a', 0)).toEqual([['main']])
      const seen = [1, 3, 5, 7].map((cycle) => {
        tap()
        return sounds('a', cycle, cycle + 1).flat()
      })
      expect(seen).toEqual([
        ['x', 'main'],
        ['y', 'main'],
        ['z', 'main'],
        ['x', 'main'],
      ])
    })

    it('counts each cycle of a held fill, and two taps in a row as two', () => {
      evaluate(() =>
        note('main')
          .fill(cat(note('x'), note('y'), note('z')).perFill())
          .p('a'),
      )
      key('keydown', 'KeyF')
      wait(250)
      expect(sounds('a', 0, 1, 2, 3).flat()).toEqual(['x', 'y', 'z', 'x'])
      key('keyup', 'KeyF')
      tap()
      expect(sounds('a', 4).flat()).toEqual(['y'])
      tap()
      expect(sounds('a', 5, 6).flat()).toEqual(['z', 'main'])
    })

    it('moves on with the cycle of a held fill, also on a finer grid', () => {
      mixer.setFillQuant('step', 4)
      evaluate(() =>
        note('main')
          .fast(4)
          .fill(
            cat(note('x'), note('y'), note('z'))
              .perFill()
              .struct((core as any).sequence(1, 1, 1, 1)),
          )
          .p('a'),
      )
      expect(notes(0)).toEqual(Array(4).fill('main'))
      key('keydown', 'KeyF')
      wait(250)
      expect([1, 2, 3].map(notes)).toEqual(['x', 'y', 'z'].map((v) => Array(4).fill(v)))
      key('keyup', 'KeyF')
      expect(notes(4)).toEqual(Array(4).fill('main'))
    })

    it('changes a track without fills after each one, and all tracks alike', () => {
      evaluate(() => {
        cat(s('x'), s('y')).perFill().p('a')
        cat(s('x'), s('y')).perFill().p('b')
        note('main').p('c')
      })
      expect([sounds('a', 0), sounds('b', 0)].flat(2)).toEqual(['x', 'x'])
      tap()
      expect([sounds('a', 1), sounds('b', 1)].flat(2)).toEqual(['x', 'x'])
      expect([sounds('a', 2, 3), sounds('b', 2, 3)].flat(2)).toEqual(['y', 'y', 'y', 'y'])
    })

    it('works on a part of a fill, whatever its speed, and on a finer grid', () => {
      mixer.setFillQuant('step', 4)
      evaluate(() =>
        (note('main') as any)
          .fast(4)
          .fill((x: any) => x.gain(cat(1, 2).perFill()).fast(2))
          .p('a'),
      )
      const gains = (cycle: number) => values('a', cycle).map((v) => v.gain)
      expect(gains(0)).toEqual(Array(4).fill(undefined))
      tap()
      expect(gains(1).filter(Boolean)).toEqual([1, 1]) // twice as fast, for a quarter
      tap()
      expect(gains(2).filter(Boolean)).toEqual([2, 2])
    })

    it.each([300, 2000])('goes on after an evaluation, and starts over when playback does after %s ms', (pause) => {
      const code = () =>
        note('main')
          .fill(cat(note('x'), note('y'), note('z')).perFill())
          .p('a')
      evaluate(code)
      notes(0)
      tap()
      expect(sounds('a', 1, 2).flat()).toEqual(['x', 'main'])
      evaluate(code)
      tap()
      expect(sounds('a', 3, 4).flat()).toEqual(['y', 'main'])
      wait(pause)
      tap()
      expect(sounds('a', 0, 1).flat()).toEqual(['x', 'main'])
    })

    it('draws what was played', () => {
      evaluate(() =>
        note('main')
          .fill(cat(note('x'), note('y')).perFill())
          .p('a'),
      )
      tap()
      expect(sounds('a', 0, 1).flat()).toEqual(['x', 'main'])
      expect(drawnValues('a', 0)[0].note).toBe('x')
    })
  })

  describe('of a pattern that is not a track, such as master()', () => {
    const { lpf, s } = core as any
    let effects: any
    const other = (make: () => any) => (effects = extensions().find((x) => x.fills)!.fills!(make, new Set()))
    const heard = (cycle: number) =>
      effects.queryArc(cycle, cycle + 0.01, { heard: true }).map((h: any) => h.value.cutoff)

    it('go on and off with those of the tracks, also when no track has one', () => {
      evaluate(() => {
        other(() => lpf(1).fill(lpf(2)))
        note('main').p('a')
      })
      expect(dock().mode.textContent).toContain('fill cycle')
      expect(dock().cells[0].textContent).not.toContain('fill') // it isn't of the track after it
      notes(0)
      tap()
      expect(heard(0.5)).toEqual([1]) // the scheduler has decided this cycle
      notes(1)
      expect(heard(1)).toEqual([2])
      notes(2)
      expect(heard(1.9)).toEqual([2])
      expect(heard(2)).toEqual([1])
    })

    it('show on the mode line whether they wait or play, but not those of tracks', () => {
      const text = () => /fill cycle/i.exec(dock().mode.textContent!)![0]
      const amber = () => dock().mode.innerHTML.includes('--mx-changed')
      evaluate(() => {
        other(() => lpf(1).fill(lpf(2)))
        note('main').p('a')
      })
      notes(0)
      expect([text(), amber()]).toEqual(['fill cycle', false])
      key('keydown', 'KeyF')
      wait(250)
      expect([text(), amber()]).toEqual(['fill cycle', true])
      notes(1)
      expect([text(), amber()]).toEqual(['FILL cycle', false])
      key('keyup', 'KeyF')
      expect([text(), amber()]).toEqual(['FILL cycle', true])
      notes(2)
      expect([text(), amber()]).toEqual(['fill cycle', false])
      withFill()
      notes(3)
      tap()
      notes(4)
      expect([text(), amber()]).toEqual(['fill cycle', false])
    })

    it('leave a fill that was made before to its track', () => {
      evaluate(() => {
        const pat = note('main').fill(note('alt'))
        other(() => lpf(1))
        pat.p('a')
      })
      expect(dock().cells[0].textContent).toContain('fill')
    })

    it('go on after an evaluation, and are gone when the code no longer has them', () => {
      const code = () => {
        other(() => lpf(1).fill(lpf(2)))
        s('x').p('a')
      }
      evaluate(code)
      notes(0)
      tap()
      notes(1)
      evaluate(code)
      expect(heard(1.5)).toEqual([2])
      evaluate(() => s('x').p('a'))
      expect(dock().mode.textContent).not.toContain('fill')
    })

    it('take turns with perFill, and lock values with fillSet', () => {
      evaluate(() => {
        other(() => lpf(1).fillSet(lpf((core as any).cat(2, 3).perFill())))
        note('main').p('a')
      })
      const seen = [0, 1, 2, 3].map((cycle) => {
        if (cycle % 2) tap()
        notes(cycle)
        return heard(cycle)[0]
      })
      expect(seen).toEqual([1, 2, 1, 3])
    })
  })

  it('go on when the grid changes while it plays', () => {
    withFill()
    mixer.setFillQuant('step', 16)
    for (let cycle = 0; cycle < 10; cycle++) notes(cycle)
    mixer.setFillQuant('cycle')
    tap()
    expect(notes(9)).toEqual(['main']) // already decided
    expect([10, 11].map(notes)).toEqual([['alt'], ['main']])
    mixer.setFillQuant('step', 4)
    tap()
    expect([12, 13].map(notes)).toEqual([['alt'], ['main']])
  })

  it('the grid you stop at applies when alt is released, or before another key', () => {
    withFill()
    press('KeyG')
    press('KeyG')
    expect(dock().mode.textContent).toContain('fill cycle 1/4 1/8 1/16')
    expect(dock().mode.querySelector('[style*=background]')!.textContent).toBe('1/8')
    expect(state().fillQuant).toBe('cycle')
    releaseAlt()
    expect([state().fillQuant, state().fillSteps]).toEqual(['step', 8])
    expect(dock().mode.textContent).toMatch(/fill 1\/8(\s|$)/)
    press('KeyG')
    key('keydown', 'KeyF')
    expect(state().fillSteps).toBe(16)
  })

  it('the grid cycles through its presets', () => {
    const grid = () => [state().fillQuant, state().fillSteps]
    mixer.cycleFillGrid()
    expect(grid()).toEqual(['step', 4])
    mixer.cycleFillGrid()
    expect(grid()).toEqual(['step', 8])
    mixer.cycleFillGrid()
    expect(grid()).toEqual(['step', 16])
    mixer.cycleFillGrid()
    expect(state().fillQuant).toBe('cycle')
  })
})
