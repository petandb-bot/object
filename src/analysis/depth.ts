import { clamp, normalizeDepth, resampleDepth, type PixelData } from './features'
import { mix } from './random'

export interface DepthRaster {
  width: number
  height: number
  depth: Float32Array
}

export interface DepthField extends DepthRaster {
  global: Float32Array
  slopeX: Float32Array
  slopeY: Float32Array
  curvature: Float32Array
  boundary: Float32Array
  occluded: Float32Array
}

export function depthSampler(width: number, height: number, values: Float32Array) {
  return (u: number, v: number) => {
    const x = clamp(u * width - 0.5, 0, width - 1)
    const y = clamp(v * height - 0.5, 0, height - 1)
    const a = Math.floor(x),
      b = Math.floor(y)
    const c = Math.min(width - 1, a + 1),
      d = Math.min(height - 1, b + 1)
    return mix(
      mix(values[b * width + a], values[b * width + c], x - a),
      mix(values[d * width + a], values[d * width + c], x - a),
      y - b,
    )
  }
}

export function refineDepth(input: DepthRaster, guide: PixelData, limit: number): DepthField {
  const { width: sw, height: sh } = input
  if (
    !Number.isInteger(sw) ||
    !Number.isInteger(sh) ||
    sw < 2 ||
    sh < 2 ||
    input.depth.length !== sw * sh
  )
    throw new Error('The depth tensor dimensions do not match its values.')
  const scale = Math.min(1, limit / Math.max(guide.width, guide.height))
  const width = Math.max(2, Math.round(guide.width * scale))
  const height = Math.max(2, Math.round(guide.height * scale))
  const raw = normalizeDepth(input.depth)
  const depth = resampleDepth(raw, sw, sh, width, height)
  const { width: gw, height: gh, rgba } = guide
  const pixel = (u: number, v: number) =>
    (Math.min(gh - 1, Math.floor(v * gh)) * gw + Math.min(gw - 1, Math.floor(u * gw))) * 4
  // Colour only resolves which side of a depth edge to sample. It cannot create new depth values.
  const radius = Math.max(1, Math.round(Math.max(sw, sh) / 230))
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height
    const sy = v * sh - 0.5
    const iy = clamp(Math.round(sy), 0, sh - 1)
    const top = Math.max(0, iy - radius),
      bottom = Math.min(sh - 1, iy + radius)
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width
      const sx = u * sw - 0.5
      const ix = clamp(Math.round(sx), 0, sw - 1)
      const left = Math.max(0, ix - radius),
        right = Math.min(sw - 1, ix + radius)
      const horizontal = Math.abs(raw[iy * sw + right] - raw[iy * sw + left])
      const vertical = Math.abs(raw[bottom * sw + ix] - raw[top * sw + ix])
      const edge = clamp((Math.max(horizontal, vertical) - 0.045) * 6)
      if (!edge) continue
      const i = y * width + x,
        p = pixel(u, v)
      let sum = 0,
        total = 0
      for (const wy of [top, iy, bottom])
        for (const wx of [left, ix, right]) {
          const q = pixel((wx + 0.5) / sw, (wy + 0.5) / sh)
          const color =
            (Math.abs(rgba[p] - rgba[q]) +
              Math.abs(rgba[p + 1] - rgba[q + 1]) +
              Math.abs(rgba[p + 2] - rgba[q + 2])) /
            255
          const spacing = ((wx - sx) ** 2 + (wy - sy) ** 2) / (radius * radius)
          const weight = 1 / ((0.5 + spacing) * (1 + color * color * 8))
          sum += raw[wy * sw + wx] * weight
          total += weight
        }
      depth[i] = mix(depth[i], sum / total, edge * 0.82)
    }
  }

  const global = new Float32Array(depth.length)
  const boundary = new Float32Array(depth.length)
  const occluded = new Float32Array(depth.length)
  const curvature = new Float32Array(depth.length)
  const slopeX = new Float32Array(depth.length)
  const slopeY = new Float32Array(depth.length)
  const near = Math.max(1, Math.round(Math.max(width, height) / 135))
  const far = near * 3
  const broad = Math.max(2, Math.round(Math.max(width, height) * 0.075))
  const at = (x: number, y: number) => depth[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)]
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x,
        d = depth[i]
      const l = at(x - near, y),
        r = at(x + near, y)
      const t = at(x, y - near),
        b = at(x, y + near)
      const dx = r - l,
        dy = b - t
      const wideX = at(x + far, y) - at(x - far, y)
      const wideY = at(x, y + far) - at(x, y - far)
      // A ramp has a proportional response at both scales. A depth step does not.
      const jump = Math.max(
        Math.abs(dx) - Math.abs(wideX) * 0.46,
        Math.abs(dy) - Math.abs(wideY) * 0.46,
      )
      const edge = clamp((jump - 0.03) * 7)
      boundary[i] = edge
      occluded[i] = edge * clamp((Math.max(l, r, t, b) - d - 0.025) * 5)
      slopeX[i] = dx * (1 - edge * 0.85)
      slopeY[i] = dy * (1 - edge * 0.85)
      curvature[i] = ((l + r + t + b) * 0.25 - d) * (1 - edge)
      global[i] =
        (d * 2 +
          at(x - broad, y) +
          at(x + broad, y) +
          at(x, y - broad) +
          at(x, y + broad) +
          at(x - broad, y - broad) +
          at(x + broad, y + broad) +
          at(x - broad, y + broad) +
          at(x + broad, y - broad)) /
        10
    }
  return { width, height, depth, global, boundary, occluded, curvature, slopeX, slopeY }
}
