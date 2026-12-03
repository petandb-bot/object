import { clamp } from '../analysis/features'
import { mix } from '../analysis/random'
import type { Vec } from '../engines/types'
import { extrudeMask, maskDistance } from '../morphology/masks'
import type { Composition, Pocket } from '../morphology/composition'
import type { Field } from '../morphology/types'

const along = (a: Vec, b: Vec, t: number): Vec => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
]

// An anchor is moved toward the gap only as far as the skin of its own solid.
export function attachment(field: Field, anchor: Vec, toward: Vec): Vec {
  if (field(...anchor) >= 0) return anchor
  let last = anchor
  for (let i = 1; i <= 8; i++) {
    const probe = along(anchor, toward, i * 0.058)
    if (field(...probe) > -0.085) break
    last = probe
  }
  return last
}

export function span(a: Vec, b: Vec, offset: number, depth: number): Vec {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [
    mix(a[0], b[0], 0.46) - ((b[1] - a[1]) / length) * offset,
    mix(a[1], b[1], 0.46) + ((b[0] - a[0]) / length) * offset,
    mix(a[2], b[2], 0.46) + depth,
  ]
}

export function maskedOpening(
  c: Composition,
  pocket: Pocket,
  center: Vec,
  size: number,
  depth: number,
): Field | undefined {
  if (!pocket.cells) return
  const mask = maskDistance(c.map, `void:${pocket.cells[0]}`, pocket.cells, c.width, c.height)
  const lean = Math.sign(c.bias || 1) * 0.22
  const opening = extrudeMask(mask, {
    origin: [mask.anchor[0], mask.anchor[1], pocket.center[2]],
    center,
    scale: size,
    angle: c.bias * 0.36,
    offset: 0.015,
    bevel: 0.045,
    section(x, y) {
      const axis = (x - mask.anchor[0]) * 0.47 - (y - mask.anchor[1]) * 0.32
      return [clamp(axis, -0.8, 0.8) * 0.38, depth]
    },
  })
  // A slanted axis lets the far lip differ from the front rim.
  return (x, y, z) => opening(x - (z - center[2]) * lean, y + (z - center[2]) * 0.11, z)
}
