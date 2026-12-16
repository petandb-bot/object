import { depthSampler } from '../analysis/depth'
import { clamp } from '../analysis/features'
import { variation } from '../analysis/random'
import type { Region, RegionLink, RegionMap } from '../analysis/regions'
import type { Vec } from '../engines/types'
import type { Behavior } from '../morphology/types'

interface RegionWeight {
  weight: number
  emphasis: number
  slope: [number, number]
}

interface Relation {
  edge: RegionLink
  cohesion: number
  interval: number
}

const surveys = new WeakMap<RegionMap, ReturnType<typeof survey>>()
const pairKey = (a: number, b: number, count: number) => Math.min(a, b) * count + Math.max(a, b)

function survey(map: RegionMap) {
  const photo = map.photo
  const horizontal = photo && depthSampler(photo.width, photo.height, photo.slopeX)
  const vertical = photo && depthSampler(photo.width, photo.height, photo.slopeY)
  const nodes: RegionWeight[] = map.regions.map((region) => {
    let gx = 0,
      gy = 0,
      sum = 0
    for (const i of region.boundary) {
      const x = i % map.width
      const y = Math.floor(i / map.width)
      const west = x ? i - 1 : i
      const east = x + 1 < map.width ? i + 1 : i
      const north = y ? i - map.width : i
      const south = y + 1 < map.height ? i + map.width : i
      const importance = 0.3 + map.edge[i] + map.voidness[i] * 0.36
      const u = (x + 0.5) / map.width,
        v = (y + 0.5) / map.height
      gx += (horizontal ? horizontal(u, v) * 1.9 : map.depth[east] - map.depth[west]) * importance
      gy += (vertical ? -vertical(u, v) * 1.9 : map.depth[north] - map.depth[south]) * importance
      sum += importance
    }
    return {
      weight: Math.sqrt(region.area) * (0.55 + 0.45 * region.depth) + region.importance * 0.16,
      emphasis: clamp(region.edge * 0.5 + region.contrast * 0.4 + region.texture * 0.24),
      slope: [gx / Math.max(1, sum), gy / Math.max(1, sum)],
    }
  })
  const links = new Map<number, Relation>()
  for (const edge of map.links) {
    const occlusion = edge.occlusion?.confidence ?? 0
    const interval = clamp(
      occlusion * 0.22 +
        edge.depthGap * 0.64 +
        edge.boundary * 0.18 +
        edge.colorGap * 0.13 +
        Math.min(1, edge.distance * 3) * 0.18,
    )
    const cohesion = clamp(
      edge.affinity * 0.75 +
        Math.min(0.22, edge.shared * 0.011) +
        edge.alignment * 0.12 -
        interval * 0.12 -
        occlusion * 0.25,
    )
    links.set(pairKey(edge.a, edge.b, nodes.length), { edge, cohesion, interval })
  }
  return { nodes, between: (a: number, b: number) => links.get(pairKey(a, b, nodes.length)) }
}

export function spatialSurvey(map: RegionMap) {
  let data = surveys.get(map)
  if (!data) {
    data = survey(map)
    surveys.set(map, data)
  }
  return data
}

// The span and pressure of a join reflect the material that bears it.
export const spatialMatter = {
  chalk: { spread: 1.1, join: 0.78, opening: 1.09, bend: 0.38 },
  wax: { spread: 0.6, join: 1.26, opening: 0.8, bend: 0.61 },
  skin: { spread: 1.13, join: 0.63, opening: 1.13, bend: 0.85 },
  alloy: { spread: 0.84, join: 1.2, opening: 0.91, bend: 0.19 },
  fiber: { spread: 1.25, join: 0.54, opening: 1.13, bend: 0.71 },
  inclusion: { spread: 0.83, join: 1.04, opening: 0.88, bend: 0.44 },
} satisfies Record<Behavior, { spread: number; join: number; opening: number; bend: number }>

interface Conditions {
  seed: number
  memory: number
  cohesion: number
  complexity: number
}

export function intervalOffset(
  map: RegionMap,
  origin: Region,
  region: Region,
  size: [number, number],
  material: Behavior,
  settings: Conditions,
  spread: number,
): Vec {
  if (origin === region) return [0, 0, 0]
  const graph = spatialSurvey(map)
  const contact = graph.between(origin.id, region.id)
  const cue = variation(settings.seed, origin.id, region.id)
  const dx = (region.centroid[0] - origin.centroid[0]) * size[0]
  const dy = (origin.centroid[1] - region.centroid[1]) * size[1]
  const length = Math.hypot(dx, dy) || 1
  const room = (contact?.interval ?? 0.44) + (1 - settings.cohesion) * 0.48
  const ratio = clamp(graph.nodes[region.id].weight / Math.max(0.01, graph.nodes[origin.id].weight))
  const force = spread * spatialMatter[material].spread * room * (0.58 + 0.38 * (1 - ratio))
  const shear = (cue - 0.5) * spread * (0.32 + 0.28 * settings.complexity)
  const hidden = contact?.edge.occlusion
  const setback = hidden ? (hidden.near === region.id ? 1 : -1) * hidden.confidence * 0.27 : 0
  return [
    (dx * force - dy * shear) / length,
    (dy * force + dx * shear) / length,
    spread *
      ((region.depth - origin.depth) * (0.57 + settings.memory * 0.39) + (cue - 0.5) * 0.38 + setback),
  ]
}
