import type { Vec } from '../engines/types'
import { profiles } from './behavior'
import type { Behavior, Field, PartData } from './types'

export type Appearance = [number, number, number, number, number, number, number?, number?, number?]
export type Paint = (x: number, y: number, z: number) => Appearance

export class PartBuilder {
  private positions: number[] = []
  private appearance: number[] = []
  private materialData: number[] = []
  private indices: number[] = []

  point(x: number, y: number, z: number, appearance: Appearance) {
    const index = this.positions.length / 3
    this.positions.push(x, y, z)
    const [r, g, b, u, v, weight, wear, grain, thickness] = appearance
    this.appearance.push(r, g, b, u, v, weight)
    this.materialData.push(wear ?? 0, grain ?? 0.5, thickness ?? 0.5)
    return index
  }

  quad(a: number, b: number, c: number, d: number) {
    this.indices.push(a, b, c, a, c, d)
  }

  finish(behavior: Behavior, kind: PartData['kind'] = 'surface'): PartData {
    return {
      kind,
      behavior,
      positions: new Float32Array(this.positions),
      appearance: new Float32Array(this.appearance),
      materialData: new Float32Array(this.materialData),
      indices: new Uint32Array(this.indices),
    }
  }
}

const edges = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
]

function columnThickness(lattice: Float32Array, stride: number, depth: number, step: number) {
  const thickness = new Float32Array(lattice.length)
  for (let column = 0; column < stride; column++) {
    for (let z = 1; z < depth - 1; z++) {
      const start = column + z * stride
      if (lattice[start] >= 0) continue
      const first = z
      while (lattice[column + (z + 1) * stride] < 0) z++
      const end = column + z * stride
      const near = lattice[start] / (lattice[start] - lattice[start - stride])
      const far = lattice[end] / (lattice[end] - lattice[end + stride])
      for (let layer = first; layer <= z; layer++) {
        thickness[column + layer * stride] = (z - first + near + far) * step
      }
    }
  }
  return thickness
}

export function surfaceNets(
  field: Field,
  paint: Paint,
  resolution: number,
  material: Behavior,
  half: Vec,
  anchor?: Vec,
) {
  const original = half
  let origin: Vec
  let retries = 0
  let step: number, nx: number, ny: number, nz: number, xy: number
  let lattice: Float32Array
  let occupied: number
  let deepest: number
  let interior: Vec = [0, 0, 0]
  for (;;) {
    step = (2 * Math.max(...half)) / resolution
    ;[nx, ny, nz] = half.map((value) => Math.ceil((2 * value) / step) + 1)
    // Move the sampling phase, never the geometry or the voxel budget.
    origin = half.map((extent, axis) => {
      const point = anchor?.[axis]
      return point === undefined ? -extent : point - Math.round((point + extent) / step) * step
    }) as Vec
    xy = nx * ny
    lattice = new Float32Array(xy * nz)
    occupied = 0
    deepest = 0
    const touched = [false, false, false]
    let deepestIndex = -1
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++)
        for (let z = 0; z < nz; z++) {
          const px = x * step + origin[0],
            py = y * step + origin[1],
            pz = z * step + origin[2]
          const distance = field(px, py, pz)
          const index = x + y * nx + z * xy
          // Preserve the original z-major tie break for embedded pigment.
          if (distance < deepest || (distance === deepest && index < deepestIndex)) {
            deepestIndex = index
            deepest = distance
            interior = [px, py, pz]
          }
          if (!Number.isFinite(distance))
            throw new Error('The sculpture field contained an invalid coordinate.')
          lattice[index] = distance
          if (distance <= 0) {
            if (distance < 0) occupied++
            if (x === 0 || x === nx - 1) touched[0] = true
            if (y === 0 || y === ny - 1) touched[1] = true
            if (z === 0 || z === nz - 1) touched[2] = true
          }
        }
    if (!touched.some(Boolean)) break
    if (retries === 3) throw new Error('The sculpture extends beyond the adaptive field.')
    retries++
    half = half.map((value, axis) =>
      touched[axis] ? value + Math.max(step * 3, original[axis] * 0.48) : value,
    ) as Vec
  }
  const vertexId = new Int32Array(lattice.length).fill(-1)
  const corners = [0, 1, nx, nx + 1, xy, xy + 1, xy + nx, xy + nx + 1]
  const output = new PartBuilder()
  const thickness =
    profiles[material].optical.absorption > 0 ? columnThickness(lattice, xy, nz, step) : undefined
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const i = x + y * nx + z * xy
        const first = lattice[i] < 0
        if (corners.every((offset) => lattice[i + offset] < 0 === first)) continue
        let u = 0,
          v = 0,
          w = 0,
          hits = 0
        for (const [a, b] of edges) {
          const left = lattice[i + corners[a]],
            right = lattice[i + corners[b]]
          if (left < 0 === right < 0) continue
          const t = left / (left - right)
          u += (a & 1) + ((b & 1) - (a & 1)) * t
          v += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t
          w += (a >> 2) + ((b >> 2) - (a >> 2)) * t
          hits++
        }
        const px = (x + u / hits) * step + origin[0],
          py = (y + v / hits) * step + origin[1],
          pz = (z + w / hits) * step + origin[2]
        const appearance = paint(px, py, pz)
        if (thickness) {
          const fx = u / hits
          const fy = v / hits
          const near = w / hits < 0.5 ? 0 : xy
          const far = xy - near
          let path = 0
          let weights = 0
          for (let corner = 0; corner < 4; corner++) {
            const column = i + corners[corner]
            const span = thickness[column + near] || thickness[column + far]
            if (!span) continue
            const weight = (corner & 1 ? fx : 1 - fx) * (corner & 2 ? fy : 1 - fy)
            path += span * weight
            weights += weight
          }
          appearance[8] =
            weights > 0.00001 ? Math.min(1, Math.max(0.05, path / weights / 1.65)) : 0.05
        }
        vertexId[i] = output.point(px, py, pz, appearance)
        const face = (a: number, b: number, c: number) => {
          const p = vertexId[i],
            q = vertexId[a],
            r = vertexId[b],
            s = vertexId[c]
          if (Math.min(p, q, r, s) < 0) return
          if (first) output.quad(p, q, r, s)
          else output.quad(p, s, r, q)
        }
        if (y && z && lattice[i + 1] < 0 !== first) face(i - nx, i - nx - xy, i - xy)
        if (x && z && lattice[i + nx] < 0 !== first) face(i - xy, i - xy - 1, i - 1)
        if (x && y && lattice[i + xy] < 0 !== first) face(i - 1, i - 1 - nx, i - nx)
      }
  return {
    part: { ...output.finish(material), closed: true },
    volume: occupied * step ** 3,
    boundsRetries: retries,
    interior,
    clearance: -deepest,
  }
}
