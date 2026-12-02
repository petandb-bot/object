import type { Vec } from '../engines/types'
import type { MorphSettings } from '../morphology/types'

export type Formation = 'accretion' | 'excavation' | 'negotiation' | 'differentiation'
export type FormationSettings = Omit<MorphSettings, 'engine'> & {
  engine: Formation
  formationSeed: number
  age: number
}

export interface FormationSeed {
  point: Vec
  uv: [number, number]
  region: number
  axis: [number, number]
  size: Vec
  polarity: number
  vitality: number
  resistance: number
  memory: number
}

export interface FormationState {
  iteration: number
  occupied: number
  owner: Uint8Array
  density: Uint8Array
  birth: Uint8Array
  erosion: Uint8Array
  contact: Uint8Array
  mineral: Uint8Array
}
