import type { Vec } from '../engines/types'
import { makeComposition, type Composition, type Pocket } from './composition'
import { surfaceNets, type Paint } from './surface'
import type { Behavior, Field, FormData, MorphSettings, PartData } from './types'
import type { RegionMap } from '../analysis/regions'

export interface Plan {
  field: Field
  behavior: Behavior
  paint: Paint
  parts: PartData[]
  half: Vec
}

export function buildForm(
  map: RegionMap,
  settings: MorphSettings,
  compact: boolean,
  plan: (c: Composition) => Plan,
): FormData {
  const started = performance.now()
  const form = plan(makeComposition(map, settings, compact))
  const resolution = compact
    ? 35 + Math.round(settings.complexity * 7)
    : 47 + Math.round(settings.complexity * 12)
  const { part, volume } = surfaceNets(form.field, form.paint, resolution, form.behavior, form.half)
  if (!part.indices.length) throw new Error('The selected morphology has no visible surface.')
  return {
    parts: [part, ...form.parts.filter((part) => part.positions.length > 0)],
    fieldResolution: resolution,
    volume,
    generationMs: performance.now() - started,
  }
}

export function fallbackPocket(c: Composition): Pocket {
  const region = c.ranked[0]
  return {
    center: c.point(region.centroid[0], region.centroid[1], 0),
    radii: [0.74, 0.48, 0.58],
    direction: c.worldDirection(region),
    region: region.id,
    score: 0,
  }
}
