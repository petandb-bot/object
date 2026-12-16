import type { DepthRaster } from './depth'
import type { PixelData } from './features'

export const MODEL = 'onnx-community/depth-anything-v2-small'
export const REVISION = '4472b7362082ad9968fee890ca0f1e5aca36b93d'
export type Backend = 'webgpu' | 'wasm'
export type DepthRequest = PixelData & { id: number }
export type DepthMessage =
  | {
      id: number
      type: 'progress'
      backend: Backend
      phase: 'loading' | 'inference' | 'fallback'
      percent?: number
    }
  | (DepthRaster & { id: number; type: 'result'; backend: Backend })
  | { id: number; type: 'error'; message: string }
