import { type Word, wordOf } from './follow'

export type Curve = 'lin' | 'log'
export interface Range {
  min: number
  max: number
  curve: Curve
}

// position (0..1) <-> value, per curve
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
export const posIn = ({ min, max, curve }: Range, v: number) => {
  if (max === min) return 0
  if (curve === 'log') return clamp01(Math.log(v / min) / Math.log(max / min))
  return clamp01((v - min) / (max - min))
}
export const valIn = ({ min, max, curve }: Range, p: number) =>
  curve === 'log' ? min * Math.pow(max / min, p) : min + p * (max - min)

// the curve that the code asks for, if there can be one like that. `who` is for the warning.
export function curveFor(who: string, word: Word, min: number, max: number): Curve {
  const curve = wordOf(word)
  if (curve === 'log' && min > 0 && max > 0) return 'log'
  const why = curve === 'log' ? 'log curve needs min > 0 and max > 0' : `unknown curve "${curve}"`
  if (curve !== 'lin') console.warn(`${who}: ${why}, using linear`)
  return 'lin'
}
