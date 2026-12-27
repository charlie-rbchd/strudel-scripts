// Files that the browser downloads, or that the user chooses

export function download(name: string, content: Blob) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(content)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000) // the browser reads it after the click
}

// let the user choose files. Never settles when they don't.
export const choose = (accept: string, multiple = false) =>
  new Promise<File[]>((resolve) => {
    const input = document.createElement('input')
    Object.assign(input, { type: 'file', accept, multiple })
    input.onchange = () => resolve([...(input.files ?? [])])
    input.click()
  })

export const today = () => new Date().toLocaleDateString('en-CA') // as in 2026-12-31

const littleEndian = (fields: [size: 2 | 4, value: number][]) => {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)))
  let at = 0
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
    at += size
  }
  return view.buffer
}
const tag = (text: string): [4, number] => [4, [...text].reduce((sum, c, i) => sum + c.charCodeAt(0) * 2 ** (8 * i), 0)]

// A WAV file of interleaved samples. In floating point, so nothing clips, however loud it is.
export function wav(samples: BlobPart[], { channels, rate }: { channels: number; rate: number }) {
  const data = new Blob(samples)
  const frame = channels * 4 // bytes
  const header = littleEndian([
    tag('RIFF'),
    [4, 48 + data.size],
    tag('WAVE'),
    tag('fmt '),
    [4, 16],
    [2, 3], // floating point
    [2, channels],
    [4, rate],
    [4, rate * frame],
    [2, frame],
    [2, 32], // bits
    tag('fact'),
    [4, 4],
    [4, data.size / frame],
    tag('data'),
    [4, data.size],
  ])
  return new Blob([header, data], { type: 'audio/wav' })
}
