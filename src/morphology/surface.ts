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

export function surfaceNets(
  field: Field,
  paint: Paint,
  resolution: number,
  material: Behavior,
  half: Vec,
) {
  const original = half
  let retries = 0
  let step: number, nx: number, ny: number, nz: number, xy: number
  let lattice: Float32Array
  let occupied: number
  let deepest: number
  let interior: Vec = [0, 0, 0]
  for (;;) {
    step = (2 * Math.max(...half)) / resolution
    ;[nx, ny, nz] = half.map((value) => Math.ceil((2 * value) / step) + 1)
    xy = nx * ny
    lattice = new Float32Array(xy * nz)
    occupied = 0
    deepest = 0
    const touched = [false, false, false]
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const px = x * step - half[0],
            py = y * step - half[1],
            pz = z * step - half[2]
          const distance = field(px, py, pz)
          if (distance < deepest) {
            deepest = distance
            interior = [px, py, pz]
          }
          if (!Number.isFinite(distance))
            throw new Error('The sculpture field contained an invalid coordinate.')
          lattice[x + y * nx + z * xy] = distance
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
  const measureThickness = profiles[material].optical.absorption > 0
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
        const px = (x + u / hits) * step - half[0],
          py = (y + v / hits) * step - half[1],
          pz = (z + w / hits) * step - half[2]
        const appearance = paint(px, py, pz)
        if (measureThickness) {
          // Take the nearest interior column from the eight corners of the surface cell.
          let inside = i
          let nearest = Infinity
          corners.forEach((offset, k) => {
            if (lattice[i + offset] >= 0) return
            const distance =
              ((k & 1) - u / hits) ** 2 + (((k >> 1) & 1) - v / hits) ** 2 + ((k >> 2) - w / hits) ** 2
            if (distance < nearest) {
              inside = i + offset
              nearest = distance
            }
          })
          let layers = 1
          for (const direction of [-xy, xy]) {
            for (let cell = inside + direction; lattice[cell] < 0; cell += direction) layers++
          }
          appearance[8] = Math.min(1, Math.max(0.07, ((layers - 0.45) * step) / 1.65))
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
    part: output.finish(material),
    volume: occupied * step ** 3,
    boundsRetries: retries,
    interior,
    clearance: -deepest,
  }
}
