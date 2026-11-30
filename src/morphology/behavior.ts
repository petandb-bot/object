import type { Behavior } from './types'
import type { Vec } from '../engines/types'

export interface MaterialBehavior {
  exponent: number
  seam: number
  erosion: number
  tint: Vec
}
export const behavior: Record<Behavior, MaterialBehavior> = {
  chalk: { exponent: 3.1, seam: 0.1, erosion: 0.075, tint: [0.4, 0.36, 0.3] },
  wax: { exponent: 2, seam: 0.39, erosion: 0.015, tint: [0.43, 0.27, 0.17] },
  skin: { exponent: 2.4, seam: 0.13, erosion: 0.018, tint: [0.4, 0.3, 0.23] },
  alloy: { exponent: 4.7, seam: 0.1, erosion: 0.025, tint: [0.19, 0.24, 0.27] },
  fiber: { exponent: 2.1, seam: 0.12, erosion: 0.04, tint: [0.21, 0.15, 0.081] },
  inclusion: { exponent: 2.2, seam: 0.25, erosion: 0.02, tint: [0.24, 0.38, 0.37] },
}
