import type { Features } from '../analysis/features'
import type { Region, RegionLink } from '../analysis/regions'
import type { FormationSettings } from '../formation/types'
import type { FormData, MorphSettings } from './types'

export interface AnalysisPreview {
  width: number
  height: number
  labels: Uint16Array
  voidness: Float32Array
  regions: Pick<
    Region,
    'id' | 'centroid' | 'direction' | 'elongation' | 'role' | 'color' | 'boundary'
  >[]
  links: RegionLink[]
  analysisMs: number
}

export type SculptureSettings = MorphSettings | FormationSettings

export type Request =
  | { type: 'analysis'; revision: number; features: Features; compact: boolean }
  | { type: 'form'; revision: number; id: number; settings: SculptureSettings }

export type Response =
  | { type: 'analysis'; revision: number; preview: AnalysisPreview }
  | { type: 'form'; revision: number; id: number; form: FormData }
  | { type: 'error'; revision: number; id?: number; message: string }
