import { readFileSync } from 'node:fs'
import type { Download } from '@playwright/test'

// a WAV file that was downloaded, as interleaved samples
export async function readWav(download: Download, channels = 2) {
  const wav = readFileSync(await download.path())
  const rate = wav.readUInt32LE(24)
  const start = wav.indexOf('data') + 8
  const end = start + wav.readUInt32LE(start - 4)
  const samples = new Float32Array(new Uint8Array(wav.subarray(start, end)).buffer)
  const loud = (from: number, to: number) =>
    samples.subarray(from * rate * channels, to * rate * channels).reduce((most, x) => Math.max(most, Math.abs(x)), 0)
  return { rate, seconds: samples.length / channels / rate, samples, loud }
}
