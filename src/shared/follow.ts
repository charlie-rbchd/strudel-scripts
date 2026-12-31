import { extensions } from './extensions'

// a word of the code. In double quotes, Strudel makes a pattern of it.
export type Word = string | Pattern
export const wordOf = (word: Word) => (typeof word === 'string' ? word : String(word.queryArc(0, 0)[0]?.value ?? ''))

// Signals that follow something that is heard. By themselves, they are read when a note is planned. With the mixer,
// notes that ring follow them too.
export const following = (pat: Pattern, key: string, read: () => number) =>
  extensions().find((x) => x.follow)?.follow!(pat, 'heard:' + key, read) ?? pat
