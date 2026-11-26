export interface PixelData {
  width: number
  height: number
  rgba: Uint8ClampedArray
}

export interface Features {
  width: number
  height: number
  aspect: number
  color: Float32Array
  depth: Float32Array
  gradient: Float32Array
  edge: Float32Array
  luminance: Float32Array
  contrast: Float32Array
  texture: Float32Array
  normal: Float32Array
  foreground: Float32Array
}

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))
const luminance = (r: number, g: number, b: number) => (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255
const linear = (value: number) => value <= 10.31475 ? value / 3294.6 : ((value / 255 + 0.055) / 1.055) ** 2.4

export function normalizeDepth(input: Float32Array) {
  const ordered = input.filter(Number.isFinite).sort()
  const near = ordered[Math.floor((ordered.length - 1) * 0.98)]
  const far = ordered[Math.floor((ordered.length - 1) * 0.02)]
  if (!Number.isFinite(near - far) || near - far < 1e-6) throw new Error('The depth map has no usable variation.')
  return input.map(value => Number.isFinite(value) ? clamp((value - far) / (near - far)) : 0.5)
}

export function approximateDepth({width, height, rgba}: PixelData) {
  return Float32Array.from({length: width * height}, (_, i) => {
    const p = i * 4
    const darkness = 1 - luminance(rgba[p], rgba[p + 1], rgba[p + 2])
    return 0.62 * (Math.floor(i / width) / (height - 1)) + 0.38 * darkness
  })
}

export function extractFeatures({width, height, rgba}: PixelData, rawDepth: Float32Array, aspect: number): Features {
  const count = width * height
  if (rawDepth.length !== count) throw new Error('The depth map does not match the image grid.')
  const depth = normalizeDepth(rawDepth)
  const color = new Float32Array(count * 3)
  const normal = new Float32Array(count * 3)
  const light = new Float32Array(count)
  const gradient = new Float32Array(count)
  const edge = new Float32Array(count)
  const contrast = new Float32Array(count)
  const texture = new Float32Array(count)
  const foreground = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const p = i * 4
    const c = i * 3
    color[c] = linear(rgba[p])
    color[c + 1] = linear(rgba[p + 1])
    color[c + 2] = linear(rgba[p + 2])
    light[i] = luminance(rgba[p], rgba[p + 1], rgba[p + 2])
  }
  const sample = (values: Float32Array, x: number, y: number) =>
    values[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)]
  const colorSample = (x: number, y: number, channel: number) =>
    rgba[(clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)) * 4 + channel]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const dzx = sample(depth, x + 1, y) - sample(depth, x - 1, y)
      const dzy = sample(depth, x, y + 1) - sample(depth, x, y - 1)
      const lx = sample(light, x + 1, y) - sample(light, x - 1, y)
      const ly = sample(light, x, y + 1) - sample(light, x, y - 1)
      gradient[i] = clamp(Math.hypot(dzx, dzy) * 4.8)
      const colorEdge = Math.hypot(
        colorSample(x + 1, y, 0) - colorSample(x - 1, y, 0),
        colorSample(x, y + 1, 2) - colorSample(x, y - 1, 2),
      )
      edge[i] = clamp(Math.hypot(lx, ly) * 2.4 + colorEdge * 0.008)
      const mean = (sample(light, x - 2, y - 2) + sample(light, x + 2, y - 2) +
        sample(light, x - 2, y + 2) + sample(light, x + 2, y + 2)) / 4
      contrast[i] = clamp(Math.abs(light[i] - mean) * 4)
      const surround = (sample(light, x - 1, y) + sample(light, x + 1, y) +
        sample(light, x, y - 1) + sample(light, x, y + 1)) / 4
      texture[i] = clamp(Math.abs(light[i] - surround) * 9)
      const length = Math.hypot(dzx * 12, dzy * 12, 1)
      normal.set([-dzx * 12 / length, dzy * 12 / length, 1 / length], i * 3)
      foreground[i] = clamp((depth[i] - 0.08) * 2.55 + gradient[i] * .16 + edge[i] * .15)
    }
  }
  return {width, height, aspect, color, depth, gradient, edge, luminance: light, contrast, texture, normal, foreground}
}

export function resampleDepth(data: Float32Array, sw: number, sh: number, width: number, height: number) {
  const result = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    const py = clamp((y + 0.5) * sh / height - 0.5, 0, sh - 1)
    const top = Math.floor(py)
    const bottom = Math.min(sh - 1, top + 1)
    for (let x = 0; x < width; x++) {
      const px = clamp((x + 0.5) * sw / width - 0.5, 0, sw - 1)
      const left = Math.floor(px)
      const right = Math.min(sw - 1, left + 1)
      const tx = px - left
      const ty = py - top
      result[y * width + x] =
        (data[top * sw + left] * (1 - tx) + data[top * sw + right] * tx) * (1 - ty) +
        (data[bottom * sw + left] * (1 - tx) + data[bottom * sw + right] * tx) * ty
    }
  }
  return result
}
