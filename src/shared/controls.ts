// The value of an event: Strudel's controls by name, plus what fillSet() puts on it
export interface Controls {
  orbit?: number
  gain?: number
  duckorbit?: unknown
  duckattack?: unknown
  duckdepth?: unknown
  _fillSet?: unknown
  [name: string]: unknown
}

export const isControls = (value: unknown): value is Controls => !!value && typeof value === 'object'
