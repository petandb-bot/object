import { Box3, Mesh, type Texture } from 'three'
import type { AnalysisPreview } from '../morphology/protocol'
import type { Features } from '../analysis/features'
import { materials } from '../rendering/materials'
import { applyPhotograph } from '../rendering/photograph'
import { anatomy } from './anatomy'
import { apparition } from './apparition'
import { cast } from './cast'
import { displacement } from './displacement'
import { effigy } from './effigy'
import { fracture } from './fracture'
import { disposeMesh } from './geometry'
import { residue } from './residue'
import { sediment } from './sediment'
import type { Design, Sculpture } from './types'

export const engines = {residue, sediment, fracture, anatomy, apparition, displacement, cast, effigy}
export type EngineName = keyof typeof engines

export function sculpt(features: Features, design: Design, photograph?: Texture, analysis?: AnalysisPreview) {
  const engine = engines[design.engine as EngineName]
  if (!engine) throw new Error('Unknown sculpture engine.')
  const sculpture = engine.generate(features, design, analysis)
  if (photograph && design.texture !== 'grain' && sculpture.mesh instanceof Mesh) {
    const {tint, colorMix} = materials[design.material]
    applyPhotograph(sculpture.mesh, photograph, tint, colorMix)
  }
  return validateSculpture(sculpture)
}

export function validateSculpture(sculpture: Sculpture) {
  const box = new Box3().setFromObject(sculpture.mesh)
  if (!sculpture.count || box.isEmpty() || ![...box.min, ...box.max].every(Number.isFinite)) {
    disposeMesh(sculpture.mesh)
    throw new Error('This setting leaves no visible structure. Increase integrity or density.')
  }
  return {sculpture, box}
}
