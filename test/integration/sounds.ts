import type { Strudel } from './strudel'

// a sine, 128 samples long, as a file
function wav(length: number) {
  const file = Buffer.alloc(44 + length * 2)
  file.write('RIFF', 0)
  file.writeUInt32LE(36 + length * 2, 4)
  file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20)
  file.writeUInt16LE(1, 22)
  file.writeUInt32LE(44100, 24)
  file.writeUInt32LE(88200, 28)
  file.writeUInt16LE(2, 32)
  file.writeUInt16LE(16, 34)
  file.write('data', 36)
  file.writeUInt32LE(length * 2, 40)
  for (let i = 0; i < length; i++) file.writeInt16LE(Math.round(9000 * Math.sin((i * Math.PI) / 64)), 44 + i * 2)
  return file
}

// the same tone as a soundfont: the way the files of the gm_ sounds are written
const font = () =>
  `var _tone={zones:[{keyRangeLow:0,keyRangeHigh:127,originalPitch:6000,coarseTune:0,fineTune:0,sampleRate:44100,loopStart:0,loopEnd:0,file:'${wav(44100 * 8).toString('base64')}'}]};`

// Add a sample, a wavetable and a soundfont, and remember which parameter each knob is connected to
export async function prepare(strudel: Strudel) {
  await strudel.page.route('**/tone.wav', (route) => route.fulfill({ body: wav(44100 * 8), contentType: 'audio/wav' }))
  await strudel.page.route('**/table.wav', (route) => route.fulfill({ body: wav(2048 * 4), contentType: 'audio/wav' }))
  await strudel.page.route('**/webaudiofontdata/**', (route) =>
    route.fulfill({ body: font(), headers: { 'access-control-allow-origin': '*' } }),
  )
  await strudel.page.evaluate(async () => {
    const g = globalThis as any
    await g.samples({ tone: ['tone.wav'] }, location.origin + '/')
    await g.tables(location.origin + '/', 2048, { wt_test: ['table.wav'] })
    const input = new Map() // of a node: the last that was connected to it
    g.modulated = {}
    const watch = (connect: any) =>
      function (this: AudioNode, dest: any, ...rest: any[]) {
        if (dest instanceof AudioParam) {
          const source = input.get(input.get(this)) // knob -> shift -> depth -> parameter
          g.__mixerKnobSources?.forEach((s: any, bus: string) => {
            if (s.node === source) g.modulated[bus.split(':')[2]] = { by: this, param: dest }
          })
        } else input.set(dest, this)
        return connect.call(this, dest, ...rest)
      }
    g.__nativeConnect = watch(g.__nativeConnect)
    AudioNode.prototype.connect = watch(AudioNode.prototype.connect) as any
  })
}
