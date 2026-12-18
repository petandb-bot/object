import { clamp } from '../analysis/features'
import { variation } from '../analysis/random'
import type { Region, RegionMap } from '../analysis/regions'

// Follow a stretch of the outline rather than scattering detail across every edge.
// The seed tilts the search toward one side; occlusion and relief still locate it.
export function boundaryFocus(
  map: RegionMap,
  region: Region,
  width: number,
  height: number,
  seed: number,
  complexity: number,
) {
  const angle = variation(seed, region.id, 517) * 2 * Math.PI
  const dx = Math.cos(angle),
    dy = Math.sin(angle)
  const xAt = (i: number) => (((i % map.width) + 0.5) / map.width - 0.5) * width
  const yAt = (i: number) => (0.5 - (Math.floor(i / map.width) + 0.5) / map.height) * height
  const span = Math.sqrt(region.area * width * height)
  let best = -Infinity,
    cell = region.cells[0]
  for (const i of region.boundary) {
    const side =
      (dx * (xAt(i) - (region.centroid[0] - 0.5) * width) +
        dy * (yAt(i) - (0.5 - region.centroid[1]) * height)) /
      (span + 0.2)
    const strength =
      side * 0.56 +
      map.edge[i] * 0.49 +
      map.texture[i] * 0.22 +
      (map.occlusion?.[i] ?? 0) * 0.88 +
      Math.abs(map.depth[i] - region.depth) * 0.62
    if (strength > best) {
      cell = i
      best = strength
    }
  }
  const x = xAt(cell),
    y = yAt(cell)
  const reach = 0.32 + span * (0.29 + complexity * 0.33)
  const falloff = 1 / (reach * reach)
  function at(px: number, py: number) {
    const t = clamp(1 - ((px - x) ** 2 + (py - y) ** 2) * falloff)
    return t * t * (3 - 2 * t)
  }
  return { x, y, cell, at }
}
