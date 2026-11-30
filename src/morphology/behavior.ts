import type { Behavior } from './types'
import type { Vec } from '../engines/types'

interface MaterialProfile {
  morphology: {
    exponent: number
    seam: number
    erosion: number
    thickness: number
    bevel: number
    tension: number
    sag: number
    fold: number
  }
  internal: { pores: number; strata: number; branches: number; shell: number }
  surface: { roughness: number; metalness: number; coat: number; micro: number; frequency: number }
  optical: { opacity: number; absorption: number; tint: Vec }
  memory: { trace: number; pigment: number; exposure: number; depth: number }
}

export const profiles: Record<Behavior, MaterialProfile> = {
  chalk: {
    morphology: {
      exponent: 3.1,
      seam: 0.09,
      erosion: 0.2,
      thickness: 0.86,
      bevel: 0.09,
      tension: 0.32,
      sag: 0.03,
      fold: 0.06,
    },
    internal: { pores: 4, strata: 0.8, branches: 2, shell: 0 },
    surface: { roughness: 0.96, metalness: 0.01, coat: 0, micro: 0.19, frequency: 36 },
    optical: { opacity: 1, absorption: 0, tint: [0.57, 0.52, 0.44] },
    memory: { trace: 0.52, pigment: 0.36, exposure: 0.85, depth: 0.48 },
  },
  wax: {
    morphology: {
      exponent: 2,
      seam: 0.47,
      erosion: 0.025,
      thickness: 1.21,
      bevel: 0.22,
      tension: 0.23,
      sag: 0.28,
      fold: 0.09,
    },
    internal: { pores: 0, strata: 0.22, branches: 0, shell: 0 },
    surface: { roughness: 0.47, metalness: 0.025, coat: 0.28, micro: 0.026, frequency: 16 },
    optical: { opacity: 0.96, absorption: 0.32, tint: [0.53, 0.29, 0.125] },
    memory: { trace: 0.24, pigment: 0.67, exposure: 0.28, depth: 0.77 },
  },
  skin: {
    morphology: {
      exponent: 2.4,
      seam: 0.11,
      erosion: 0.062,
      thickness: 0.4,
      bevel: 0.041,
      tension: 0.82,
      sag: 0.34,
      fold: 0.51,
    },
    internal: { pores: 1, strata: 0.37, branches: 0, shell: 0 },
    surface: { roughness: 0.68, metalness: 0.03, coat: 0.1, micro: 0.145, frequency: 38 },
    optical: { opacity: 0.79, absorption: 0.29, tint: [0.48, 0.32, 0.25] },
    memory: { trace: 0.79, pigment: 0.4, exposure: 0.58, depth: 0.27 },
  },
  alloy: {
    morphology: {
      exponent: 4.7,
      seam: 0.12,
      erosion: 0.095,
      thickness: 0.76,
      bevel: 0.053,
      tension: 0.61,
      sag: 0.06,
      fold: 0.68,
    },
    internal: { pores: 1, strata: 0.57, branches: 0, shell: 0 },
    surface: { roughness: 0.46, metalness: 0.61, coat: 0.22, micro: 0.083, frequency: 31 },
    optical: { opacity: 1, absorption: 0, tint: [0.25, 0.29, 0.31] },
    memory: { trace: 0.39, pigment: 0.27, exposure: 0.47, depth: 0.46 },
  },
  fiber: {
    morphology: {
      exponent: 2.1,
      seam: 0.15,
      erosion: 0.13,
      thickness: 0.59,
      bevel: 0.065,
      tension: 0.68,
      sag: 0.14,
      fold: 0.31,
    },
    internal: { pores: 1, strata: 0.38, branches: 5, shell: 0 },
    surface: { roughness: 0.87, metalness: 0.07, coat: 0.05, micro: 0.16, frequency: 50 },
    optical: { opacity: 1, absorption: 0, tint: [0.35, 0.22, 0.106] },
    memory: { trace: 0.32, pigment: 0.47, exposure: 0.51, depth: 0.57 },
  },
  inclusion: {
    morphology: {
      exponent: 2.2,
      seam: 0.26,
      erosion: 0.021,
      thickness: 1.27,
      bevel: 0.15,
      tension: 0.4,
      sag: 0.11,
      fold: 0.16,
    },
    internal: { pores: 0, strata: 0.28, branches: 1, shell: 0.15 },
    surface: { roughness: 0.29, metalness: 0.11, coat: 0.55, micro: 0.047, frequency: 24 },
    optical: { opacity: 0.56, absorption: 0.73, tint: [0.3, 0.48, 0.41] },
    memory: { trace: 0.16, pigment: 0.86, exposure: 0.41, depth: 0.88 },
  },
}
