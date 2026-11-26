import { Box3 } from 'three'
import type { Features } from '../analysis/features'
import { anatomy } from './anatomy'
import { apparition } from './apparition'
import { displacement } from './displacement'
import { fracture } from './fracture'
import { disposeMesh } from './geometry'
import { residue } from './residue'
import { sediment } from './sediment'
import type { Design } from './types'

export const engines = {residue, sediment, fracture, anatomy, apparition, displacement}
export type EngineName = keyof typeof engines

export function sculpt(features: Features, design: Design) {
  const engine = engines[design.engine as EngineName]
  if (!engine) throw new Error('Unknown sculpture engine.')
  const sculpture = engine.generate(features, design)
  const box = new Box3().setFromObject(sculpture.mesh)
  if (!sculpture.count || box.isEmpty() || ![...box.min, ...box.max].every(Number.isFinite)) {
    disposeMesh(sculpture.mesh)
    throw new Error('This setting leaves no visible structure. Increase integrity or density.')
  }
  return {sculpture, box}
}
