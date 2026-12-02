import type { Vec } from '../engines/types'

export type Behavior = 'chalk' | 'wax' | 'skin' | 'alloy' | 'fiber' | 'inclusion'
export type MorphEngine = 'aggregate' | 'negative' | 'remains' | 'reverse' | 'cast' | 'effigy'
export interface MorphSettings {
  engine: MorphEngine
  seed: number
  materialSeed?: number
  matter?: Behavior
  memory: number
  mass: number
  cohesion: number
  complexity: number
}
export interface PartData {
  kind: 'surface' | 'points'
  behavior: Behavior
  closed?: boolean
  embedded?: boolean
  positions: Float32Array
  indices: Uint32Array
  appearance: Float32Array
  materialData: Float32Array
}
export interface FormData {
  parts: PartData[]
  fieldResolution: number
  generationMs: number
  volume: number
  boundsRetries?: number
  formation?: {
    iteration: number
    steps: number
    advanced: number
    occupied: number
    capacity: number
    simulationMs: number
  }
}
export type Field = (x: number, y: number, z: number) => number
export interface Body {
  center: Vec
  radii: Vec
  direction: number
  exponent: number
}
