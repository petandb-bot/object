import type { BufferGeometry } from 'three'

/** Soften lattice-scale lighting changes on closed fields while retaining sharp folds. */
export function softenFieldNormals(geometry: BufferGeometry) {
  const triangles = geometry.index!.array
  const normal = geometry.getAttribute('normal')
  const values = normal.array
  const neighbors = new Float32Array(values.length)
  const weights = new Uint16Array(normal.count)

  function share(a: number, b: number) {
    const i = a * 3
    const j = b * 3
    const dot = values[i] * values[j] + values[i + 1] * values[j + 1] + values[i + 2] * values[j + 2]
    if (dot < 0.82) return
    weights[a]++
    weights[b]++
    for (let axis = 0; axis < 3; axis++) {
      neighbors[i + axis] += values[j + axis]
      neighbors[j + axis] += values[i + axis]
    }
  }

  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i],
      b = triangles[i + 1],
      c = triangles[i + 2]
    share(a, b)
    share(b, c)
    share(c, a)
  }
  for (let i = 0; i < normal.count; i++) {
    if (!weights[i]) continue
    const scale = 0.32 / weights[i]
    const offset = i * 3
    const x = values[offset] + scale * neighbors[offset]
    const y = values[offset + 1] + scale * neighbors[offset + 1]
    const z = values[offset + 2] + scale * neighbors[offset + 2]
    const length = Math.hypot(x, y, z)
    if (length) normal.setXYZ(i, x / length, y / length, z / length)
  }
}
