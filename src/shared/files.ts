// Files that the browser downloads, or that the user chooses

export function download(name: string, content: Blob) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(content)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000) // the browser reads it after the click
}

// several files. With some time between them, as Chromium drops all after the tenth that start at once.
const BETWEEN = 200 // ms
export const downloadAll = (files: [name: string, content: Blob][]) =>
  files.forEach((file, i) => (i ? setTimeout(() => download(...file), i * BETWEEN) : download(...file)))

// let the user choose files. Never settles when they don't.
export const choose = (accept: string, multiple = false) =>
  new Promise<File[]>((resolve) => {
    const input = document.createElement('input')
    Object.assign(input, { type: 'file', accept, multiple })
    input.onchange = () => resolve([...(input.files ?? [])])
    input.click()
  })

export const today = () => new Date().toLocaleDateString('en-CA') // as in 2026-12-31

type Field = [size: 2 | 4, value: number]
const littleEndian = (fields: Field[]) => {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)))
  let at = 0
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
    at += size
  }
  return view.buffer
}
const number = (value: number): Field => [4, value]
const tag = (text: string): Field => [4, [...text].reduce((sum, c, i) => sum + c.charCodeAt(0) * 2 ** (8 * i), 0)]

// A WAV file of interleaved samples. In floating point, so nothing clips, however loud it is. `cues` are the markers in
// it, in frames. With those, it is laid out as a reel of the Make Noise Morphagene.
export function wav(
  samples: BlobPart[],
  { channels, rate, cues }: { channels: number; rate: number; cues?: number[] },
) {
  const data = new Blob(samples)
  const frame = channels * 4 // bytes
  const fact = cues ? [] : [tag('fact'), number(4), number(data.size / frame)]
  const markers = cues?.length
    ? littleEndian([
        tag('cue '),
        number(4 + 24 * cues.length),
        number(cues.length),
        ...cues.flatMap((at, i) => [number(i + 1), number(at), tag('data'), number(0), number(0), number(at)]),
        tag('LIST'),
        number(4 + 14 * cues.length),
        tag('adtl'),
        // their names, which are empty
        ...cues.flatMap((_, i) => [tag('labl'), number(5), number(i + 1), [2, 0] as Field]),
      ])
    : new ArrayBuffer(0)
  const header = littleEndian([
    tag('RIFF'),
    number(36 + 4 * fact.length + data.size + markers.byteLength),
    tag('WAVE'),
    tag('fmt '),
    [4, 16],
    [2, 3], // floating point
    [2, channels],
    [4, rate],
    [4, rate * frame],
    [2, frame],
    [2, 32], // bits
    ...fact,
    tag('data'),
    number(data.size),
  ])
  return new Blob([header, data, markers], { type: 'audio/wav' })
}

// The markers in a WAV file, as parts of its length. None for another kind of file.
export function cuesOf(file: ArrayBuffer) {
  const view = new DataView(file)
  const text = (at: number) => String.fromCharCode(...new Uint8Array(file, at, 4))
  if (file.byteLength < 12 || text(0) !== 'RIFF' || text(8) !== 'WAVE') return []
  let [frame, frames] = [0, 0]
  const cues: number[] = []
  for (let at = 12; at + 8 <= file.byteLength;) {
    const [name, size] = [text(at), view.getUint32(at + 4, true)]
    const [start, end] = [at + 8, Math.min(at + 8 + size, file.byteLength)]
    if (name === 'fmt ' && end - start >= 16) frame = view.getUint16(start + 12, true)
    if (name === 'data' && frame) frames = Math.floor((end - start) / frame)
    if (name === 'cue ') for (let cue = start + 4; cue + 24 <= end; cue += 24) cues.push(view.getUint32(cue + 20, true))
    at = start + size + (size % 2)
  }
  return frames ? cues.map((cue) => cue / frames) : []
}
