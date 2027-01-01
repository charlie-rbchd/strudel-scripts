import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { type GridNote, nameOf, toCode } from '../../src/jam/notation'
import { createNoteRecorder, type Timing } from '../../src/jam/note-recorder'

const n = (note: string, step: number, length = 1, velocity = 1): GridNote => ({ note, step, length, velocity })

describe('the notation of what you played', () => {
  const code = (steps: number, grid: number, ...notes: GridNote[]) => toCode({ notes, steps, grid })

  it('names notes as Strudel does', () => {
    expect([0, 47, 48, 60, 61, 63, 70].map(nameOf)).toEqual(['c-1', 'b2', 'c3', 'c4', 'c#4', 'eb4', 'bb4'])
  })
  it('is a plain sequence for one cycle, with as few steps as it can', () => {
    expect(code(16, 16, n('c4', 0, 4), n('e4', 4, 4), n('g4', 12, 4))).toBe('note("c4 e4 ~ g4")')
    expect(code(4, 4, n('c4', 0, 4))).toBe('note("c4")')
  })
  it('goes around for any other length', () => {
    expect(code(5, 8, n('c4', 0), n('e4', 1, 3))).toBe('note("<c4 e4@3 ~>*8")')
    expect(code(32, 16, n('c4', 0, 8), n('g4', 16, 16))).toBe('note("<c4 ~ g4@2>*2")')
  })
  it('has no speed for one step in a cycle', () => {
    expect(code(64, 16, n('c4', 0, 32), n('g4', 32, 32))).toBe('note("<c4@2 g4@2>")')
  })
  it('makes chords, and voices next to each other for what overlaps', () => {
    expect(code(4, 4, n('c4', 0), n('e4', 0), n('g4', 2, 2))).toBe('note("[c4,e4] ~ g4@2")')
    expect(code(4, 4, n('c3', 0, 4), n('e4', 1), n('g4', 2))).toBe('note("c3, ~ e4 g4 ~")')
  })
  it('lets notes follow each other that overlap a little, and the same note start again', () => {
    expect(code(4, 4, n('c4', 0, 2), n('e4', 1, 3))).toBe('note("c4 e4@3")')
    expect(code(8, 8, n('c4', 0, 8), n('c4', 4, 2), n('c4', 4, 1))).toBe('note("c4@2 c4 ~")')
  })
  it('ends with the phrase', () => {
    expect(code(4, 4, n('c4', 3, 9))).toBe('note("~@3 c4")')
  })
  it('has the velocity once when it is always the same, and not at all when it is 1', () => {
    expect(code(4, 4, n('c4', 0, 1, 0.8), n('e4', 2, 2, 0.8))).toBe('note("c4 ~ e4@2").velocity(.8)')
    expect(code(3, 3, n('c3', 0, 3, 0.5), n('e4', 1, 2, 0.5))).toBe('note("c3, ~ e4@2").velocity(.5)')
  })
  it('has it where it changes', () => {
    expect(code(4, 4, n('c4', 1, 1, 0.8), n('e4', 2, 2))).toBe('note("~ c4 e4@2").velocity(".8 1")')
    const notes = [n('c4', 0, 1, 0.8), n('e4', 1, 1, 0.8), n('g4', 2), n('c4', 5)]
    expect(code(8, 4, ...notes)).toBe('note("<c4 e4 g4 ~@2 c4 ~@2>*4").velocity("<.8 1@3>*2")')
    expect(code(3, 3, n('c3', 0, 3, 0.5), n('e4', 1, 2))).toBe('stack(note("c3").velocity(.5), note("~ e4@2"))')
  })
})

describe('recording what you play', () => {
  let time = 0 // one cycle per second
  const scheduler = { started: true, cps: 1, latency: 0, now: () => time, getTime: () => time }
  let recorder: ReturnType<typeof createNoteRecorder>
  beforeEach(() => {
    Object.assign(globalThis, { strudelMirror: { repl: { scheduler } } })
    recorder = createNoteRecorder()
  })
  afterEach(() => void Reflect.deleteProperty(globalThis, 'strudelMirror'))
  const play = (note: number, from: number, to: number) => {
    time = from
    recorder.press('k' + note, note)
    time = to
    recorder.release('k' + note)
  }
  const starts = (from: number, to: number) => recorder.repeated(from, to).map(({ step, grid }) => step / grid)

  it('goes by step: chords, rests, and steps that get longer', () => {
    recorder.start('steps')
    play(60, 0, 0)
    recorder.rest()
    recorder.press('a', 64)
    recorder.press('b', 67)
    recorder.release('a')
    recorder.rest()
    recorder.release('b')
    play(72, 0, 0)
    recorder.undo()
    expect(recorder.settings().step).toBe(5)
    expect(toCode(recorder.finish()!)).toBe('note("<c4 ~ [e4,g4]@2>*16")')
  })
  it('has steps of up to a cycle', () => {
    recorder.start('steps')
    for (let i = 0; i < 20; i++) recorder.changeGrid(-1)
    expect(recorder.settings().size).toBe(1)
    play(60, 0, 0)
    recorder.press('a', 63)
    recorder.rest()
    recorder.release('a')
    expect(toCode(recorder.finish()!)).toBe('note("<c4 eb4@2>")')
    expect(starts(3, 7).sort()).toEqual([3, 4, 6])
  })
  it('fits all steps in one cycle, or has them straight or in triplets', () => {
    const fiveSteps = (...change: (() => void)[]) => {
      recorder = createNoteRecorder()
      recorder.start('steps')
      for (const note of [60, 62, 64, 65]) play(note, 0, 0)
      recorder.rest()
      change.forEach((fn) => fn())
      return [recorder.settings().size, recorder.settings().timing, toCode(recorder.finish()!)]
    }
    const to = (timing: Timing) => () => recorder.setTiming(timing)
    const longer = () => recorder.changeGrid(-1)
    const steps = 'c4 d4 e4 f4 ~'
    expect(fiveSteps(to('fit'))).toEqual([16, 'fit', `note("${steps}")`])
    expect(fiveSteps(to('triplets'))).toEqual([16, 'triplets', `note("<${steps}>*24")`])
    expect(fiveSteps(to('triplets'), to('fit'), longer)).toEqual([8, 'triplets', `note("<${steps}>*12")`])
    expect(fiveSteps(to('fit'), to('straight'))).toEqual([16, 'straight', `note("<${steps}>*16")`])
    // three steps are the fewest for triplets
    expect(fiveSteps(...Array(9).fill(longer), to('triplets'), longer)).toEqual([2, 'triplets', `note("<${steps}>*3")`])
    expect(fiveSteps(...Array(9).fill(longer), to('triplets'), to('straight'))[0]).toBe(1)
  })
  it('goes around live, on the grid, and each round adds to it', () => {
    recorder.start('live')
    recorder.changeCycles(-1)
    recorder.changeCycles(-1) // one cycle
    play(60, 4.01, 4.24)
    expect([starts(4, 5), starts(5, 7)]).toEqual([[], [5, 6]]) // not again in the round that you played it in
    expect(starts(0, 3)).toEqual([0, 1, 2]) // the music was started again
    play(64, 5.49, 5.77)
    play(67, 5.98, 6.1) // early, for the next round
    recorder.undo()
    expect(toCode(recorder.finish()!)).toBe('note("c4 ~ e4 ~")')
    expect(starts(7, 8)).toEqual([7, 7.5])
    recorder.forget()
    expect(starts(7, 8)).toEqual([])
  })
  it('rounds to the grid that is chosen in the end', () => {
    recorder.start('live')
    recorder.changeCycles(-1)
    recorder.changeCycles(-1)
    play(60, 0.32, 0.65)
    recorder.changeGrid(-1)
    recorder.setTiming('fit') // not for what you play live
    recorder.setTiming('triplets') // 12
    expect(toCode(recorder.finish()!)).toBe('note("~ c4 ~")')
  })
  it('has nothing to write without notes, or when it is dropped', () => {
    recorder.start('live')
    expect(recorder.finish()).toBeNull()
    recorder.start('steps')
    recorder.press('a', 60)
    recorder.cancel()
    expect([recorder.kind(), recorder.finish()]).toEqual([null, null])
  })
})
