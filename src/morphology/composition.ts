import { clamp } from '../analysis/features'
import { mix, random } from '../analysis/random'
import { regionCell, type Region, type RegionLink, type RegionMap } from '../analysis/regions'
import type { Vec } from '../engines/types'
import { behavior } from './behavior'
import { solid } from './operators'
import { PartBuilder, type Paint } from './surface'
import type { Behavior, Body, Field, MorphSettings } from './types'

export function makeComposition(map: RegionMap, settings: MorphSettings, compact: boolean) {
  const rng = random(settings.seed)
  const width = 4.7 * Math.min(1, Math.max(0.48, map.aspect))
  const height = 4.7 * Math.min(1, Math.max(0.48, 1 / map.aspect))
  const point = (u: number, v: number, z: number): Vec => [(u - 0.5) * width, (0.5 - v) * height, z]
  function depthAt(x: number, y: number) {
    const u = clamp((x / width + 0.5) * map.width - 0.5, 0, map.width - 1)
    const v = clamp((0.5 - y / height) * map.height - 0.5, 0, map.height - 1)
    const x0 = Math.floor(u),
      y0 = Math.floor(v),
      x1 = Math.min(x0 + 1, map.width - 1),
      y1 = Math.min(y0 + 1, map.height - 1)
    return mix(
      mix(map.depth[y0 * map.width + x0], map.depth[y0 * map.width + x1], u - x0),
      mix(map.depth[y1 * map.width + x0], map.depth[y1 * map.width + x1], u - x0),
      v - y0,
    )
  }
  const ranked = map.regions
    .slice()
    .sort((a, b) => b.importance * (0.43 + 0.88 * b.depth) - a.importance * (0.43 + 0.88 * a.depth))
  const foreground = ranked.filter((r) => r.depth > 0.19 || r.role === 'Primary mass')
  const structural = foreground.length > 1 ? foreground : ranked
  const bias = (rng() - 0.5) * (0.45 + settings.complexity * 0.58)
  const worldDirection = (r: Region) =>
    Math.atan2(-Math.sin(r.direction) * height, Math.cos(r.direction) * width)

  function body(r: Region, role: Behavior, spread = 1, thickness = settings.mass): Body {
    const direction = worldDirection(r) + bias * (1 - settings.memory * 0.67)
    const cos = Math.cos(direction),
      sin = Math.sin(direction)
    let major = 0,
      minor = 0
    for (const cell of r.cells) {
      const x = (((cell % map.width) + 0.5) / map.width - r.centroid[0]) * width
      const y = (r.centroid[1] - (Math.floor(cell / map.width) + 0.5) / map.height) * height
      major = Math.max(major, Math.abs(x * cos + y * sin))
      minor = Math.max(minor, Math.abs(y * cos - x * sin))
    }
    const depthRange = r.depthRange[1] - r.depthRange[0]
    const rz = (0.23 + thickness * 0.71) * (1 + depthRange * 0.75 + Math.sqrt(r.area) * 0.3)
    return {
      center: point(r.centroid[0], r.centroid[1], (r.depth - 0.47) * (0.75 + settings.mass * 1.55)),
      radii: [clamp(major * spread + 0.16, 0.29, 2.34), clamp(minor * spread + 0.14, 0.27, 1.9), rz],
      direction,
      exponent: behavior[role].exponent,
    }
  }

  function paint(role: Behavior, regionIds: number[], exposure = 0.9): Paint {
    const ids = new Set(regionIds)
    const tint = behavior[role].tint
    return (x, y, z) => {
      const u = clamp(x / width + 0.5),
        v = clamp(0.5 - y / height)
      const i = regionCell(map, u, v),
        r = map.regions[map.labels[i]]
      const front = clamp((z + 0.46) * 0.85)
      const retained = ids.has(r.id)
      const pigment = (retained ? 0.42 : 0.12) * settings.memory
      const light = 0.79 + 0.2 * map.depth[i] + 0.12 * map.texture[i]
      const weight =
        exposure *
        settings.memory *
        front *
        (retained ? 0.53 + 0.47 * clamp(map.edge[i] * 2 + r.contrast * 3) : 0.025)
      return [
        mix(tint[0] * light, map.color[i * 3], pigment),
        mix(tint[1] * light, map.color[i * 3 + 1], pigment),
        mix(tint[2] * light, map.color[i * 3 + 2], pigment),
        u,
        1 - v,
        weight,
      ]
    }
  }

  function strongestLink(a: number, b?: number) {
    return map.links
      .filter((link) =>
        b === undefined
          ? link.a === a || link.b === a
          : (link.a === a && link.b === b) || (link.a === b && link.b === a),
      )
      .sort((a, b) => b.affinity - a.affinity)[0] as RegionLink | undefined
  }

  return {
    map,
    settings,
    rng,
    width,
    height,
    point,
    depthAt,
    ranked,
    structural,
    bias,
    body,
    paint,
    strongestLink,
    worldDirection,
    compact,
  }
}
export type Composition = ReturnType<typeof makeComposition>

export interface Pocket {
  center: Vec
  radii: Vec
  direction: number
  region: number
  score: number
}

export function pockets(c: Composition): Pocket[] {
  const { map, point, width, height } = c
  const labels = new Uint8Array(map.labels.length)
  const components: Pocket[] = []
  for (let start = 0; start < labels.length; start++) {
    if (labels[start] || map.voidness[start] < 0.23) continue
    const queue = [start]
    labels[start] = 1
    let sx = 0,
      sy = 0,
      sxx = 0,
      syy = 0,
      sxy = 0,
      sd = 0,
      weight = 0
    for (let at = 0; at < queue.length; at++) {
      const i = queue[at],
        x = i % map.width,
        y = Math.floor(i / map.width)
      const [u, v] = [(x + 0.5) / map.width, (y + 0.5) / map.height]
      const w = map.voidness[i]
      sx += u * w
      sy += v * w
      sxx += u * u * w
      syy += v * v * w
      sxy += u * v * w
      sd += map.depth[i] * w
      weight += w
      const add = (j: number) => {
        if (labels[j] || map.voidness[j] < 0.23) return
        labels[j] = 1
        queue.push(j)
      }
      if (x) add(i - 1)
      if (x + 1 < map.width) add(i + 1)
      if (y) add(i - map.width)
      if (y + 1 < map.height) add(i + map.width)
    }
    if (queue.length < Math.max(5, map.labels.length * 0.005)) continue
    const u = sx / weight,
      v = sy / weight
    const xx = (sxx / weight - u * u) * width ** 2,
      yy = (syy / weight - v * v) * height ** 2,
      xy = (u * v - sxy / weight) * width * height
    const delta = Math.hypot(xx - yy, 2 * xy)
    components.push({
      center: point(u, v, (sd / weight - 0.3) * 1.3),
      radii: [
        clamp(Math.sqrt(Math.max(0, (xx + yy + delta) / 2)) * 2.15, 0.29, 1.59),
        clamp(Math.sqrt(Math.max(0, (xx + yy - delta) / 2)) * 2.8, 0.2, 1.08),
        0.5,
      ],
      direction: 0.5 * Math.atan2(2 * xy, xx - yy),
      region: map.labels[regionCell(map, u, v)],
      score: weight / Math.sqrt(queue.length),
    })
  }
  if (components.length) return components.sort((a, b) => b.score - a.score).slice(0, 7)
  const gaps = map.links
    .filter((link) => link.shared > 0)
    .sort((a, b) => b.depthGap + b.boundary * 0.6 - (a.depthGap + a.boundary * 0.6))
  return gaps.slice(0, 3).map(({ a, b, depthGap, distance }) => {
    const near = map.regions[a],
      far = map.regions[b]
    const u = mix(near.centroid[0], far.centroid[0], 0.53)
    const v = mix(near.centroid[1], far.centroid[1], 0.53)
    return {
      center: point(u, v, Math.min(near.depth, far.depth) - 0.32),
      radii: [clamp(distance * 2.6 + 0.26, 0.34, 1.12), 0.28 + depthGap * 0.35, 0.46],
      direction:
        Math.atan2(
          (near.centroid[1] - far.centroid[1]) * height,
          (far.centroid[0] - near.centroid[0]) * width,
        ) +
        Math.PI / 2,
      region: map.labels[regionCell(map, u, v)],
      score: depthGap,
    }
  })
}

export function pocketCut(pocket: Pocket, radius: number, z: number, depth: number): Field {
  return solid({
    center: [pocket.center[0], pocket.center[1], z],
    radii: [pocket.radii[0] * radius, pocket.radii[1] * radius, depth],
    direction: pocket.direction,
    exponent: 2.3,
  })
}

export function delamination(from: Vec, to: Vec, fold: number, span: number, paint: Paint) {
  const part = new PartBuilder()
  const dx = to[0] - from[0],
    dy = to[1] - from[1]
  const length = Math.hypot(dx, dy) || 1
  const sx = -dy / length,
    sy = dx / length
  const steps = 28,
    columns = 8
  for (let i = 0; i <= steps; i++)
    for (let j = 0; j <= columns; j++) {
      const t = i / steps,
        s = j / columns - 0.5
      const edge = Math.sin(Math.PI * t) ** 0.6
      const x = mix(from[0], to[0], t) + sx * s * span * (0.15 + 0.85 * edge)
      const y = mix(from[1], to[1], t) + sy * s * span * (0.15 + 0.85 * edge)
      const z = mix(from[2], to[2], t) + (fold + s * Math.cos(t * Math.PI) * 0.55) * edge
      const index = part.point(x, y, z, paint(x, y, z))
      if (i && j && !(i > 12 && i < 16 && j === columns && Math.abs(fold) > 0.31))
        part.quad(index - columns - 2, index - columns - 1, index, index - 1)
    }
  return part.finish('skin')
}

export function growth(
  from: Vec,
  to: Vec,
  bend: number,
  thickness: number,
  branches: number,
  paint: Paint,
) {
  const part = new PartBuilder()
  const dimensions = 12,
    sections = 7
  for (let branch = 0; branch < branches; branch++) {
    const spread = (branch - (branches - 1) / 2) * 0.13
    const end: Vec = [to[0] + spread, to[1] - Math.abs(spread) * 0.55, to[2] + spread * bend]
    const direction = end.map((value, i) => value - from[i])
    const length = Math.hypot(...direction) || 1
    const horizontal = Math.hypot(direction[0], direction[1])
    const side =
      horizontal > 0.0001 ? [-direction[1] / horizontal, direction[0] / horizontal, 0] : [1, 0, 0]
    const across = [
      (direction[1] * side[2] - direction[2] * side[1]) / length,
      (direction[2] * side[0] - direction[0] * side[2]) / length,
      (direction[0] * side[1] - direction[1] * side[0]) / length,
    ]
    for (let i = 0; i <= dimensions; i++) {
      const t = i / dimensions
      const radius = thickness * (1 - 0.64 * t) * (1 - Math.abs(spread) * 0.8)
      const arc = Math.sin(t * Math.PI)
      const lateral = bend * 0.64 * arc + spread * t * t
      const center: Vec = [
        mix(from[0], end[0], t) + side[0] * lateral,
        mix(from[1], end[1], t) + side[1] * lateral,
        mix(from[2], end[2], t) + bend * arc,
      ]
      const begin: number[] = []
      for (let j = 0; j < sections; j++) {
        const angle = (j / sections) * Math.PI * 2
        const [x, y, z] = center.map(
          (value, k) => value + radius * (Math.cos(angle) * side[k] + Math.sin(angle) * across[k]),
        )
        begin.push(part.point(x, y, z, paint(x, y, z)))
      }
      if (i)
        for (let j = 0; j < sections; j++) {
          const a = begin[j],
            b = begin[(j + 1) % sections]
          part.quad(a, b, b - sections, a - sections)
        }
    }
  }
  return part.finish('fiber')
}
