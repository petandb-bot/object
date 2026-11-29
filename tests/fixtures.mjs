export function fixture(layout, width = 60, height = 48) {
  const rgba = new Uint8ClampedArray(width * height * 4)
  const depth = new Float32Array(width * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const sample = layout((x + 0.5) / width, (y + 0.5) / height)
      rgba.set([...sample.slice(0, 3), 255], i * 4)
      depth[i] = sample[3]
    }
  return { pixels: { width, height, rgba }, depth }
}

export const buildings = (u, v) => {
  if (v > 0.87) return [145, 121, 96, 0.76]
  if ((u > 0.16 && u < 0.42 && v > 0.15) || (u > 0.65 && u < 0.8 && v > 0.29))
    return [161, 134, 119, 0.83]
  if (u > 0.57 && u < 0.94 && v > 0.55) return [110, 125, 137, 0.55]
  return [42, 56, 66, 0.09]
}

export const branch = (u, v) => {
  if (Math.abs(u - 0.64 + (v - 0.72) * 0.52) < 0.052 && v > 0.12) return [131, 104, 64, 0.67]
  if (Math.hypot(u - 0.24, (v - 0.33) * 0.7) < 0.18 || Math.hypot(u - 0.62, (v - 0.47) * 0.82) < 0.16)
    return [53, 109, 74, 0.89]
  return [108, 124, 110, 0.22]
}
