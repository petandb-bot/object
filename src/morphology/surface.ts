import type { Vec } from '../engines/types'
import type { Behavior, Field, PartData } from './types'

export type Appearance = [number, number, number, number, number, number]
export type Paint = (x: number, y: number, z: number) => Appearance

export class PartBuilder {
  private positions: number[] = []
  private appearance: number[] = []
  private indices: number[] = []

  point(x: number, y: number, z: number, appearance: Appearance) {
    const index = this.positions.length / 3
    this.positions.push(x, y, z)
    this.appearance.push(...appearance)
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
  const step = (2 * Math.max(...half)) / resolution
  const [nx, ny, nz] = half.map((value) => Math.ceil((2 * value) / step) + 1)
  const xy = nx * ny
  const lattice = new Float32Array(xy * nz)
  const vertexId = new Int32Array(lattice.length).fill(-1)
  const corners = [0, 1, nx, nx + 1, xy, xy + 1, xy + nx, xy + nx + 1]
  const output = new PartBuilder()
  let occupied = 0
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const edge = x === 0 || y === 0 || z === 0 || x === nx - 1 || y === ny - 1 || z === nz - 1
        const distance = field(x * step - half[0], y * step - half[1], z * step - half[2])
        if (!Number.isFinite(distance))
          throw new Error('The sculpture field contained an invalid coordinate.')
        const value = edge ? Math.max(step * 0.5, distance) : distance
        lattice[x + y * nx + z * xy] = value
        if (value < 0) occupied++
      }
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
        vertexId[i] = output.point(px, py, pz, paint(px, py, pz))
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
  return { part: output.finish(material), volume: occupied * step ** 3 }
}
