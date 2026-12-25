import { note } from '@strudel/core'
import { describe, expect, it } from 'vitest'
import {
  evaluate,
  install,
  isOpen,
  newNode,
  orbitNodes,
  orbitOf,
  play,
  startEvaluation,
  SYNC,
  tracks,
  useMixer,
  values,
  wait,
} from './helpers'

useMixer()

describe('orbits', () => {
  it('gives each track its own, starting at 20', () => {
    evaluate(tracks('a', 'b'))
    expect(values('a')[0].orbit).toBe(20)
    expect(values('b')[0].orbit).toBe(21)
  })

  it('respects an orbit set by the pattern', () => {
    evaluate(() => note('c3').set({ orbit: 3 }).p('a'))
    expect(values('a')[0].orbit).toBe(3)
  })

  it('makes room for an orbit that the code uses', () => {
    const own = () => note('c3').set({ orbit: 20 }).p('own')
    const orbits = () => ['a', 'b'].map((n) => values(n)[0].orbit)
    evaluate(tracks('a', 'b'))
    play()
    expect(orbits()).toEqual([20, 21])
    evaluate(() => {
      tracks('a', 'b')()
      own()
    })
    play()
    expect(orbits()).toEqual([22, 21])
    expect(values('own')[0].orbit).toBe(20)
    mixer.mute('own')
    wait(SYNC)
    evaluate(() => {
      tracks('a', 'b')()
      own()
    })
    play()
    expect([isOpen(20), isOpen(22)]).toEqual([false, true])
    evaluate(tracks('a', 'b', 'c')) // the code no longer uses it
    play()
    expect(values('c')[0].orbit).toBe(20)
  })

  it('reuses the orbit of a deleted track', () => {
    evaluate(tracks('a', 'b'))
    play()
    evaluate(tracks('b'))
    evaluate(tracks('b', 'c'))
    play()
    expect(orbitOf('c')).toBe(20)
  })
})

describe('gates', () => {
  it('close for muted tracks', () => {
    evaluate(tracks('a', 'b'))
    play()
    mixer.mute('b')
    wait(SYNC)
    expect([isOpen(20), isOpen(21)]).toEqual([true, false])
    mixer.unmute('b')
    wait(SYNC)
    expect(isOpen(21)).toBe(true)
  })

  it('close for the tracks silenced by a solo', () => {
    evaluate(tracks('a', 'b'))
    play()
    mixer.solo('b')
    wait(SYNC)
    expect([isOpen(20), isOpen(21)]).toEqual([false, true])
  })

  it('stay open while one track of a shared orbit is audible', () => {
    evaluate(() => ['a', 'b'].forEach((n) => note('c3').set({ orbit: 5 }).p(n)))
    play()
    mixer.mute('a')
    wait(SYNC)
    expect(isOpen(5)).toBe(true)
    mixer.mute('b')
    wait(SYNC)
    expect(isOpen(5)).toBe(false)
  })

  it('leave it to the notes of a muted track to be silent on a shared orbit', () => {
    evaluate(() => ['a', 'b'].forEach((n) => note('c3').set({ orbit: 5, gain: 0.5 }).p(n)))
    play()
    mixer.mute('a')
    expect(values('a')[0].gain).toBe(0)
    expect(values('b')[0].gain).toBe(0.5)
    mixer.unmute('a')
    expect(values('a')[0].gain).toBe(0.5)
    mixer.solo('b')
    expect(values('a')[0].gain).toBe(0)
    mixer.unsolo('b')
    mixer.mute('a')
    mixer.mute('b') // now the gate does it, so that notes can come back while they ring
    expect(values('a')[0].gain).toBe(0.5)
  })

  it('sit between a note and its orbit', () => {
    evaluate(tracks('a'))
    play()
    const voice = newNode()
    const { summingNode } = orbitNodes()[20]
    voice.connect(summingNode)
    expect(voice.outputs).toHaveLength(1)
    expect(voice.outputs[0]).not.toBe(summingNode)
    expect(voice.outputs[0].outputs).toEqual([summingNode])
  })

  it('are there for the very first note of an orbit', () => {
    evaluate(tracks('a'))
    const { summingNode } = (orbitNodes()[20] = { summingNode: newNode() }) // superdough creates the orbit...
    const voice = newNode()
    voice.connect(summingNode) // ...and connects the note right away
    expect(voice.outputs[0]).not.toBe(summingNode)
    values('a')
    mixer.mute('a')
    wait(SYNC)
    expect(voice.outputs[0].gain.value).toBe(0)
  })

  it('let the tails of reverb and delay through', () => {
    evaluate(tracks('a'))
    play()
    const orbit = Object.assign(orbitNodes()[20], {
      reverbNode: newNode(),
      delayNode: Object.assign(newNode(), { delayGain: newNode() }),
    })
    for (const tail of [orbit.reverbNode, orbit.delayNode.delayGain]) {
      tail.connect(orbit.summingNode)
      expect(tail.outputs).toEqual([orbit.summingNode])
    }
  })

  it('silence the first note of a muted track until its gate exists', () => {
    evaluate(tracks('_a'))
    expect(values('a')[0].gain).toBe(0)
    play()
    expect(values('a')[0]).not.toHaveProperty('gain')
    expect(isOpen(20)).toBe(false)
  })

  it('open again on a real teardown, and stay as they are on a re-install', () => {
    evaluate(tracks('a'))
    play()
    mixer.mute('a')
    wait(SYNC)
    const { gate } = __mixerGates.get(orbitNodes()[20].summingNode as any)!
    install()
    wait(SYNC)
    expect(gate.gain.value).toBe(0)
    __mixerCleanup!()
    expect(gate.gain.value).toBe(1)
  })
})

describe('deleting tracks', () => {
  it('keeps a deleted muted track silent while its notes ring out', () => {
    evaluate(tracks('a', 'b'))
    play()
    mixer.mute('b')
    wait(SYNC)
    evaluate(tracks('a'))
    play()
    wait(1000)
    expect(isOpen(21)).toBe(false)
  })

  it('keeps a muted track silent between a re-evaluation and its next note', () => {
    evaluate(tracks('a', 'b'))
    play()
    mixer.mute('b')
    wait(SYNC)
    startEvaluation(tracks('a', 'b'))
    wait(SYNC)
    expect(isOpen(21)).toBe(false)
  })

  it('keeps an audible track open between a re-evaluation and its next note', () => {
    evaluate(tracks('a'))
    play()
    startEvaluation(tracks('a'))
    wait(SYNC)
    expect(isOpen(20)).toBe(true)
  })

  it('opens the orbit again for the next track that gets it', () => {
    evaluate(tracks('a', 'b'))
    play()
    mixer.mute('b')
    evaluate(tracks('a'))
    evaluate(tracks('a', 'c'))
    play()
    expect(orbitOf('c')).toBe(21)
    expect(isOpen(21)).toBe(true)
  })

  it('ignores the solo of a deleted track, until the track is back', () => {
    evaluate(tracks('a', 'b'))
    play()
    mixer.solo('b')
    evaluate(tracks('a'))
    play()
    expect(isOpen(20)).toBe(true)
    evaluate(tracks('a', 'b'))
    play()
    expect(isOpen(20)).toBe(false)
  })

  it('keeps a solo in place while an evaluation is running', () => {
    evaluate(tracks('a', 'b'))
    play()
    mixer.solo('b')
    wait(SYNC)
    startEvaluation(() => {}) // the tracks are not declared yet
    play()
    wait(SYNC)
    expect(isOpen(20)).toBe(false)
  })
})
