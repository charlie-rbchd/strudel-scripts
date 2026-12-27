import { execFileSync } from 'node:child_process'
import type { Download } from '@playwright/test'

// the files of a ZIP that was downloaded, by name, as interleaved samples
export async function unpack(download: Download, channels = 2) {
  const path = await download.path()
  const unzip = (...args: string[]) => execFileSync('unzip', args, { maxBuffer: 1e9 })
  unzip('-tq', path) // fails when a checksum is wrong
  const names = unzip('-Z1', path).toString().trim().split('\n').sort()
  return names.map((name) => {
    const wav = unzip('-p', path, name)
    const rate = wav.readUInt32LE(24)
    const samples = new Float32Array(new Uint8Array(wav.subarray(56)).buffer)
    const loud = (from: number, to: number) =>
      samples.subarray(from * rate * channels, to * rate * channels).reduce((most, x) => Math.max(most, Math.abs(x)), 0)
    return { name, rate, seconds: samples.length / channels / rate, samples, loud }
  })
}
