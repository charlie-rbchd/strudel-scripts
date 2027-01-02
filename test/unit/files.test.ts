import { describe, expect, it, vi } from 'vitest'
import { cuesOf, downloadAll, wav } from '../../src/shared/files'
import { downloads, useStorage } from './storage'

const read = async (file: Blob) => Buffer.from(await file.arrayBuffer())
// two channels, of 8 samples each
const samples = [new Float32Array(16).map((_, i) => i / 16)]

describe('files to download', () => {
  useStorage()
  it('start one after the other, as the browser drops some of them otherwise', () => {
    vi.useFakeTimers()
    downloadAll(['a', 'b', 'c'].map((name) => [name, new Blob()]))
    const seen = [0, 200, 200].map((ms) => vi.advanceTimersByTime(ms) && [...downloads])
    vi.useRealTimers()
    expect(seen).toEqual([['a'], ['a', 'b'], ['a', 'b', 'c']])
  })
})

describe('a WAV file with markers', () => {
  it('is laid out as a reel of the Morphagene', async () => {
    const file = await read(wav(samples, { channels: 2, rate: 48000, cues: [2, 6] }))
    expect(file.toString('latin1', 0, 4)).toBe('RIFF')
    expect(file.readUInt32LE(4)).toBe(file.length - 8)
    expect(file.toString('latin1', 8, 16)).toBe('WAVEfmt ')
    // in floating point, 2 channels of 32 bits at 48 kHz
    expect([file.readUInt16LE(20), file.readUInt16LE(22), file.readUInt32LE(24)]).toEqual([3, 2, 48000])
    expect([file.readUInt16LE(32), file.readUInt16LE(34)]).toEqual([8, 32])
    expect(file.toString('latin1', 36, 40)).toBe('data')
    expect(file.readUInt32LE(40)).toBe(64)
    expect(file.readFloatLE(44 + 4 * 5)).toBe(5 / 16)
    const cue = 44 + 64
    expect(file.toString('latin1', cue, cue + 4)).toBe('cue ')
    expect([4, 8].map((at) => file.readUInt32LE(cue + at))).toEqual([52, 2])
    for (const [i, frame] of [2, 6].entries()) {
      const at = cue + 12 + 24 * i
      expect([0, 4, 12, 16, 20].map((x) => file.readUInt32LE(at + x))).toEqual([i + 1, frame, 0, 0, frame])
      expect(file.toString('latin1', at + 8, at + 12)).toBe('data')
    }
    const list = cue + 60
    expect(file.toString('latin1', list, list + 4)).toBe('LIST')
    expect(list + 8 + file.readUInt32LE(list + 4)).toBe(file.length)
    // each has a name, which is empty
    const names = [0, 1].map((i) => list + 12 + 14 * i)
    expect(names.map((at) => file.toString('latin1', at, at + 4))).toEqual(['labl', 'labl'])
    expect(names.map((at) => [file.readUInt32LE(at + 4), file.readUInt32LE(at + 8)])).toEqual([
      [5, 1],
      [5, 2],
    ])
  })

  it('gives them back, as parts of its length', async () => {
    const markers = async (cues?: number[]) =>
      cuesOf(await wav(samples, { channels: 2, rate: 48000, cues }).arrayBuffer())
    expect(await markers([2, 6])).toEqual([0.25, 0.75])
    expect(await markers([])).toEqual([])
    expect(await markers()).toEqual([])
  })

  it('finds them wherever they are, and ignores what it cannot read', () => {
    const chunk = (name: string, data: Buffer) => {
      const head = Buffer.alloc(8)
      head.write(name)
      head.writeUInt32LE(data.length, 4)
      return Buffer.concat([head, data, Buffer.alloc(data.length % 2)])
    }
    const format = Buffer.alloc(18)
    format.writeUInt16LE(6, 12) // 24 bits
    const cue = Buffer.alloc(28)
    cue.writeUInt32LE(1, 0)
    cue.writeUInt32LE(25, 24)
    const chunks = [chunk('odd ', Buffer.alloc(3)), chunk('cue ', cue), chunk('fmt ', format)]
    const file = (...parts: Buffer[]) => new Uint8Array(Buffer.concat(parts)).buffer
    const head = Buffer.from('RIFF\0\0\0\0WAVE')
    expect(cuesOf(file(head, ...chunks, chunk('data', Buffer.alloc(600))))).toEqual([0.25])
    expect(cuesOf(file(head, ...chunks))).toEqual([])
    expect(cuesOf(file(Buffer.from('ID3 something else')))).toEqual([])
    expect(cuesOf(file(Buffer.alloc(2)))).toEqual([])
  })
})
