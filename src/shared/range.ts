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
