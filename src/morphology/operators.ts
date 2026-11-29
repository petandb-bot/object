import { clamp } from '../analysis/features'
import type { Vec } from '../engines/types'
import type { Body, Field } from './types'

export function solid({ center: [cx, cy, cz], radii: [rx, ry, rz], direction, exponent }: Body): Field {
  const cos = Math.cos(direction),
    sin = Math.sin(direction)
  const r = Math.min(rx, ry, rz)
  if (exponent === 2) {
    return (x, y, z) => {
      const dx = x - cx,
        dy = y - cy
      return (Math.hypot((dx * cos + dy * sin) / rx, (dy * cos - dx * sin) / ry, (z - cz) / rz) - 1) * r
    }
  }
  return (x, y, z) => {
    const dx = x - cx,
      dy = y - cy
    const a = Math.abs((dx * cos + dy * sin) / rx),
      b = Math.abs((dy * cos - dx * sin) / ry),
      c = Math.abs((z - cz) / rz)
    return ((a ** exponent + b ** exponent + c ** exponent) ** (1 / exponent) - 1) * r
  }
}

export function fusion(a: number, b: number, radius: number) {
  const overlap = Math.max(radius - Math.abs(a - b), 0) / radius
  return Math.min(a, b) - overlap * overlap * radius * 0.25
}

export function accretion(fields: Field[], seam: number): Field {
  return (x, y, z) => {
    let value = fields[0](x, y, z)
    for (let i = 1; i < fields.length; i++) value = fusion(value, fields[i](x, y, z), seam)
    return value
  }
}

export function carving(field: Field, cuts: Field[]): Field {
  if (!cuts.length) return field
  return (x, y, z) => {
    let value = field(x, y, z)
    for (const cut of cuts) value = Math.max(value, -cut(x, y, z))
    return value
  }
}

export function erosion(field: Field, amount: number, phase: number): Field {
  return (x, y, z) =>
    field(x, y, z) + amount * (0.48 + 0.52 * Math.sin(x * 5 + y * 3 + phase) * Math.sin(z * 6 - y * 3))
}

export function folding(field: Field, amount: number, direction: number): Field {
  const cos = Math.cos(direction),
    sin = Math.sin(direction)
  return (x, y, z) => field(x, y, z - amount * Math.sin((x * cos + y * sin) * 1.55))
}

export function bridging(from: Vec, to: Vec, radius: number): Field {
  const [a, b, c] = from
  const dx = to[0] - a,
    dy = to[1] - b,
    dz = to[2] - c
  const length = dx * dx + dy * dy + dz * dz
  return (x, y, z) => {
    x -= a
    y -= b
    z -= c
    const t = clamp((x * dx + y * dy + z * dz) / Math.max(length, 0.0001))
    return Math.hypot(x - dx * t, y - dy * t, z - dz * t) - radius
  }
}

export function suspension(body: Body, offset: Vec): Body {
  const [x, y, z] = body.center
  return { ...body, center: [x + offset[0], y + offset[1], z + offset[2]] }
}
