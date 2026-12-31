import { readFileSync } from 'node:fs'
import * as strudel from '@strudel/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LISTS, registerRunning, RUNNING_CONTROLS } from '../../src/effects/running'

const MANUAL = readFileSync('MANUAL.md', 'utf8')
const g = globalThis as any
const core = strudel as any
const list = (...values: unknown[]) => core.pure(values) // what a:b is in mini-notation

describe('the controls of the effects', () => {
  let undo: () => void
  beforeAll(() => {
    Object.assign(g, { Pattern: core.Pattern, registerControl: core.registerControl })
    undo = registerRunning(RUNNING_CONTROLS)
  })
  afterAll(() => {
    undo()
    expect('haze' in core.Pattern.prototype).toBe(false)
    expect('grainwear' in core.Pattern.prototype).toBe(false)
  })
  const values = (change: (x: any) => any) =>
    change(core.pure({ note: 48 }))
      .queryArc(0, 1)
      .map(({ value }: { value: unknown }) => value)

  it('take their settings in one string', () => {
    expect(values((x) => x.haze(list(0.5, 0.25, 0.7)))).toEqual([
      { note: 48, haze: 0.5, hazetime: 0.25, hazedecay: 0.7 },
    ])
    expect(values((x) => x.glow(list(0.6, 'c2', 'string')))).toEqual([
      { note: 48, glow: 0.6, glownote: 'c2', glowmodel: 'string' },
    ])
    expect(values((x) => x.grainwear(0.5))).toEqual([{ note: 48, loopwear: 0.5 }])
  })
  it('keep a setting that the string stops before', () => {
    expect(values((x) => x.hazedecay(0.9).haze(list(0.5, 0.25)))).toEqual([
      { note: 48, haze: 0.5, hazetime: 0.25, hazedecay: 0.9 },
    ])
  })
  it('are in the manual in the order of the string', () => {
    for (const [on, settings] of Object.entries(LISTS)) {
      expect(settings!.every((name) => RUNNING_CONTROLS.includes(name))).toBe(true)
      const table = MANUAL.split(`\n| \`${on}\` | |`)[1]?.split('\n\n')[0]
      if (!table) continue // wow, flutter and tapespeed have one setting, and no table
      const rows = [...table.matchAll(/^\| `(\w+)`/gm)].map(([, name]) => name)
      expect(rows.slice(0, settings!.length)).toEqual(settings)
    }
  })
})
