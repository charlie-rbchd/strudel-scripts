import type { FeatureContext } from '../feature'

// Our functions in the reference panel of Strudel, next to its own. Strudel has no way to add to that list, but it is an
// object that its components pass on, and React keeps what a component got on the elements of the page. When an update of
// Strudel changes that, ours are missing there, and nothing else.

type Arg = [text: string, otherwise?: number | string, type?: string]
export interface Doc {
  text: string // with `code` between backticks
  args?: Record<string, Arg> // numbers, unless they have a type
  syntax?: string // for what isn't called as a function
  example: string
  synonyms?: string[]
}
export type Docs = Record<string, Doc>

// what the panel shows, as Strudel makes it from its own comments
interface Entry {
  name: string
  longname: string
  allNames: string // for the search
  synonyms: string[]
  synonyms_text: string
  tags: string[]
  description: string
  syntaxHtml: string
  params: { name: string; description: string }[]
  paramsHtml: string[]
  examples: string[]
  examplesHtml: string[]
}
type Entries = Record<string, Entry>

const TAG = 'strudel-scripts'
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const prose = (text: string) => escape(text).replace(/`([^`]+)`/g, '<code>$1</code>')

// in the colors that Strudel gives the code of its own
const COLORS = { string: '#C3E88D', number: '#F78C6C', call: '#82AAFF', sign: '#89DDFF', comment: '#545454' }
const TOKENS =
  /(?<comment>\/\/.*)|(?<string>"[^"]*"|'[^']*')|(?<number>(?<!\w)-?(?:\d+\.?\d*|\.\d+))|(?<call>[a-z]\w*(?=\())|(?<sign>[.,:|=*/+-]|=>)/gi
export const highlight = (code: string) => {
  let html = ''
  let end = 0
  for (const { 0: text, index, groups = {} } of code.matchAll(TOKENS)) {
    const kind = Object.keys(COLORS).find((name) => groups[name] !== undefined) as keyof typeof COLORS
    html += `${escape(code.slice(end, index))}<span style="color:${COLORS[kind]}">${escape(text)}</span>`
    end = index + text.length
  }
  html += escape(code.slice(end))
  return `<pre class="shiki" style="background-color:#212121;color:#EEFFFF"><code>${html}</code></pre>`
}

export function entryOf(name: string, { text, args = {}, syntax, example, synonyms = [] }: Doc, isMethod: boolean) {
  const names = [name, ...synonyms]
  const call = (name: string) => `${isMethod ? 'pattern.' : ''}${name}(${Object.keys(args).join(', ')})`
  const params = Object.entries(args)
  const entry: Entry = {
    name,
    longname: (isMethod ? 'Pattern#' : '') + name,
    allNames: names.join(' '),
    synonyms,
    synonyms_text: synonyms.join(', '),
    tags: [TAG],
    description: `<p>${prose(text).replace(/\n/g, '</p><p>')}</p>`,
    syntaxHtml: highlight(syntax ?? names.map(call).join('\n')),
    params: params.map(([name, [text]]) => ({ name, description: escape(text) })),
    paramsHtml: params.map(([name, [, otherwise, type = 'number | Pattern']]) =>
      highlight(`${name} : ${type}${otherwise === undefined ? '' : ` = ${otherwise}`}`),
    ),
    examples: [example],
    examplesHtml: [highlight(example)],
  }
  return entry
}

interface Fiber {
  memoizedProps?: { docs?: Entries } | null
  return?: Fiber | null
}
// the list of the panel, also while it is closed
function find() {
  for (const element of document.querySelectorAll('body *')) {
    const key = Object.keys(element).find((key) => key.startsWith('__reactFiber'))
    let fiber: Fiber | null | undefined = key ? (element as unknown as Record<string, Fiber>)[key] : null
    while (fiber && !fiber.memoizedProps?.docs) fiber = fiber.return
    if (fiber) return fiber.memoizedProps!.docs
  }
}

const WAIT = 500 // milliseconds
export function addToReference(rt: FeatureContext, docs: Docs) {
  let undo = () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  const add = (tries: number) => {
    const list = find()
    if (!list?.['Pattern#lpf']) {
      if (tries > 0) timer = setTimeout(() => add(tries - 1), WAIT) // the page may still be loading
      return
    }
    const added = Object.entries(docs).map(([name, doc]) => {
      const entry = entryOf(name, doc, name in Pattern.prototype)
      // the panel can't have two with the same name, such as `open`, which is a signal in Strudel
      if (Object.values(list).some((other) => other.name === name && !other.tags?.includes(TAG)))
        entry.name = '.' + name
      list[entry.longname] = entry
      return entry
    })
    undo = () =>
      added.forEach((entry) => {
        if (list[entry.longname] === entry) Reflect.deleteProperty(list, entry.longname)
      })
  }
  add(20)
  rt.onCleanup(() => {
    clearTimeout(timer)
    undo()
  })
}
