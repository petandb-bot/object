import { clamp } from './features'
import { regionCell, type RegionMap } from './regions'
import type { Vec } from '../engines/types'

export function sourceProjection(
  origin: Vec,
  center: Vec,
  scale: number,
  width: number,
  height: number,
  angle = 0,
) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  return (x: number, y: number): [number, number] => {
    const dx = (x - center[0]) / scale,
      dy = (y - center[1]) / scale
    return [
      (origin[0] + dx * cos + dy * sin) / width + 0.5,
      0.5 - (origin[1] + dy * cos - dx * sin) / height,
    ]
  }
}

export function sourceSample(map: RegionMap, region: number, u: number, v: number) {
  const cell = regionCell(map, u, v)
  const retained = u >= 0 && u <= 1 && v >= 0 && v <= 1 && map.labels[cell] === region
  return { cell, retained, u: clamp(u), v: clamp(v) }
}
