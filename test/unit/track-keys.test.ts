import { note } from '@strudel/core'
import { describe, expect, it } from 'vitest'
import { startEvaluation, evaluate, install, SETTLE, state, useMixer, wait } from './helpers'

useMixer()

const g = globalThis as any
const stored = () => JSON.parse(localStorage.getItem('mixer-scenes') ?? '{}').default

// evaluates blocks, given as [label, code]. The code itself doesn't run, except for the names of its knobs.
type Blocks = [string, string][]
const register = (blocks: Blocks) => () =>
  blocks.forEach(([id, code]) => {
    for (const [, name] of code.matchAll(/knob\('([^']+)/g)) knob(name, 1)
    note('c3').p(id)
  })
const setSource = (blocks: Blocks) => {
  g.strudelMirror ??= { repl: { state: { pending: false } } }
  g.strudelMirror.repl.state.code = blocks.map(([id, code]) => `${id}: ${code}`).join('\n')
}
const run = (...blocks: Blocks) => {
  setSource(blocks)
  evaluate(register(blocks))
}
const fail = (...blocks: Blocks) => {
  setSource(blocks)
  g.strudelMirror.repl.state.evalError = new Error('typo')
  evaluate(register(blocks))
  delete g.strudelMirror.repl.state.evalError
}
const muted = () => mixer.tracks.map((k) => state().live.muted.has(k))

const A: [string, string] = ['$', 's("bd")']
const B: [string, string] = ['$', 's("hh")']
const C: [string, string] = ['$', 's("cp")']
const D: [string, string] = ['$', 's("sd")']

describe('unnamed tracks', () => {
  it('keep their place when one is added, removed or moved', () => {
    run(A, B, C)
    expect(mixer.tracks).toEqual(['$0', '$1', '$2'])
    mixer.mute(2)
    run(D, A, B, C)
    expect(muted()).toEqual([false, false, true, false])
    run(B, C)
    expect(muted()).toEqual([true, false])
    run(C, D, B)
    expect(muted()).toEqual([false, false, true])
  })

  it('keep it when their code is edited', () => {
    run(A, B, C)
    mixer.mute(2)
    run(A, ['$', 's("hh*8")'], C)
    expect(muted()).toEqual([false, true, false])
    run(A, D, ['$', 's("hh*8")'], ['$', 's("cp*2")'])
    expect(muted()).toEqual([false, false, true, false])
  })

  it('tell apart blocks with the same code by their order', () => {
    run(A, A, B)
    mixer.mute(2)
    run(D, A, A, B)
    expect(muted()).toEqual([false, false, true, false])
  })

  it('come back to their place after they were commented out', () => {
    run(A, B, C)
    mixer.mute(2)
    mixer.storeScene(1)
    run(A, C)
    expect(muted()).toEqual([false, false])
    run(D, A, C)
    run(D, A, B, C)
    expect(muted()).toEqual([false, false, true, false])
    mixer.unmuteAll()
    mixer.recallScene(1)
    expect(muted()).toEqual([false, false, true, false])
  })

  it('do not get what was stored for another one', () => {
    run(A, B)
    mixer.mute(2)
    run(A)
    run(A, C, D)
    expect(muted()).toEqual([false, false, false])
  })

  it('get a low number again once nothing is stored for the one before', () => {
    run(A, B)
    run(A)
    run(A, C)
    expect(mixer.tracks).toEqual(['$0', '$1'])
  })

  it('keep their place across a page reload', () => {
    run(A, B)
    mixer.mute(2)
    mixer.storeScene(1)
    run(C, A, B)
    g.__mixerCleanup()
    for (const k of Object.keys(g)) if (/^__mixer/.test(k)) delete g[k]
    install()
    run(C, A, B)
    mixer.recallScene(1)
    expect(muted()).toEqual([false, false, true])
  })

  it('keep their marker', () => {
    run(A, ['_$', B[1]])
    expect(muted()).toEqual([false, true])
    mixer.unmute(2)
    run(C, A, ['_$', B[1]])
    expect(muted()).toEqual([false, false, false])
  })

  it('are not mixed up with those of another pattern', () => {
    sessionStorage.setItem('activePattern', 'one')
    sessionStorage.setItem('viewingPatternData', JSON.stringify({ id: 'one' }))
    run(A, B)
    mixer.mute(2)
    mixer.storeScene(1)
    sessionStorage.setItem('viewingPatternData', JSON.stringify({ id: 'two' }))
    setSource([C, D])
    startEvaluation(register([C, D]))
    sessionStorage.setItem('activePattern', 'two')
    wait(SETTLE)
    expect(mixer.tracks).toEqual(['$0', '$1'])
    sessionStorage.setItem('viewingPatternData', JSON.stringify({ id: 'one' }))
    setSource([C, A, B])
    startEvaluation(register([C, A, B]))
    sessionStorage.setItem('activePattern', 'one')
    wait(SETTLE)
    mixer.recallScene(1)
    expect(muted()).toEqual([false, false, true])
  })
})

const bass = (name: string): [string, string] => [name, `note("c").lpf(knob('${name}.cut', 1))`]

describe('renamed tracks', () => {
  it('take their mutes, solos, scenes and knobs along', () => {
    run(bass('bass'), A)
    mixer.mute('bass')
    mixer.set('bass.cut', 2)
    mixer.storeScene(1)
    run(bass('lead'), A)
    expect([...state().live.muted]).toEqual(['lead'])
    expect(state().live.params).toEqual({ 'lead.cut': 2 })
    expect([...state().saved.muted]).toEqual(['lead'])
    expect(stored()[1]).toEqual({ muted: ['lead'], soloed: [], params: { 'lead.cut': 2 } })
  })

  it('are muted from their first note', () => {
    run(A, B)
    mixer.mute(2)
    const renamed: Blocks = [A, ['hats', B[1]]]
    setSource(renamed)
    startEvaluation(register(renamed))
    expect(state().live.muted.has('hats')).toBe(true)
    expect(state().live.muted.has('$1')).toBe(true) // still playing
    wait(SETTLE)
    expect([...state().live.muted]).toEqual(['hats'])
  })

  it('can get a name, and lose it again', () => {
    run(A, B)
    mixer.solo(2)
    run(A, ['hats', B[1]])
    expect([...state().live.soloed]).toEqual(['hats'])
    run(A, B)
    expect([...state().live.soloed]).toEqual([mixer.tracks[1]])
  })

  it('stay as they are when the code has an error', () => {
    run(bass('bass'), A)
    mixer.mute('bass')
    mixer.set('bass.cut', 2)
    mixer.storeScene(1)
    fail(bass('lead'), A)
    expect([...state().live.muted]).toEqual(['bass'])
    expect(state().live.params).toEqual({ 'bass.cut': 2 })
    expect(state().scenes[1]).toEqual({ muted: ['bass'], soloed: [], params: { 'bass.cut': 2 } })
    run(bass('lead'), A)
    expect([...state().live.muted]).toEqual(['lead'])
  })

  it('do not take anything along when in doubt', () => {
    run(['a', A[1]], ['b', A[1]])
    mixer.mute('a')
    run(['c', A[1]], ['d', A[1]])
    expect(muted()).toEqual([false, false])
    // the code changed too
    run(['e', B[1]])
    mixer.mute('e')
    run(['f', C[1]])
    expect(muted()).toEqual([false])
  })

  it('leave a knob where it is when only the track was renamed', () => {
    run(['bass', "note('c').lpf(knob('bass.cut', 1))"])
    mixer.set('bass.cut', 2)
    run(['lead', "note('c').lpf(knob('bass.cut', 1))"])
    expect(state().live.params).toEqual({ 'bass.cut': 2 })
  })

  it('keep a marker that was overruled', () => {
    run(['_a', A[1]])
    mixer.unmute('a')
    run(['_b', A[1]])
    expect(muted()).toEqual([false])
  })
})
