export function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let next = Math.imul(state ^ state >>> 15, 1 | state)
    next ^= next + Math.imul(next ^ next >>> 7, 61 | next)
    return ((next ^ next >>> 14) >>> 0) / 4294967296
  }
}

export function variation(seed: number, x: number, y: number) {
  return random(seed ^ Math.imul(x, 73856093) ^ Math.imul(y, 19349663))()
}

export function field(seed: number, x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const low = variation(seed, ix, iy) * (1 - sx) + variation(seed, ix + 1, iy) * sx
  const high = variation(seed, ix, iy + 1) * (1 - sx) + variation(seed, ix + 1, iy + 1) * sx
  return low * (1 - sy) + high * sy
}

export const mix = (a: number, b: number, t: number) => a * (1 - t) + b * t
