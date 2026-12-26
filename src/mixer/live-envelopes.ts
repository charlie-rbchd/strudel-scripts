import type { Controls } from '../shared/controls'

// Envelopes that follow a knob while a note is ringing. Superdough schedules an envelope as a whole when
// the note starts. This draws the difference between that envelope and the one a new note would have had
// by now, to be added to it. Checked against the version of Strudel in scripts/strudel.mjs.

// a value over the time since the note started, and the times at which it changes direction
export interface Curve {
  at: (t: number) => number
  corners: number[]
}
type Point = [time: number, value: number]

const num = (v: unknown, otherwise = 0) => (v == null || isNaN(Number(v)) ? otherwise : Number(v))

// --- the envelopes of superdough: getADSRValues and getParamADSR in its helpers.mjs

type Adsr = [attack: number, decay: number, sustain: number, release: number]
const FLOOR = 0.001

export const adsrOf = (v: Controls, prefix: string, defaults: Adsr, suffix = ''): Adsr => {
  const [a, d, s, r] = ['attack', 'decay', 'sustain', 'release'].map((c) => v[prefix + c + suffix])
  if (a == null && d == null && s == null && r == null) return defaults
  const sustain = s != null ? num(s) : d == null ? 1 : FLOOR
  return [Math.max(num(a), FLOOR), Math.max(num(d), FLOOR), Math.min(sustain, 1), Math.max(num(r), 0.01)]
}

export function adsrCurve(
  [attack, decay, sustain, release]: Adsr,
  min: number,
  max: number,
  end: number,
  exp: boolean,
) {
  if (exp) {
    min ||= FLOOR
    max ||= FLOOR
  }
  const held = min + sustain * (max - min)
  const planned = (t: number) => {
    const v = t < attack ? min + ((max - min) * t) / attack : max + ((held - max) * (t - attack)) / (decay || 1)
    return exp ? v || FLOOR : v
  }
  // the ramps. A note that ends early goes straight to where the envelope would have been by then.
  const points: Point[] = [[0, min]]
  if (attack <= end) points.push([attack, max])
  points.push(attack + decay <= end ? [attack + decay, held] : [end, planned(end)])
  if (end < Infinity) points.push([end, points.at(-1)![1]], [end + release, min])
  const at = (t: number) => {
    const i = points.findIndex(([time]) => time > t)
    if (i <= 0) return i ? points.at(-1)![1] : min
    const [[t0, v0], [t1, v1]] = [points[i - 1], points[i]]
    const x = (t - t0) / (t1 - t0)
    if (!exp) return v0 + (v1 - v0) * x
    return v0 * v1 > 0 ? v0 * (v1 / v0) ** x : v0
  }
  return { at, corners: points.map(([time]) => time) } satisfies Curve
}

// --- what they do to a note that is held for `end` seconds

const clampHz = (v: number) => Math.min(20000, Math.max(0, v))
export const filterCurve = (v: Controls, cutoff: string, prefix: string, end: number): Curve => {
  const env = num(v[prefix + 'env'], 1)
  const below = Math.abs(env) * num(v.fanchor)
  const low = clampHz(2 ** -below * num(v[cutoff]))
  const high = clampHz(2 ** (Math.abs(env) - below) * num(v[cutoff]))
  const adsr = adsrOf(v, prefix, [0.005, 0.14, 0, 0.1])
  return env < 0 ? adsrCurve(adsr, high, low, end, true) : adsrCurve(adsr, low, high, end, true)
}

export const pitchCurve = (v: Controls, end: number): Curve => {
  const exp = num(v.pcurve) === 1
  const adsr = adsrOf(v, 'p', [0.2, 0.001, 1, 0.001])
  const cents = 100 * num(v.penv, 1)
  const low = -cents * num(v.panchor, adsr[2])
  return adsrCurve(adsr, low, low + cents, end, exp)
}

export const tableCurve = (v: Controls, control: string, end: number): Curve => {
  const low = num(v[control])
  const amount = num(v[control + 'env'], 0.5)
  return adsrCurve(adsrOf(v, control, [0, 0.5, 0, 0.1]), low, low + amount, end, false)
}

// The level of synths has defaults of its own. Those of other sounds follow from the stages that are set.
export const SYNTH_LEVEL: Adsr = [0.001, 0.05, 0.6, 0.01]
export const PLAIN_LEVEL: Adsr = [0.001, 0.001, 1, 0.01]
// `before` is the note as it started: it stops after the release it had then, so a longer one would be cut off
export const levelCurve = (v: Controls, before: Controls, peak: number, defaults: Adsr, end: number): Curve => {
  const [attack, decay, sustain, release] = adsrOf(v, '', defaults)
  const longest = adsrOf(before, '', defaults)[3]
  return adsrCurve([attack, decay, sustain, Math.min(release, longest)], 0, peak, end, false)
}

export const fmCurve = (v: Controls, suffix: string, end: number): Curve =>
  adsrCurve(adsrOf(v, 'fm', PLAIN_LEVEL, suffix), 0, 1, end, (v['fmenv' + suffix] ?? 'exp') === 'exp')

// --- drawing

// Straight lines that stay close to a curve, from a time on
export function trace({ at, corners }: Curve, from: number): Point[] {
  const times = [...new Set([from, ...corners.filter((t) => t > from)])].sort((a, b) => a - b)
  const points: Point[] = [[from, at(from)]]
  const line = ([t0, v0]: Point, [t1, v1]: Point, depth: number) => {
    const t = (t0 + t1) / 2
    const v = at(t)
    const close = Math.abs(v - (v0 + v1) / 2) <= 0.002 * Math.max(Math.abs(v), Math.abs(v0), Math.abs(v1))
    if (depth > 5 || (depth > 1 && close)) return void points.push([t1, v1])
    line([t0, v0], [t, v], depth + 1)
    line([t, v], [t1, v1], depth + 1)
  }
  times.slice(1).forEach((t, i) => line([times[i], at(times[i])], [t, at(t)], 0))
  return points
}

const valueAt = (points: Point[], time: number) => {
  const i = points.findIndex(([t]) => t > time)
  if (i <= 0) return i ? (points.at(-1)?.[1] ?? 0) : points[0][1]
  const [[t0, v0], [t1, v1]] = [points[i - 1], points[i]]
  return v0 + ((v1 - v0) * (time - t0)) / (t1 - t0)
}

const GLIDE = 0.02 // seconds it takes to go from one envelope to the next

// Draws curves on a parameter, for a note that starts at `begin`. Each takes over from the one before.
export function createDrawing(param: AudioParam, begin: number) {
  let points: Point[] = []
  // `at` is when to change, if not right away
  return (curve: Curve, now: number, at = now) => {
    const change = Math.max(now, at)
    const heard = points.length ? points : ([[now, 0]] as Point[])
    const before = heard.filter(([t]) => t > now && t < change)
    const start = change <= begin ? begin : change + GLIDE
    points = [[now, valueAt(heard, now)], ...before]
    if (change > now && change > begin) points.push([change, valueAt(heard, change)])
    points.push(...trace(curve, start - begin).map(([t, v]): Point => [begin + t, v]))
    param.cancelScheduledValues(now)
    param.setValueAtTime(points[0][1], now)
    points.slice(1).forEach(([t, v]) => param.linearRampToValueAtTime(v, t))
  }
}
