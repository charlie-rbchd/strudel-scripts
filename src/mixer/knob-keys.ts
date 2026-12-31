import type { State } from './state'
import type { Mixer } from './types'
import type { Knobs } from './knobs'
import { isFaderSelected } from './fader'
import { createPatternStore, NO_ID } from './pattern-store'

type Keys = Record<number, string> // the name of the knob, by its number

// Knob keys: the numbers that you give to knobs, for alt+K to select them. Each pattern has its own.
// A number belongs to the name of a knob, so it is still there when the knob comes back to the code.
export function createKnobKeys({ M, mixer, knobs }: { M: State; mixer: Mixer; knobs: Knobs }) {
  const stored = createPatternStore<Keys>('mixer-knob-keys', 'the numbers of knobs')
  stored.prune(M.bankId)

  let bank: string | null = null
  let keys: Keys = {}
  const current = () => {
    const id = M.bankId ?? NO_ID
    if (id !== bank) keys = stored.get(id) ?? {}
    bank = id
    return keys
  }
  const numberOf = (name: string) => {
    const key = Object.entries(current()).find(([, knob]) => knob === name)
    return key && +key[0]
  }

  const change = (to: Keys) => {
    keys = to
    stored.set(M.bankId ?? NO_ID, keys)
  }
  const without = (isGone: (n: number, name: string) => boolean): Keys =>
    Object.fromEntries(Object.entries(current()).filter(([n, name]) => !isGone(+n, name)))

  Object.assign(mixer, {
    assignKnob(n) {
      const selected = knobs.selected()
      if (!selected || isFaderSelected(M) || !Number.isInteger(n) || n < 1 || n > 9) return
      change({ ...without((_, name) => name === selected), [n]: selected })
    },
    clearKnobKey: (n) => change(without((other) => other === n)),
    clearKnobKeys: () => change({}),
  } satisfies Partial<Mixer>)

  return { numberOf, knobAt: (n: number): string | undefined => current()[n] }
}

export type KnobKeys = ReturnType<typeof createKnobKeys>
