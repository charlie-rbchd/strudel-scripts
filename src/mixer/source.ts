// The blocks of a piece of code (`name: pattern`), to recognize a track by after its name or place changed.
// This only reads what it needs for that. Strudel itself parses the code.

export interface Block {
  id: string // the label, with its markers
  code: string // a short stand-in for the code, the same for as long as only comments and spacing change
  body: string // the same, but without the name of the track in the names of its own knobs
}

interface Token {
  text: string
  newline: boolean // it is the first of its line
}

const WORD = /[\p{ID_Start}$_][\p{ID_Continue}$]*/uy
const NUMBER = /\d[\w.]*/y
const STRING = /'(?:\\[^]|[^\\'])*'|"(?:\\[^]|[^\\"])*"/y
const SKIP = /\s+|\/\/.*|\/\*[^]*?\*\//y
const REGEX = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/y

// where a `template` ends, with any code that is inside its ${}
function templateEnd(source: string, from: number): number {
  let depth = 0
  for (let i = from + 1; i < source.length; i++) {
    const c = source[i]
    if (c === '\\') i++
    else if (depth === 0) {
      if (c === '`') return i + 1
      if (c === '$' && source[i + 1] === '{') {
        depth = 1
        i++
      }
    } else if (c === '`') i = templateEnd(source, i) - 1
    else if (c === '{') depth++
    else if (c === '}') depth--
  }
  return source.length
}

const isWord = (text?: string) => !!text && /^[\p{ID_Start}$_]/u.test(text)
const endsExpression = (text?: string) => !!text && /[\p{ID_Continue}$)\]}'"`/]$/u.test(text)

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let newline = true
  let i = 0
  const read = (pattern: RegExp) => {
    pattern.lastIndex = i
    return pattern.exec(source)?.[0]
  }
  while (i < source.length) {
    const skipped = read(SKIP)
    if (skipped) {
      newline ||= skipped.includes('\n')
      i += skipped.length
      continue
    }
    const text =
      read(WORD) ??
      read(NUMBER) ??
      read(STRING) ??
      (source[i] === '`' ? source.slice(i, templateEnd(source, i)) : undefined) ??
      (endsExpression(tokens.at(-1)?.text) ? undefined : read(REGEX)) ?? // or else it divides
      source[i]
    tokens.push({ text, newline })
    newline = false
    i += text.length
  }
  return tokens
}

// two 32-bit hashes (FNV-1a) in one, since it is stored for every track
function hash(text: string): string {
  let [a, b] = [0x811c9dc5, 0x01000193]
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193)
    b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b) ^ (b >>> 13)
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}

// `nameOf` gives the name of the track without the markers of the label
export function blocksOf(source: string, nameOf: (id: string) => string): Block[] {
  const tokens = tokenize(source)
  const blocks: { id: string; tokens: string[] }[] = []
  let open: string[] | null = null // the code of the block we are in
  let depth = 0
  tokens.forEach(({ text, newline }, i) => {
    const before = tokens[i - 1]?.text
    if (depth === 0) {
      // a line that starts with a word starts a statement, unless the line before it isn't finished
      const starts = !before || before === ';' || (newline && isWord(text) && endsExpression(before))
      if (starts || text === ';') open = null
      if (starts && isWord(text) && tokens[i + 1]?.text === ':')
        return void blocks.push({ id: text, tokens: (open = []) })
    }
    if ('([{'.includes(text)) depth++
    if (')]}'.includes(text)) depth--
    open?.push(text)
  })
  return blocks.map(({ id, tokens: [, ...code] }) => {
    const own = nameOf(id) + '.'
    const body = code.map((t) => (/^['"`]/.test(t) && t.startsWith(own, 1) ? t[0] + '.' + t.slice(own.length + 1) : t))
    return { id, code: hash(code.join(' ')), body: hash(body.join(' ')) }
  })
}
