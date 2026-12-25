import { describe, expect, it } from 'vitest'
import { blocksOf } from '../../src/mixer/source'

const blocks = (source: string) => blocksOf(source, (id) => id.replace(/^_/, ''))
const ids = (source: string) => blocks(source).map(({ id }) => id)
const code = (source: string) => blocks(source)[0].code

describe('the blocks of the code', () => {
  it('are its labels, in order', () => {
    expect(ids('setcps(1)\n$: s("bd")\nbass: note("c")\n  .lpf(200)\n_hats: s("hh*8"); S$: s("cp")')).toEqual([
      '$',
      'bass',
      '_hats',
      'S$',
    ])
  })

  it('are not what only looks like one', () => {
    const source = [
      '// off: s("bd")',
      '/* off: s("bd")\noff: s("bd") */',
      'const x = { a: 1,\n b: 2 }',
      'const y = x ?\n a\n : b',
      'const z = `\nnot: ${ `\nnot: ${ { a: 1 }.a }` }\nnot: `',
      "const q = 'it\\'s\\nnot: '",
      'const r = "a: b".replace(/["`]a: /g, "")',
      'a: s("bd*<4 8>") // the only one',
      'function f() {\n  inner: for (;;) break inner\n}',
    ].join('\n')
    expect(ids(source)).toEqual(['a'])
  })

  it('end where the next statement starts', () => {
    const alone = code('a: s("bd")\n  .fast(2)')
    expect(code('a: s("bd")\n  .fast(2)\nconst x = 1')).toBe(alone)
    expect(code('a: s("bd")\n\n  // faster\n  .fast( 2 );\nall(x => x)')).toBe(alone)
    expect(code('a: s("bd")\n  .fast(3)')).not.toBe(alone)
    expect(code('a: s("b d")\n  .fast(2)')).not.toBe(alone)
  })

  it('are recognized when their knobs are renamed with them', () => {
    const [a] = blocks("bass: note('c').lpf(knob('bass.cut', 1)).gain(knob('main.gain', 1))")
    const [b] = blocks("_lead: note('c').lpf(knob('lead.cut', 1)).gain(knob('main.gain', 1))")
    expect(a.code).not.toBe(b.code)
    expect(a.body).toBe(b.body)
  })

  it('can be read from unfinished code', () => {
    expect(ids('a: s("bd')).toEqual(['a'])
    expect(ids('a: s(`bd ${')).toEqual(['a'])
    expect(ids('')).toEqual([])
  })
})
