// Colors that can be read, whatever the theme

export type Color = readonly [red: number, green: number, blue: number] // 0 to 255

export const blend = (color: Color, onto: Color, amount: number) =>
  color.map((x, i) => x * amount + onto[i] * (1 - amount)) as unknown as Color

const luminance = (color: Color) => {
  const [r, g, b] = color.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// From 1, the same, to 21, black on white. Text needs 4.5 according to the WCAG.
export const contrast = (a: Color, b: Color) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (light + 0.05) / (dark + 0.05)
}

export const READABLE = 4.6 // a bit more than needed, for what rounding takes away

// The color, moved towards black or white until it can be read on everything it is on, but no further.
// What it is on can depend on the color itself.
export function readable(color: Color, on: (color: Color) => Color[]) {
  const worst = (c: Color) => Math.min(...on(c).map((back) => contrast(c, back)))
  const ends: Color[] = [
    [0, 0, 0],
    [255, 255, 255],
  ]
  const end = worst(ends[0]) > worst(ends[1]) ? ends[0] : ends[1]
  for (let amount = 0; amount < 1; amount += 0.05) {
    const moved = blend(end, color, amount)
    if (worst(moved) >= READABLE) return moved
  }
  return end
}
