import type { Object3D } from 'three'
import type { Features } from '../analysis/features'
import type { TextureStyle } from '../rendering/photograph'
import type { MaterialName } from '../rendering/materials'

export type Parameter = 'depth' | 'integrity' | 'density' | 'structure'
export type Parameters = Record<Parameter, number>
export interface Design {
  engine: string
  material: MaterialName
  seed: number
  texture?: TextureStyle
  parameters: Parameters
}
export interface Sculpture {
  mesh: Object3D
  count: number
  unit: 'particles' | 'faces'
}
export interface Engine {
  name: string
  description: string
  generate: (features: Features, design: Design) => Sculpture
}
export type Vec = [number, number, number]
