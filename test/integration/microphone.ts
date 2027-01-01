import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Strudel, test as base } from './strudel'

// one second of a tone of 440 Hz with harmonics, as a voice has: the browser plays it in a loop as its microphone
export function toneWav() {
  const rate = 48000
  const wav = Buffer.alloc(44 + rate * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16) // size of the format chunk
  wav.writeUInt16LE(1, 20) // PCM
  wav.writeUInt16LE(1, 22) // mono
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28) // bytes per second
  wav.writeUInt16LE(2, 32) // bytes per sample
  wav.writeUInt16LE(16, 34) // bits per sample
  wav.write('data', 36)
  wav.writeUInt32LE(rate * 2, 40)
  for (let i = 0; i < rate; i++) {
    let v = 0
    for (let k = 1; k <= 8; k++) v += Math.cos((2 * Math.PI * 440 * k * i) / rate) / k
    wav.writeInt16LE(v * 10000, 44 + i * 2)
  }
  return wav
}

export const test = base.extend<{ micRequests: () => Promise<number> }, { microphone: string }>({
  microphone: [
    // oxlint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const dir = mkdtempSync(join(tmpdir(), 'mixer-microphone-'))
      const file = join(dir, 'tone.wav')
      writeFileSync(file, toneWav())
      await use(file)
      rmSync(dir, { recursive: true })
    },
    { scope: 'worker' },
  ],
  launchOptions: [
    async ({ launchOptions, microphone }, use) => {
      const fake = [
        '--use-fake-device-for-media-stream',
        '--use-file-for-fake-audio-capture=' + microphone,
        '--use-fake-ui-for-media-stream', // accepts the permission prompt, which a headless browser can't show
      ]
      await use({ ...launchOptions, args: [...(launchOptions.args ?? []), ...fake] })
    },
    { scope: 'worker' },
  ],
  // how many times the page asked for the microphone since it loaded
  micRequests: [
    async ({ page }, use) => {
      await page.addInitScript(() => {
        const devices = navigator.mediaDevices
        const getUserMedia = devices.getUserMedia.bind(devices)
        const g = globalThis as any
        g.micRequests = 0
        devices.getUserMedia = (constraints) => {
          g.micRequests++
          return getUserMedia(constraints)
        }
      })
      await use(() => page.evaluate(() => (globalThis as any).micRequests as number))
    },
    { auto: true }, // before the page opens
  ],
})

// the pitch of a track in Hz, by how soon a third of a second of it repeats
export const pitch = async (strudel: Strudel, track = 'a') => {
  const { samples, rate } = await strudel.page.evaluate(
    async (orbit) => {
      const { nodes, audioContext } = (globalThis as any).getSuperdoughAudioController()
      const analyser: AnalyserNode = new AnalyserNode(audioContext, { fftSize: 16384 })
      nodes[orbit].output.connect(analyser)
      await new Promise((resolve) => setTimeout(resolve, 450))
      const x = new Float32Array(analyser.fftSize)
      analyser.getFloatTimeDomainData(x)
      nodes[orbit].output.disconnect(analyser)
      return { samples: [...x], rate: audioContext.sampleRate as number }
    },
    await strudel.orbitOf(track),
  )
  const alike = (lag: number) => {
    let [product, energy] = [0, 1e-9]
    for (let i = 0; i < 8000; i++) {
      product += 2 * samples[i] * samples[i + lag]
      energy += samples[i] ** 2 + samples[i + lag] ** 2
    }
    return product / energy
  }
  // the highest point near a lag, also between two samples
  const top = (from: number, to: number) => {
    let best = from
    for (let lag = from; lag <= to; lag++) if (alike(lag) > alike(best)) best = lag
    const [a, b, c] = [alike(best - 1), alike(best), alike(best + 1)]
    return best + (0.5 * (a - c)) / (a - 2 * b + c)
  }
  let lag = Math.floor(rate / 1200)
  while (lag < rate / 100 && !(alike(lag) > 0.9 && alike(lag) >= alike(lag + 1))) lag++
  // then over more and more periods, to be precise
  let period = top(lag - 1, lag + 1)
  for (const n of [2, 4, 8, 16]) period = top(Math.round(period * n) - 2, Math.round(period * n) + 2) / n
  return rate / period
}
