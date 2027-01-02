import { vi } from 'vitest'

// The processors that the audio thread gets from a worklet, by name, made as the browser does. It tells the time with
// `currentFrame`, a global.
export async function processorsOf({ prepare }: { prepare(context: BaseAudioContext): Promise<void> }) {
  let code = ''
  vi.stubGlobal('Blob', function ([text]: string[]) {
    code = text
  })
  vi.stubGlobal('URL', { createObjectURL: () => '', revokeObjectURL() {} })
  vi.stubGlobal('currentFrame', 0)
  await prepare({ audioWorklet: { addModule: async () => {} } } as unknown as BaseAudioContext)
  const processors: Record<string, any> = {}
  const register = (name: string, processor: unknown) => (processors[name] = processor)
  const base = class {
    port = { postMessage: vi.fn(), close: vi.fn() }
  }
  new Function('registerProcessor', 'AudioWorkletProcessor', 'sampleRate', code)(register, base, 48000)
  return processors
}
