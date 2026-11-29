import {
  BufferGeometry, Float32BufferAttribute, Mesh, Points, type Material, type Object3D,
} from 'three'
import { clamp, type Features } from '../analysis/features'
import type { Design, Sculpture, Vec } from './types'

export function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let next = Math.imul(state ^ state >>> 15, 1 | state)
    next ^= next + Math.imul(next ^ next >>> 7, 61 | next)
    return ((next ^ next >>> 14) >>> 0) / 4294967296
  }
}

export function variation(seed: number, x: number, y: number) {
  return random(seed ^ Math.imul(x, 73856093) ^ Math.imul(y, 19349663))()
}

export function field(seed: number, x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const low = variation(seed, ix, iy) * (1 - sx) + variation(seed, ix + 1, iy) * sx
  const high = variation(seed, ix, iy + 1) * (1 - sx) + variation(seed, ix + 1, iy + 1) * sx
  return low * (1 - sy) + high * sy
}

export const scaleDepth = (design: Design) => .12 + design.parameters.depth * 2.75
export const mix = (a: number, b: number, t: number) => a * (1 - t) + b * t

export function projector(features: Features) {
  const width = 4.8 * Math.min(1, features.aspect)
  const height = width / features.aspect
  return (x: number, y: number, z: number): Vec => [
    (x / (features.width - 1) - .5) * width,
    (.5 - y / (features.height - 1)) * height,
    z,
  ]
}

export function sampleColor(f: Features, i: number, gain = 1, veil = .018): Vec {
  const c = i * 3
  return [
    clamp(f.color[c] * gain + veil),
    clamp(f.color[c + 1] * gain + veil * .87),
    clamp(f.color[c + 2] * gain + veil * .70),
  ]
}

export function setColors(geometry: BufferGeometry, colors: number[]) {
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
}

export function photoCoordinates(features: Features, x: number, y: number, weight: number): Vec {
  return [(x + .5) / features.width, 1 - (y + .5) / features.height, weight]
}

export class Surface {
  private positions: number[] = []
  private colors: number[] = []
  private triangles: number[] = []
  private uv: number[] = []
  private photoWeights: number[] = []
  vertex(p: Vec, color: Vec, photo: Vec) {
    const index = this.positions.length / 3
    this.positions.push(...p)
    this.colors.push(...color)
    this.uv.push(photo[0], photo[1])
    this.photoWeights.push(photo[2])
    return index
  }
  triangle(a: number, b: number, c: number) {
    this.triangles.push(a, b, c)
  }
  quad(a: number, b: number, c: number, d: number) {
    this.triangle(a, b, c)
    this.triangle(a, c, d)
  }
  finish(material: Material): Sculpture {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    setColors(geometry, this.colors)
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    geometry.setAttribute('photoWeight', new Float32BufferAttribute(this.photoWeights, 1))
    geometry.setIndex(this.triangles)
    geometry.computeVertexNormals()
    return {mesh: new Mesh(geometry, material), count: this.triangles.length / 3, unit: 'faces'}
  }
}

export class Specks {
  private positions: number[] = []
  private colors: number[] = []
  private sizes: number[] = []
  private weights: number[] = []
  add(p: Vec, color: Vec, size: number, weight = 1) {
    this.positions.push(...p)
    this.colors.push(...color)
    this.sizes.push(size)
    this.weights.push(weight)
  }
  finish(material: Material): Sculpture {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    setColors(geometry, this.colors)
    geometry.setAttribute('aSize', new Float32BufferAttribute(this.sizes, 1))
    geometry.setAttribute('aWeight', new Float32BufferAttribute(this.weights, 1))
    return {mesh: new Points(geometry, material), count: this.sizes.length, unit: 'particles'}
  }
}

export function disposeMesh(object: Object3D) {
  object.traverse(child => {
    if (!(child instanceof Mesh || child instanceof Points)) return
    child.geometry.dispose()
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    for (const material of materials) material.dispose()
  })
}
