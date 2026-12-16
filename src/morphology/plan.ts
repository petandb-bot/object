import type { Vec } from '../engines/types'
import { profiles } from './behavior'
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
  anchor?: Vec
}

export function buildForm(
  map: RegionMap,
  settings: MorphSettings,
  compact: boolean,
  plan: (c: Composition) => Plan,
): FormData {
  const started = performance.now()
  const context = makeComposition(map, settings, compact)
  const form = plan(context)
  const resolution = compact
    ? 35 + Math.round(settings.complexity * 7)
    : 47 + Math.round(settings.complexity * 12)
  const { part, volume, boundsRetries, interior, clearance } = surfaceNets(
    form.field,
    form.paint,
    resolution,
    form.behavior,
    form.half,
    form.anchor,
  )
  const shell = profiles[form.behavior].internal.shell
  if (shell) {
    const offset = Math.min(shell, clearance * 0.46)
    const inner = (x: number, y: number, z: number) =>
      Math.max(
        form.field(x, y, z) + offset,
        Math.abs(z - interior[2] + 0.18 * Math.sin((x - interior[0]) * 2)) -
          (0.16 + settings.mass * 0.19),
      )
    const inclusion = surfaceNets(
      inner,
      (x, y, z) => {
        // Carry pigment from the actual folded host into the opaque inclusion.
        const color = form.paint(x, y, z)
        color[5] = 0
        return color
      },
      compact ? 34 : 44,
      'wax',
      form.half,
    ).part
    if (inclusion.indices.length) form.parts.push({ ...inclusion, embedded: true })
  }
  if (!part.indices.length) throw new Error('The selected morphology has no visible surface.')
  return {
    parts: [
      part,
      ...form.parts.filter((part) =>
        part.kind === 'points' ? part.positions.length > 0 : part.indices.length > 0,
      ),
    ],
    fieldResolution: resolution,
    volume,
    boundsRetries,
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
