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
import { shadeMatter } from '../rendering/matter'
import { softenFieldNormals } from '../rendering/normals'
import type { FormData } from './types'

export function assemble(form: FormData, design: Design, photo?: Texture): Sculpture {
  const group = new Group()
  let faces = 0,
    particles = 0
  try {
    for (const part of form.parts) {
      const count = part.positions.length / 3
      if (
        !count ||
        part.positions.length % 3 !== 0 ||
        part.indices.length % 3 !== 0 ||
        part.materialData.length !== count * 3 ||
        !part.materialData.every(Number.isFinite) ||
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
      geometry.setAttribute('materialData', new BufferAttribute(part.materialData, 3))
      if (part.kind === 'points') {
        geometry.setAttribute('aSize', new BufferAttribute(new Float32Array(count).fill(0.044), 1))
        geometry.setAttribute('aWeight', new BufferAttribute(new Float32Array(count).fill(0.64), 1))
        group.add(new Points(geometry, pointMaterial(design.material, true)))
        particles += count
      } else {
        geometry.setIndex(new BufferAttribute(part.indices, 1))
        geometry.computeVertexNormals()
        if (!geometry.attributes.normal.array.every(Number.isFinite)) {
          geometry.dispose()
          throw new Error('The material mesh contains an invalid normal.')
        }
        if (part.closed) softenFieldNormals(geometry)
        const material = surfaceMaterial(design.material)
        const mesh = new Mesh(geometry, material)
        if (photo && design.texture !== 'grain') {
          const { tint, colorMix } = materials[design.material]
          applyPhotograph(mesh, photo, tint, colorMix, true)
        }
        shadeMatter(material, part, design.material === 'Original')
        if (part.behavior === 'inclusion' && material.transparent) mesh.renderOrder = 2
        group.add(mesh)
        faces += part.indices.length / 3
      }
    }
  } catch (error) {
    disposeMesh(group)
    throw error
  }
  return { mesh: group, count: faces, unit: 'faces', particles, origin: form.formation && [0, 0, 0] }
}
