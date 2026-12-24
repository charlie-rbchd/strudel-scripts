import { note } from '@strudel/core'
import { describe, expect, it } from 'vitest'
import { drawnValues, evaluate, key, state, useMixer, values, wait } from './helpers'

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

  it('a tap fills as many slots as asked', () => {
    withFill()
    mixer.setShotLen(2)
    notes(0)
    tap()
    expect([1, 2, 3].map(notes)).toEqual([['alt'], ['alt'], ['main']])
  })

  it('a hold fills until it is released', () => {
    withFill()
    key('keydown', 'KeyF')
    wait(250)
    expect([0, 1].map(notes)).toEqual([['alt'], ['alt']])
    key('keyup', 'KeyF')
    expect(notes(2)).toEqual(['main'])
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

  it('an unused tap expires', () => {
    withFill()
    tap()
    wait(9000)
    expect(notes(0)).toEqual(['main'])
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

  it('follow the step grid', () => {
    mixer.setFillQuant('step', 4)
    evaluate(() => note('main').fast(4).fill(note('alt').fast(4)).p('a'))
    tap()
    expect(notes(0).sort()).toEqual(['alt', 'main', 'main', 'main'])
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
