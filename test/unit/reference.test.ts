import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EFFECT_DOCS } from '../../src/effects/reference'
import { RUNNING, RUNNING_CONTROLS } from '../../src/effects/running'
import { LIVE_INPUT_DOCS } from '../../src/live-input/reference'
import { MASTER_DOCS } from '../../src/master/reference'
import { MIXER_DOCS } from '../../src/mixer/reference'
import { PATTERN_DOCS } from '../../src/patterns/reference'
import { entryOf, highlight } from '../../src/shared/reference'
import { SYNTH_DOCS } from '../../src/synths/reference'

const ALL = { ...EFFECT_DOCS, ...MASTER_DOCS, ...MIXER_DOCS, ...PATTERN_DOCS, ...SYNTH_DOCS, ...LIVE_INPUT_DOCS }

describe('the reference', () => {
  it('has each function in its own example, and in the manual', () => {
    const manual = readFileSync('MANUAL.md', 'utf8')
    for (const [name, { example }] of Object.entries(ALL)) {
      expect(example).toMatch(new RegExp(`\\b${name}\\b`))
      expect(manual).toMatch(new RegExp(`\\b${name}\\b`))
    }
  })
  it('has the defaults of the effects', () => {
    const controls = Object.assign({}, ...RUNNING.map(({ controls }) => controls))
    for (const name of RUNNING_CONTROLS) expect(EFFECT_DOCS).toHaveProperty(name)
    for (const [name, { args = {} }] of Object.entries(EFFECT_DOCS)) {
      const [, otherwise] = Object.values(args)[0] ?? []
      if (typeof otherwise === 'number' && controls[name]) expect([name, otherwise]).toEqual([name, controls[name].def])
    }
  })
  it('shows a function as Strudel does', () => {
    const doc = { text: 'Echoes < `haze`', args: { time: ['long', 0.5] as [string, number] }, example: 'haze(".5")' }
    const entry = entryOf('hazetime', { ...doc, synonyms: ['hz'] }, true)
    expect(entry).toMatchObject({ longname: 'Pattern#hazetime', allNames: 'hazetime hz', synonyms_text: 'hz' })
    expect(entry.description).toBe('<p>Echoes &lt; <code>haze</code></p>')
    const text = (html: string) => html.replace(/<[^>]+>/g, '')
    expect(text(entry.syntaxHtml)).toBe('pattern.hazetime(time)\npattern.hz(time)')
    expect(text(entry.paramsHtml[0])).toBe('time : number | Pattern = 0.5')
  })
  it('keeps the code as it is', () => {
    const code = 'a: s("bd <hh>").fill(x => x.ply(2)).gain(-.5) // softer & "so"'
    const plain = highlight(code).replace(/<[^>]+>/g, '')
    expect(plain.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')).toBe(code)
  })
})
