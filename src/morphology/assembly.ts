import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  Points,
  type Texture,
} from 'three'
import { disposeMesh } from '../engines/geometry'
import type { Design, Sculpture } from '../engines/types'
import { materials, pointMaterial, surfaceColor, surfaceMaterial } from '../rendering/materials'
import { applyPhotograph } from '../rendering/photograph'
import type { Behavior, FormData } from './types'

const materialsByBehavior: Record<
  Behavior,
  { roughness: number; metalness: number; opacity: number; coat: number }
> = {
  chalk: { roughness: 0.94, metalness: 0.02, opacity: 1, coat: 0 },
  wax: { roughness: 0.51, metalness: 0.06, opacity: 1, coat: 0.28 },
  skin: { roughness: 0.64, metalness: 0.02, opacity: 0.61, coat: 0.12 },
  alloy: { roughness: 0.39, metalness: 0.55, opacity: 1, coat: 0.22 },
  fiber: { roughness: 0.92, metalness: 0.05, opacity: 1, coat: 0.03 },
  inclusion: { roughness: 0.26, metalness: 0.21, opacity: 0.7, coat: 0.68 },
}

export function assemble(form: FormData, design: Design, photo?: Texture): Sculpture {
  const group = new Group()
  let faces = 0,
    particles = 0
  try {
    for (const part of form.parts) {
      const count = part.positions.length / 3
      if (
        !count ||
        !part.positions.every(Number.isFinite) ||
        part.appearance.length !== count * 6 ||
        !part.appearance.every(Number.isFinite) ||
        part.indices.some((i) => i >= count)
      )
        throw new Error('The morphology worker returned an invalid mesh.')
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(part.positions, 3))
      const appearance = new InterleavedBuffer(part.appearance, 6)
      geometry.setAttribute('uv', new InterleavedBufferAttribute(appearance, 2, 3))
      geometry.setAttribute('photoWeight', new InterleavedBufferAttribute(appearance, 1, 5))
      const color = new Float32Array(count * 3)
      for (let i = 0; i < count; i++) {
        const rgb: [number, number, number] = [
          part.appearance[i * 6],
          part.appearance[i * 6 + 1],
          part.appearance[i * 6 + 2],
        ]
        color.set(surfaceColor(design.material, rgb), i * 3)
      }
      geometry.setAttribute('color', new BufferAttribute(color, 3))
      if (part.kind === 'points') {
        geometry.setAttribute('aSize', new BufferAttribute(new Float32Array(count).fill(0.044), 1))
        geometry.setAttribute('aWeight', new BufferAttribute(new Float32Array(count).fill(0.64), 1))
        group.add(new Points(geometry, pointMaterial(design.material, true)))
        particles += count
      } else {
        geometry.setIndex(new BufferAttribute(part.indices, 1))
        geometry.computeVertexNormals()
        const material = surfaceMaterial(design.material)
        const behavior = materialsByBehavior[part.behavior]
        if (design.material === 'Original') {
          material.roughness = behavior.roughness
          material.metalness = behavior.metalness
          material.clearcoat = behavior.coat
        }
        material.opacity *= behavior.opacity
        material.transparent = material.opacity < 1
        material.depthWrite = !material.transparent
        const mesh = new Mesh(geometry, material)
        if (photo && design.texture !== 'grain') {
          const { tint, colorMix } = materials[design.material]
          applyPhotograph(mesh, photo, tint, colorMix)
        }
        group.add(mesh)
        faces += part.indices.length / 3
      }
    }
  } catch (error) {
    disposeMesh(group)
    throw error
  }
  return { mesh: group, count: faces, unit: 'faces', particles }
}
