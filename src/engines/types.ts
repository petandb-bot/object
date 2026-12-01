import type { Object3D } from 'three'
import type { Features } from '../analysis/features'
import type { Behavior } from '../morphology/types'
import type { AnalysisPreview } from '../morphology/protocol'
import type { TextureStyle } from '../rendering/photograph'
import type { MaterialName } from '../rendering/materials'

export type Parameter = 'depth' | 'integrity' | 'density' | 'structure'
export type Parameters = Record<Parameter, number>
export interface Design {
  engine: string
  material: MaterialName
  seed: number
  texture?: TextureStyle
  classic?: boolean
  matter?: Behavior
  age?: number
  parameters: Parameters
}
export interface Sculpture {
  mesh: Object3D
  count: number
  unit: 'particles' | 'faces'
  particles?: number
  origin?: Vec
}
export interface Engine {
  name: string
  description: string
  generate: (features: Features, design: Design, analysis?: AnalysisPreview) => Sculpture
}
export type Vec = [number, number, number]
