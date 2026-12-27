// A delay line that can be read between two samples. For the effects in audio worklets, which get it as an argument.
export function createLine(size: number) {
  const data = new Float32Array(size)
  let at = 0 // of the next sample
  return {
    write(x: number) {
      data[at] = x
      at = (at + 1) % size
    },
    // `delay` is in samples, from 1 to 3 less than the size
    read(delay: number) {
      const place = at - 1 - delay + size
      const whole = Math.floor(place)
      const part = place - whole
      const [a, b, c, d] = [
        data[(whole - 1 + size) % size],
        data[whole % size],
        data[(whole + 1) % size],
        data[(whole + 2) % size],
      ]
      // a curve through the four samples around it
      return b + 0.5 * part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)))
    },
  }
}
