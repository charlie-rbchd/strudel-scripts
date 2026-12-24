// The value of an event: Strudel's controls by name, plus the markers the fills put on it
export interface Controls {
  orbit?: number
  gain?: number
  duckorbit?: unknown
  duckattack?: unknown
  duckdepth?: unknown
  _fill?: 'main' | 'alt'
  _fillSet?: unknown
  [name: string]: unknown
}

export const isControls = (value: unknown): value is Controls => !!value && typeof value === 'object'
