import { extensions } from './extensions'
import { valIn } from './range'

// a word of the code. In double quotes, Strudel makes a pattern of it.
export type Word = string | Pattern
export const wordOf = (word: Word) => (typeof word === 'string' ? word : String(word.queryArc(0, 0)[0]?.value ?? ''))

// Signals that follow something that is heard. By themselves, they are read when a note is planned. With the mixer,
// notes that ring follow them too.
export const following = (pat: Pattern, key: string, read: () => number) =>
  extensions().find((x) => x.follow)?.follow!(pat, 'heard:' + key, read) ?? pat

// `read` gives a level from 0 to 1, and `caller` is the function that the code called
export function levelSignal(caller: string, key: string, read: () => number, min = 0, max = 1, shape: Word = 'lin') {
  let curve = wordOf(shape) === 'log' ? ('log' as const) : ('lin' as const)
  if (curve === 'log' && (min <= 0 || max <= 0)) {
    console.warn(`${caller}: log curve needs min > 0 and max > 0, using linear`)
    curve = 'lin'
  }
  const value = () => valIn({ min, max, curve }, read())
  return following(signal(value), [key, min, max, curve].join(':'), value)
}
