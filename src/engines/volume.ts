import { clamp, type Features } from '../analysis/features'
import { mix, type Surface } from './geometry'
import type { Vec } from './types'

export function imageCell(f: Features, u: number, v: number) {
  return Math.round(clamp(v) * (f.height - 1)) * f.width + Math.round(clamp(u) * (f.width - 1))
}

export function depthAt(f: Features, u: number, v: number) {
  const x = clamp(u) * (f.width - 1)
  const y = clamp(v) * (f.height - 1)
  const x0 = Math.floor(x), y0 = Math.floor(y)
  const x1 = Math.min(x0 + 1, f.width - 1), y1 = Math.min(y0 + 1, f.height - 1)
  const a = mix(f.depth[y0 * f.width + x0], f.depth[y0 * f.width + x1], x - x0)
  const b = mix(f.depth[y1 * f.width + x0], f.depth[y1 * f.width + x1], x - x0)
  return mix(a, b, y - y0)
}

export function imageFocus(f: Features) {
  let u = 0, v = 0, weight = 0, relief = 0
  for (let y = 0; y < f.height; y += 3) {
    for (let x = 0; x < f.width; x += 3) {
      const i = y * f.width + x
      const w = .05 + f.foreground[i] * (.26 + f.contrast[i] + f.depth[i] ** 2)
      u += x / (f.width - 1) * w
      v += y / (f.height - 1) * w
      relief += f.depth[i] * w
      weight += w
    }
  }
  return {u: clamp(u / weight, .24, .76), v: clamp(v / weight, .22, .78), relief: relief / weight}
}

export function appendVolume(surface: Surface, rows: number, sides: number,
  vertex: (turn: number, radius: number, front: number, segment: number) => [Vec, Vec, Vec]) {
  const near = surface.vertex(...vertex(0, 0, 1, 0))
  let prior: number[] = []
  for (let row = 1; row < rows; row++) {
    const bend = row * Math.PI / rows
    const ring: number[] = []
    for (let side = 0; side < sides; side++) {
      ring.push(surface.vertex(...vertex(side * Math.PI * 2 / sides, Math.sin(bend), Math.cos(bend), side)))
    }
    for (let side = 0; side < sides; side++) {
      const next = (side + 1) % sides
      if (row === 1) surface.triangle(near, ring[side], ring[next])
      else surface.quad(prior[side], ring[side], ring[next], prior[next])
    }
    prior = ring
  }
  const far = surface.vertex(...vertex(0, 0, -1, 0))
  for (let side = 0; side < sides; side++) {
    surface.triangle(prior[side], far, prior[(side + 1) % sides])
  }
}
