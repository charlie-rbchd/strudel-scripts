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

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})
// a little at a time, so that a large file neither has to fit in memory nor holds up the music
async function checksum(file: Blob) {
  const STEP = 1 << 19
  let crc = ~0
  for (let at = 0; at < file.size; at += STEP) {
    const bytes = new Uint8Array(await file.slice(at, at + STEP).arrayBuffer())
    for (const byte of bytes) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8)
  }
  return ~crc >>> 0
}

// A ZIP file, without compression: it hardly helps for sound. 4 GB at most.
export async function zip(files: { name: string; content: Blob }[]) {
  const parts: BlobPart[] = []
  const index: BlobPart[] = []
  let at = 0
  for (const { name, content } of files) {
    const bytes = new TextEncoder().encode(name)
    const about: [2 | 4, number][] = [
      [2, 20], // version
      [2, 0x800], // names are in UTF-8
      [2, 0], // no compression
      [4, 0x5c210000], // the date, which has to be one: 2026-01-01
      [4, await checksum(content)],
      [4, content.size],
      [4, content.size],
      [2, bytes.length],
      [2, 0],
    ]
    const header = littleEndian([[4, 0x04034b50], ...about])
    index.push(littleEndian([[4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), bytes)
    parts.push(header, bytes, content)
    at += header.byteLength + bytes.length + content.size
  }
  const list = new Blob(index)
  const count = files.length
  const end = littleEndian([
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, count],
    [2, count],
    [4, list.size],
    [4, at],
    [2, 0],
  ])
  return new Blob([...parts, list, end], { type: 'application/zip' })
}
