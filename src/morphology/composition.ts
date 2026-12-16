import { depthSampler } from '../analysis/depth'
import { clamp } from '../analysis/features'
import { sourceProjection, sourceSample } from '../analysis/provenance'
import { mix, random } from '../analysis/random'
import { regionCell, type Region, type RegionMap } from '../analysis/regions'
import type { Vec } from '../engines/types'
import { boundaryFocus } from '../spatial/focus'
import { intervalOffset, spatialSurvey } from '../spatial/layout'
import { profiles } from './behavior'
import { extrudeMask, maskDistance } from './masks'
import { accretion, carving, fusion, solid } from './operators'
import { PartBuilder, type Paint } from './surface'
import type { Behavior, Body, Field, MorphSettings } from './types'

export function makeComposition(map: RegionMap, settings: MorphSettings, compact: boolean) {
  const rng = random(settings.seed)
  const spatial = spatialSurvey(map)
  const materialRandom = random(settings.materialSeed ?? settings.seed ^ 0x536425)
  const materialPhase = materialRandom() * Math.PI * 2
  const matter = (automatic: Behavior) => settings.matter ?? automatic
  const width = 4.7 * Math.min(1, Math.max(0.48, map.aspect))
  const height = 4.7 * Math.min(1, Math.max(0.48, 1 / map.aspect))
  const point = (u: number, v: number, z: number): Vec => [(u - 0.5) * width, (0.5 - v) * height, z]
  const { photo } = map
  const fineDepth = photo
    ? depthSampler(photo.width, photo.height, photo.depth)
    : depthSampler(map.width, map.height, map.depth)
  const broad = photo && depthSampler(photo.width, photo.height, photo.global)
  const curvature = photo && depthSampler(photo.width, photo.height, photo.curvature)
  const depthAt = (x: number, y: number) => fineDepth(x / width + 0.5, 0.5 - y / height)
  const preserve = {
    cast: 1,
    reverse: 0.93,
    aggregate: 0.61,
    negative: 0.7,
    remains: 0.49,
    effigy: 0.66,
  }[settings.engine]
  const patches = new Map<Field, { region: Region; project: ReturnType<typeof sourceProjection> }>()

  function register(
    field: Field,
    region: Region,
    origin: Vec,
    center: Vec,
    scale: number,
    angle = 0,
  ) {
    patches.set(field, {
      region,
      project: sourceProjection(origin, center, scale, width, height, angle),
    })
    return field
  }

  function join(fields: Field[], seam: number) {
    const regions = fields.map((field) => patches.get(field)?.region)
    const seams = regions.map((left) =>
      regions.map((right) => {
        const edge = left && right ? spatial.between(left.id, right.id)?.edge.occlusion : undefined
        return seam * (1 - (edge?.confidence ?? 0) * 0.84)
      }),
    )
    if (seams.every((row) => row.every((radius) => radius === seam))) return accretion(fields, seam)
    return (x: number, y: number, z: number) => {
      let value = fields[0](x, y, z),
        closest = value,
        owner = 0
      for (let i = 1; i < fields.length; i++) {
        const next = fields[i](x, y, z)
        value = fusion(value, next, seams[owner][i])
        if (next < closest) {
          closest = next
          owner = i
        }
      }
      return value
    }
  }
  const ranked = map.regions.slice().sort((a, b) => priority(b) - priority(a))
  function priority(region: Region) {
    return (
      region.importance * (0.43 + 0.88 * region.depth + (region.prominence ?? 0) * preserve * 0.63)
    )
  }
  const foreground = ranked.filter((r) => {
    if (r.depth > 0.19 || r.role === 'Primary mass') return true
    if (!photo || r.depth < 0.08 || r.area < 0.034 || r.area > 0.19) return false
    const [left, top, right, bottom] = r.bounds
    const borders =
      Number(left < 1 / map.width) +
      Number(right > 1 - 1 / map.width) +
      Number(top < 1 / map.height) +
      Number(bottom > 1 - 1 / map.height)
    return (
      borders < 2 &&
      map.links.some(
        (link) =>
          link.occlusion &&
          link.occlusion.confidence > 0.2 &&
          (link.a === r.id || link.b === r.id) &&
          link.occlusion.near !== r.id,
      )
    )
  })
  const structural = foreground.length > 1 ? foreground : ranked
  const bias = (rng() - 0.5) * (0.45 + settings.complexity * 0.58)
  const worldDirection = (r: Region) =>
    Math.atan2(-Math.sin(r.direction) * height, Math.cos(r.direction) * width)

  function body(r: Region, role: Behavior, spread = 1, thickness = settings.mass): Body {
    const base = worldDirection(r)
    const [riseX, riseY] = spatial.nodes[r.id].slope
    const turn = clamp((riseY * Math.cos(base) - riseX * Math.sin(base)) * 3.1, -0.24, 0.24)
    const direction =
      base + bias * (1 - settings.memory * 0.67) + turn * (0.28 + settings.memory * 0.54)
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
    const perspective = broad ? (broad(...r.centroid) - 0.5) * preserve * 0.42 : 0
    const rz = (0.23 + thickness * 0.71) * (1 + depthRange * 0.75 + Math.sqrt(r.area) * 0.3)
    return {
      center: point(
        r.centroid[0],
        r.centroid[1],
        (r.depth - 0.47) * (0.75 + settings.mass * 1.55) + perspective,
      ),
      radii: [
        clamp(major * spread + 0.16, 0.29, 2.34),
        clamp(minor * spread + 0.14, 0.27, 1.9),
        rz,
      ],
      direction,
      exponent: profiles[role].morphology.exponent,
    }
  }

  const foci = new Map<number, ReturnType<typeof boundaryFocus>>()
  function focus(region: Region) {
    let zone = foci.get(region.id)
    if (!zone) {
      zone = boundaryFocus(map, region, width, height, settings.seed, settings.complexity)
      foci.set(region.id, zone)
    }
    return zone
  }

  function regionMask(region: Region) {
    return maskDistance(map, `region:${region.id}`, region.cells, width, height)
  }

  function anchor(region: Region, target: Body, scale = 1): Vec {
    const [x, y] = regionMask(region).anchor
    const origin = point(...region.centroid, 0)
    return [
      target.center[0] + (x - origin[0]) * scale,
      target.center[1] + (y - origin[1]) * scale,
      target.center[2],
    ]
  }

  function contour(region: Region, target: Body, role: Behavior, scale = 1, offset = 0): Field {
    const mask = regionMask(region)
    const profile = profiles[role].morphology
    const origin = point(...region.centroid, 0)
    const cos = Math.cos(target.direction),
      sin = Math.sin(target.direction)
    const memory = photo ? preserve * (0.32 + settings.memory * 0.68) : 0
    const depthStrength = 0.23 + settings.memory * 0.47 + memory * 0.74
    const taperSign = Math.sign(spatial.nodes[region.id].slope[0] || 1)
    const depthRange = region.depthRange[1] - region.depthRange[0]
    const collar = 0.11 + Math.min(0.22, depthRange * 0.62)
    const thickness = target.radii[2] * profile.thickness
    const {
      slope: [riseX, riseY],
      emphasis,
    } = spatial.nodes[region.id]
    const zone = focus(region)
    const accumulation = {
      cast: 0.53,
      reverse: 0.18,
      aggregate: 0.28,
      effigy: 0.37,
      remains: -0.32,
      negative: 0,
    }[settings.engine]
    const phase = materialPhase + region.id * 0.71
    const base = extrudeMask(mask, {
      center: target.center,
      origin,
      scale,
      offset: offset + 0.067,
      bevel: Math.min(profile.bevel, thickness * 0.45),
      section(x, y, d) {
        const relief = depthAt(x, y) - region.depth
        const localDepth = photo ? clamp(relief, -collar - 0.09, collar + 0.09) : relief
        const detail =
          curvature && d < 0.06 ? curvature(x / width + 0.5, 0.5 - y / height) * memory : 0
        const axis = (x - origin[0]) * cos + (y - origin[1]) * sin
        const cross = (y - origin[1]) * cos - (x - origin[0]) * sin
        const activity = zone.at(x, y)
        const ripples = Math.sin(axis * 3.7 + phase) * (0.18 + 0.82 * activity)
        const crease = (Math.abs(cross + 0.28 * ripples) - 0.23) * profile.fold * 0.42
        const sag =
          profile.sag *
          (0.58 + 0.42 * activity) *
          Math.sin(axis * 1.75 + phase) *
          (1 + Math.abs(cross) * 0.3)
        const edgeFlow = clamp(-d / (0.32 + profile.bevel)) * profile.bevel * 0.47
        // Hard regions keep a crease. Softer profiles redistribute thickness towards their interior.
        const taper = clamp(axis * (0.11 + emphasis * 0.13) * taperSign, -0.26, 0.26)
        const lean = (riseX * (x - origin[0]) + riseY * (y - origin[1])) * 0.68
        // Build out the reverse side of the cast while keeping its photographic face.
        const deposit = thickness * accumulation * (0.46 + settings.complexity) * (activity - 0.23)
        const half =
          thickness * (1 + 0.44 * localDepth + taper) +
          edgeFlow +
          0.13 * profile.fold * ripples +
          deposit
        const trim =
          photo && Math.abs(d) < 0.17
            ? clamp((Math.abs(relief) - collar) * memory * 0.31, 0, 0.09) * (1 - Math.abs(d) / 0.17)
            : 0
        return [
          localDepth * depthStrength +
            crease +
            sag +
            lean -
            detail * 0.46 -
            deposit * (settings.engine === 'cast' ? 0.91 : 0.45),
          half,
          trim,
        ]
      },
    })
    const internal = profiles[role].internal
    if (!internal.pores || settings.complexity < 0.19 || region.boundary.length < 6)
      return register(base, region, origin, target.center, scale)
    const boundary = region.boundary.filter((i) => {
      const x = (((i % map.width) + 0.5) / map.width - 0.5) * width
      const y = (0.5 - (Math.floor(i / map.width) + 0.5) / map.height) * height
      return zone.at(x, y) > 0.24
    })
    const cuts: Field[] = []
    const count = Math.min(
      internal.pores,
      1 + Math.floor(settings.complexity * 4),
      Math.ceil(boundary.length / 5),
    )
    for (let n = 0; n < count; n++) {
      const i = n === 0 ? zone.cell : boundary[Math.floor(materialRandom() * boundary.length)]
      const source = point(
        ((i % map.width) + 0.5) / map.width,
        (Math.floor(i / map.width) + 0.5) / map.height,
        0,
      )
      const x = target.center[0] + (source[0] - origin[0]) * scale
      const y = target.center[1] + (source[1] - origin[1]) * scale
      const z = target.center[2] + thickness * (0.31 + materialRandom() * 0.58)
      const radius = profile.erosion * (1.05 + settings.complexity) * (1 + map.edge[i] * 0.5)
      cuts.push(
        solid({
          center: [x, y, z],
          radii: [radius, radius * (0.7 + materialRandom() * 0.64), radius * 1.5],
          direction: target.direction,
          exponent: profile.exponent,
        }),
      )
    }
    return register(carving(base, cuts), region, origin, target.center, scale)
  }

  function paint(
    role: Behavior,
    regionIds: number[],
    exposure = 0.9,
    layer?: Field,
    embedded = false,
    supporting: Field[] = [],
  ): Paint {
    const sourcePatches = supporting.flatMap((field) => {
      const patch = patches.get(field)
      return patch ? [{ field, ...patch }] : []
    })
    const ids = new Set(regionIds)
    const target = regionIds.length ? map.regions[regionIds[0]] : undefined
    const profile = profiles[role]
    const tint = profile.optical.tint
    const memory = profile.memory
    return (x, y, z) => {
      let owner: (typeof sourcePatches)[number] | undefined
      let nearest = Infinity
      for (const patch of sourcePatches) {
        const distance = patch.field(x, y, z)
        if (distance < nearest) {
          nearest = distance
          owner = patch
        }
      }
      // Synthetic ribs and backing outside the support carry pigment without projecting the photo.
      const supported = owner && nearest < 0.23
      const wear = layer ? clamp(1 - Math.abs(layer(x, y, z)) / 0.18) : 0
      const [u, v] = owner?.project(x, y) ?? [
        x / width + 0.5 + z * 0.035 * wear,
        0.5 - y / height + Math.sin(x * 3 + materialPhase) * 0.02 * wear,
      ]
      const cell = regionCell(map, u, v)
      const region = owner?.region ?? map.regions[map.labels[cell]]
      const sample = sourceSample(map, region.id, u, v)
      const index = sample.cell
      const depth = sample.retained ? fineDepth(sample.u, sample.v) : region.depth
      const local = focus(region).at((u - 0.5) * width, (0.5 - v) * height)
      const boundary = clamp(map.edge[index] * 0.72 + (map.occlusion?.[index] ?? 0) * 0.8)
      const core = clamp(-nearest * 2.8) * wear
      const rough = clamp(0.12 + local * (0.42 + 0.29 * boundary) + wear * 0.31 - core * 0.18)
      const front = clamp((z + 0.36) * 0.95)
      const retained = owner ? supported && sample.retained : ids.has(region.id) && sample.retained
      const pigment = clamp(
        (retained ? 0.8 : 0.26) *
          settings.memory *
          memory.pigment *
          (embedded ? 1.6 : 0.73 + wear * 0.57 + core * 0.72),
      )
      const light =
        0.81 +
        0.18 * map.depth[index] +
        0.12 * map.texture[index] * (0.34 + local) -
        core * profile.internal.strata * 0.29
      const edge = clamp(map.edge[index] * 1.8 + region.contrast * 2.4)
      const trace =
        exposure * settings.memory * memory.trace * front * (retained ? 0.44 + 0.56 * edge : 0.015)
      const revealed =
        wear * memory.exposure * settings.memory * (0.41 + 0.52 * edge) * (0.44 + 0.56 * rough)
      const tone = owner?.region.color ?? target?.color ?? region.color
      const channel = (k: number) =>
        mix(
          tint[k] * light,
          mix(retained ? map.color[index * 3 + k] : tone[k], tone[k], embedded ? 0.21 : 0.45),
          pigment,
        )
      return [
        channel(0),
        channel(1),
        channel(2),
        sample.u,
        1 - sample.v,
        embedded || (owner && !retained) ? 0 : clamp(trace + revealed),
        wear,
        rough,
        clamp(0.24 + memory.depth * 0.34 + depth * 0.23 + Math.abs(z) * 0.09),
      ]
    }
  }

  function linkBetween(a: number, b: number) {
    return spatial.between(a, b)?.edge
  }

  function interval(origin: Region, region: Region, role: Behavior, spread: number) {
    return intervalOffset(map, origin, region, [width, height], role, settings, spread)
  }

  function branching(region: Region, from: Vec, to: Vec, relief = 0.17) {
    const paintRibs = paint('fiber', [region.id], 0.05, undefined, true)
    const direction = worldDirection(region)
    const [majorX, majorY] = [Math.cos(direction), Math.sin(direction)]
    const halfway: Vec = [
      mix(from[0], to[0], 0.52) + majorX * 0.09,
      mix(from[1], to[1], 0.52) + majorY * 0.09,
      mix(from[2], to[2], 0.49) - relief,
    ]
    const fork: Vec = [
      to[0] - majorY * (0.2 + settings.complexity * 0.32),
      to[1] + majorX * (0.2 + settings.complexity * 0.32),
      to[2] - 0.18,
    ]
    const count = profiles.fiber.internal.branches
    return [
      growth(from, halfway, -0.12, 0.075, 3, paintRibs),
      growth(halfway, to, -0.18, 0.049, Math.floor(count * 0.55), paintRibs),
      growth(halfway, fork, 0.17, 0.041, settings.complexity > 0.48 ? 2 : 1, paintRibs),
    ]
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
    contour,
    anchor,
    branching,
    matter,
    materialPhase,
    paint,
    linkBetween,
    register,
    join,
    spatial,
    interval,
    worldDirection,
    focus,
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
  occlusion?: number
  cells?: number[]
}

const pocketCache = new WeakMap<RegionMap, Pocket[]>()

export function pockets(c: Composition): Pocket[] {
  const cached = pocketCache.get(c.map)
  if (cached) return cached
  const result = findPockets(c)
  pocketCache.set(c.map, result)
  return result
}

function findPockets(c: Composition): Pocket[] {
  const { map, point, width, height } = c
  const labels = new Uint8Array(map.labels.length)
  const components: Pocket[] = []
  for (let start = 0; start < labels.length; start++) {
    if (labels[start] || map.voidness[start] < 0.23) continue
    const queue = [start]
    labels[start] = 1
    let occlusion = 0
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
      occlusion += (map.occlusion?.[i] ?? 0) * w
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
      score: (weight / Math.sqrt(queue.length)) * (1 + (occlusion / weight) * 2.4),
      occlusion: occlusion / weight,
      cells: queue,
    })
  }
  if (components.length) return components.sort((a, b) => b.score - a.score).slice(0, 7)
  const gaps = map.links
    .filter((link) => link.shared > 0)
    .sort(
      (a, b) =>
        b.depthGap +
        b.boundary * 0.6 +
        (b.occlusion?.confidence ?? 0) -
        (a.depthGap + a.boundary * 0.6 + (a.occlusion?.confidence ?? 0)),
    )
  return gaps.slice(0, 3).map(({ a, b, depthGap, distance, occlusion }) => {
    const nearId = occlusion?.near ?? (map.regions[a].depth > map.regions[b].depth ? a : b)
    const near = map.regions[nearId],
      far = map.regions[nearId === a ? b : a]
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
      score: depthGap + (occlusion?.confidence ?? 0),
      occlusion: occlusion?.confidence,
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

export function delamination(
  from: Vec,
  to: Vec,
  fold: number,
  span: number,
  paint: Paint,
  tension = 0.48,
) {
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
      const strain = (1 - tension) * Math.min(length, 3) * 0.095
      const wrinkles = Math.sin(t * Math.PI * 9 + s * 7) * (0.027 + strain) * Math.abs(s) * edge
      const z =
        mix(from[2], to[2], t) +
        (fold + s * Math.cos(t * Math.PI) * 0.55 - strain) * edge +
        wrinkles
      const index = part.point(x, y, z, paint(x, y, z))
      const torn =
        i > 7 && i < 24 && j > columns - 2 && Math.sin(i * 0.71 + fold) > 0.52 + tension * 0.27
      if (i && j && !torn) part.quad(index - columns - 2, index - columns - 1, index, index - 1)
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
