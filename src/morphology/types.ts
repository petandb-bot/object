import type { Vec } from '../engines/types'

export type Behavior = 'chalk' | 'wax' | 'skin' | 'alloy' | 'fiber' | 'inclusion'
export type MorphEngine = 'aggregate' | 'negative' | 'remains' | 'reverse' | 'cast' | 'effigy'
export interface MorphSettings {
  engine: MorphEngine
  seed: number
  memory: number
  mass: number
  cohesion: number
  complexity: number
}
export interface PartData {
  kind: 'surface' | 'points'
  behavior: Behavior
  positions: Float32Array
  indices: Uint32Array
  appearance: Float32Array
}
export interface FormData {
  parts: PartData[]
  fieldResolution: number
  generationMs: number
  volume: number
}
export type Field = (x: number, y: number, z: number) => number
export interface Body {
  center: Vec
  radii: Vec
  direction: number
  exponent: number
}
