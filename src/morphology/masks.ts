import { clamp } from '../analysis/features'
import { mix } from '../analysis/random'
import type { RegionMap } from '../analysis/regions'
import type { Vec } from '../engines/types'
import type { Field } from './types'

export interface MaskDistance {
  sample: (x: number, y: number) => number
  anchor: [number, number]
}

const cache = new WeakMap<RegionMap, Map<string, MaskDistance>>()

function transform(
  mask: Uint8Array,
  width: number,
  height: number,
  dx: number,
  dy: number,
  target: number,
) {
  // Two chamfer sweeps use the physical spacing of the image grid.
  const values = Float32Array.from(mask, (value) => (value === target ? 0 : Infinity))
  const diagonal = Math.hypot(dx, dy)
  for (const sign of [1, -1]) {
    const start = sign === 1 ? 0 : values.length - 1
    for (let n = 0; n < values.length; n++) {
      const i = start + sign * n
      const x = i % width
      const y = Math.floor(i / width)
      const row = y - sign
      if (x - sign >= 0 && x - sign < width) values[i] = Math.min(values[i], values[i - sign] + dx)
      if (row < 0 || row >= height) continue
      const prior = row * width + x
      values[i] = Math.min(values[i], values[prior] + dy)
      if (x) values[i] = Math.min(values[i], values[prior - 1] + diagonal)
      if (x + 1 < width) values[i] = Math.min(values[i], values[prior + 1] + diagonal)
    }
  }
  return values
}

export function maskDistance(
  map: RegionMap,
  key: string,
  cells: readonly number[],
  worldWidth: number,
  worldHeight: number,
) {
  let masks = cache.get(map)
  if (!masks) {
    masks = new Map()
    cache.set(map, masks)
  }
  const saved = masks.get(key)
  if (saved) return saved
  if (!cells.length) throw new Error('A region needs at least one mask cell.')
  const width = map.width + 2,
    height = map.height + 2
  const dx = worldWidth / map.width,
    dy = worldHeight / map.height,
    pitch = Math.min(dx, dy)
  const mask = new Uint8Array(width * height)
  for (const cell of cells)
    mask[(Math.floor(cell / map.width) + 1) * width + (cell % map.width) + 1] = 1
  const outside = transform(mask, width, height, dx, dy, 1)
  const inside = transform(mask, width, height, dx, dy, 0)
  const signed = outside.map((d, i) => (mask[i] ? pitch * 0.5 - inside[i] : d - pitch * 0.5))
  let deepest = 0
  for (let i = 1; i < signed.length; i++) if (signed[i] < signed[deepest]) deepest = i
  const result: MaskDistance = {
    anchor: [
      ((deepest % width) - 0.5) * dx - worldWidth * 0.5,
      worldHeight * 0.5 - (Math.floor(deepest / width) - 0.5) * dy,
    ],
    sample(x, y) {
      const u = (x + worldWidth * 0.5) / dx + 0.5,
        v = (worldHeight * 0.5 - y) / dy + 0.5
      const px = clamp(u, 0, width - 1),
        py = clamp(v, 0, height - 1)
      const x0 = Math.floor(px),
        y0 = Math.floor(py)
      const x1 = Math.min(x0 + 1, width - 1),
        y1 = Math.min(y0 + 1, height - 1)
      const d = mix(
        mix(signed[y0 * width + x0], signed[y0 * width + x1], px - x0),
        mix(signed[y1 * width + x0], signed[y1 * width + x1], px - x0),
        py - y0,
      )
      return d + Math.hypot((u - px) * dx, (v - py) * dy)
    },
  }
  masks.set(key, result)
  return result
}

export interface Extrusion {
  origin: Vec
  center: Vec
  scale: number
  bevel: number
  offset: number
  angle?: number
  section: (
    x: number,
    y: number,
    outline: number,
  ) => [midpoint: number, halfThickness: number, trim?: number]
}

export function extrudeMask(mask: MaskDistance, options: Extrusion): Field {
  const { origin, center, scale, bevel, offset, section } = options
  const cos = Math.cos(options.angle ?? 0),
    sin = Math.sin(options.angle ?? 0)
  // A mask has one section per column. A single-entry cache also works for
  // slanted openings, where source coordinates change at each depth.
  let lastX = NaN,
    lastY = NaN,
    outline = 0,
    refined = 0,
    mid = 0,
    half = 0
  return (x, y, z) => {
    if (x !== lastX || y !== lastY) {
      const dx = (x - center[0]) / scale,
        dy = (y - center[1]) / scale
      const sourceX = origin[0] + dx * cos + dy * sin,
        sourceY = origin[1] + dy * cos - dx * sin
      outline = mask.sample(sourceX, sourceY) * scale - offset
      if (outline <= 0.84) {
        const [height, thickness, trim = 0] = section(sourceX, sourceY, outline)
        mid = height
        half = Math.max(0.035, thickness)
        refined = outline + trim
      }
      lastX = x
      lastY = y
    }
    if (outline > 0.84) return outline
    const cap = Math.abs(z - center[2] - mid) - half
    const corner = Math.hypot(Math.max(refined + bevel, 0), Math.max(cap + bevel, 0))
    return Math.min(Math.max(refined + bevel, cap + bevel), 0) + corner - bevel
  }
}
