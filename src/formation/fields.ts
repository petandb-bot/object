import { depthSampler } from '../analysis/depth'
import { clamp } from '../analysis/features'
import { random } from '../analysis/random'
import { regionCell, type RegionMap } from '../analysis/regions'
import type { Vec } from '../engines/types'
import { boundaryFocus } from '../spatial/focus'
import { intervalOffset, spatialMatter, spatialSurvey } from '../spatial/layout'
import { maskDistance } from '../morphology/masks'
import type { Behavior } from '../morphology/types'
import type { FormationSeed, FormationSettings } from './types'

export const maxIterations = 24
export const minimumSupport = 0.027

const materials = {
  chalk: { length: 1, width: 1, thickness: 0.88, speed: 0.58, resistance: 0.31, packing: 0.66 },
  wax: { length: 0.99, width: 1.22, thickness: 1.22, speed: 0.92, resistance: 0.49, packing: 0.87 },
  skin: { length: 1.1, width: 1.08, thickness: 0.44, speed: 0.71, resistance: 0.29, packing: 0.63 },
  alloy: {
    length: 1.18,
    width: 0.87,
    thickness: 0.84,
    speed: 0.56,
    resistance: 0.81,
    packing: 0.94,
  },
  fiber: {
    length: 1.29,
    width: 0.6,
    thickness: 0.63,
    speed: 0.69,
    resistance: 0.68,
    packing: 0.72,
  },
  inclusion: {
    length: 0.97,
    width: 1.12,
    thickness: 1.14,
    speed: 0.81,
    resistance: 0.56,
    packing: 0.79,
  },
} satisfies Record<
  Behavior,
  {
    length: number
    width: number
    thickness: number
    speed: number
    resistance: number
    packing: number
  }
>

export function sourceSize(map: RegionMap): [number, number] {
  return [4.5 * clamp(map.aspect, 0.54, 1), 4.5 * clamp(1 / map.aspect, 0.54, 1)]
}

export function seedsFrom(map: RegionMap, settings: FormationSettings): FormationSeed[] {
  const [width, height] = sourceSize(map)
  const rng = random(settings.seed)
  const ranks = map.regions
    .map((region) => ({
      region,
      strength:
        region.importance * (0.53 + region.depth * 0.82 + (region.prominence ?? 0) * 0.41) +
        region.edge * 0.16 +
        rng() * 0.09,
    }))
    .sort((a, b) => b.strength - a.strength)
  const secondary = ranks.filter(
    ({ region, strength }) => region.area > 0.055 && strength > 0.35,
  ).length
  const count = Math.min(
    7,
    2 + Math.floor(settings.complexity * 4.1 + rng() * 1.3) + Number(secondary >= 3),
  )
  return ranks.slice(0, count).map(({ region }, i) => {
    const mask = maskDistance(map, `formation:${region.id}`, region.cells, width, height)
    const cell = region.boundary.reduce(
      (best, next) =>
        map.edge[next] + map.voidness[next] * 0.4 > map.edge[best] + map.voidness[best] * 0.4
          ? next
          : best,
      region.cells[0],
    )
    const edgeX = (((cell % map.width) + 0.5) / map.width - 0.5) * width
    const edgeY = (0.5 - (Math.floor(cell / map.width) + 0.5) / map.height) * height
    const drift = 0.07 + rng() * 0.18
    const nearX = mask.anchor[0] * (1 - drift) + edgeX * drift
    const nearY = mask.anchor[1] * (1 - drift) + edgeY * drift
    const cellAt = regionCell(map, nearX / width + 0.5, 0.5 - nearY / height)
    const [x, y] = map.labels[cellAt] === region.id ? [nearX, nearY] : mask.anchor
    const u = clamp(x / width + 0.5),
      v = clamp(0.5 - y / height)
    const point: Vec = [x, y, (region.depth - 0.47) * (1.18 + settings.mass * 0.8) - i * 0.055]
    const angle =
      Math.atan2(-Math.sin(region.direction) * height, Math.cos(region.direction) * width) +
      (rng() - 0.5) * (0.43 - settings.memory * 0.19)
    const spread = Math.sqrt(region.area)
    const elongation = Math.min(1, (region.elongation - 1) / 4)
    return {
      point,
      uv: [u, v],
      region: region.id,
      axis: [Math.cos(angle), Math.sin(angle)],
      size: [
        0.51 + spread * (1.19 + elongation * 0.87) + settings.mass * 0.26,
        0.32 + spread * (0.93 - elongation * 0.24) + settings.mass * 0.18,
        0.29 + settings.mass * 0.43 + (region.depthRange[1] - region.depthRange[0]) * 0.34,
      ],
      polarity: rng() < 0.5 ? -1 : 1,
      vitality: 0.52 + region.depth * 0.24 + region.edge * 0.27 + rng() * 0.21,
      resistance: 0.26 + region.compactness * 0.35 + region.depth * 0.22,
      memory: 0.42 + region.contrast * 0.39 + region.importance * 0.18,
    }
  })
}

export function makeFields(map: RegionMap, settings: FormationSettings, compact: boolean) {
  const [width, height] = sourceSize(map)
  const origins = seedsFrom(map, settings)
  const depthField = map.photo
  const localDepth =
    depthField && depthSampler(depthField.width, depthField.height, depthField.depth)
  const globalDepth =
    depthField && depthSampler(depthField.width, depthField.height, depthField.global)
  const discontinuity =
    depthField && depthSampler(depthField.width, depthField.height, depthField.boundary)
  const photo = spatialSurvey(map)
  const matter: Behavior =
    settings.matter ??
    (
      {
        accretion: 'chalk',
        excavation: 'chalk',
        negotiation: 'fiber',
        differentiation: 'inclusion',
      } as const
    )[settings.engine]
  const material = materials[matter]
  const initial = map.regions[origins[0].region]
  const opening = spatialMatter[matter].opening
  const spread =
    settings.engine === 'negotiation' ? 1.13 : settings.engine === 'excavation' ? 0.32 : 0.76
  const seeds = origins.map((seed, i): FormationSeed => {
    const region = map.regions[seed.region]
    const [a, b, c] = intervalOffset(
      map,
      initial,
      region,
      [width, height],
      matter,
      settings,
      spread,
    )
    const node = photo.nodes[seed.region]
    const weight = clamp(node.weight / photo.nodes[initial.id].weight)
    const angle = Math.atan2(seed.axis[1], seed.axis[0])
    const recession = globalDepth ? (globalDepth(...seed.uv) - 0.5) * 0.22 : 0
    const change = clamp(
      (node.slope[1] * seed.axis[0] - node.slope[0] * seed.axis[1]) * 2.4,
      -0.24,
      0.24,
    )
    return {
      ...seed,
      point: [
        clamp(seed.point[0] + a, -width / 2 - 0.32, width / 2 + 0.32),
        clamp(seed.point[1] + b, -height / 2 - 0.32, height / 2 + 0.32),
        clamp(seed.point[2] + c + recession, -1.25, 1.25),
      ],
      axis: [Math.cos(angle + change), Math.sin(angle + change)],
      size: [
        seed.size[0] * (i ? 0.92 + 0.09 * weight : 1.1),
        seed.size[1] * (i ? 0.78 + 0.19 * weight : 1.04),
        seed.size[2] * (i ? 0.71 + 0.21 * weight : 1.12),
      ],
    }
  })
  const strongestGap = seeds
    .slice(1)
    .map((seed) => ({ seed, link: photo.between(initial.id, seed.region) }))
    .filter(({ link }) => link)
    .sort((a, b) => (b.link?.interval ?? 0) - (a.link?.interval ?? 0))[0]
  const opposing = strongestGap?.seed
  const [mainX, mainY, mainZ] = seeds[0].point
  const gapX = opposing ? (mainX + opposing.point[0]) * 0.5 : mainX
  const gapY = opposing ? (mainY + opposing.point[1]) * 0.5 : mainY
  const gapZ = opposing ? (mainZ + opposing.point[2]) * 0.5 : mainZ
  const [axisX, axisY] = seeds[0].axis
  const laneStrength =
    (strongestGap?.link?.interval ?? 0) *
    opening *
    (settings.engine === 'negotiation' ? 1.13 : 0.47)
  const links = seeds.map((from) =>
    seeds.map((to) => photo.between(from.region, to.region)?.cohesion ?? 0),
  )
  const step = compact ? 0.186 : 0.149
  const half: Vec = [width * 0.5 + 0.86, height * 0.5 + 0.86, 1.96]
  const [nx, ny, nz] = half.map((size) => Math.ceil(size / step) * 2 + 1)
  const layer = nx * ny
  const size = layer * nz
  const center: Vec = [(nx - 1) * 0.5, (ny - 1) * 0.5, (nz - 1) * 0.5]
  const point = (i: number): Vec => [
    ((i % nx) - center[0]) * step,
    ((Math.floor(i / nx) % ny) - center[1]) * step,
    (Math.floor(i / layer) - center[2]) * step,
  ]
  const address = (x: number, y: number, z: number) => {
    const a = Math.round(x / step + center[0])
    const b = Math.round(y / step + center[1])
    const c = Math.round(z / step + center[2])
    return a + b * nx + c * layer
  }
  const surface = new Uint16Array(layer)
  const barrier = new Float32Array(layer)
  const attraction = new Float32Array(layer)
  const lanes = new Float32Array(layer)
  const relief = new Float32Array(layer)
  const columnDepth = new Float32Array(layer)
  const stepEdge = new Float32Array(layer)
  for (let i = 0; i < layer; i++) {
    const [x, y] = point(i)
    const u = x / width + 0.5,
      v = 0.5 - y / height
    const j = regionCell(map, u, v)
    columnDepth[i] = localDepth ? localDepth(u, v) : map.depth[j]
    stepEdge[i] = discontinuity?.(u, v) ?? 0
    surface[i] = j
    const r = map.regions[map.labels[j]]
    barrier[i] = clamp(map.edge[j] * 0.49 + map.voidness[j] * 0.78 + stepEdge[i] * 0.39)
    attraction[i] = clamp(r.importance * 0.4 + map.depth[j] * 0.43 + map.texture[j] * 0.16)
    const along = (x - gapX) * axisX + (y - gapY) * axisY
    const across = (y - gapY) * axisX - (x - gapX) * axisY
    lanes[i] =
      clamp(1 - Math.abs(along + across * 0.24) / 0.58) *
      clamp(1 - Math.abs(across) / 1.24) *
      laneStrength
    relief[i] = (columnDepth[i] - initial.depth) * 0.54
  }
  const domains = seeds.map(() => new Float32Array(size))
  const preferred = new Uint8Array(size)
  const release = new Uint8Array(size)
  const footprints = seeds.map((seed) => {
    const region = map.regions[seed.region]
    const mask = maskDistance(map, `formation:${region.id}`, region.cells, width, height)
    return Float32Array.from({ length: layer }, (_, i) => {
      const [x, y] = point(i)
      return clamp(-mask.sample(x, y) * 0.36, -0.19, 0.15)
    })
  })
  // No seed can occupy a site below the best admissible support.
  // Keep the original linear order for deterministic growth and erosion.
  const sites: number[] = []
  const erosion = new Float32Array(size)
  const primary = seeds[0]
  const envelope =
    settings.engine === 'negotiation' ? 1.12 : settings.engine === 'excavation' ? 1.18 : 1.06
  const deposit = settings.engine === 'accretion'
  const compete = settings.engine === 'negotiation'
  const shell = settings.engine === 'differentiation'
  const regional = seeds.map((seed, n) => {
    const focus = boundaryFocus(
      map,
      map.regions[seed.region],
      width,
      height,
      settings.formationSeed,
      settings.complexity,
    )
    const driftX = origins[n].point[0] - seed.point[0],
      driftY = origins[n].point[1] - seed.point[1]
    const activity = new Float32Array(layer)
    const thickness = new Float32Array(layer)
    const [a, b] = seed.point
    const [dx, dy] = seed.axis
    const along = new Float32Array(layer)
    const across = new Float32Array(layer)
    const cap = new Float32Array(layer)
    for (let i = 0; i < layer; i++) {
      const [x, y] = point(i)
      along[i] = (x - a) * dx + (y - b) * dy
      across[i] = (y - b) * dx - (x - a) * dy
      // One inclined bank, fed on the photographed side of the growing front.
      const bank = clamp(
        0.5 + ((seed.polarity * along[i]) / seed.size[0]) * 0.53 + footprints[n][i],
      )
      const local = focus.at(x + driftX, y + driftY)
      activity[i] = clamp(local * 0.72 + bank * 0.43 + barrier[i] * 0.28)
      const depthScale = deposit
        ? 0.51 + 0.69 * bank + 0.68 * local
        : shell
          ? 1.19 + 0.22 * bank - 0.47 * local
          : compete
            ? 0.79 + 0.43 * local
            : 1
      thickness[i] = 1 / (seed.size[2] * material.thickness * depthScale)
      cap[i] = deposit
        ? (0.39 - bank) * 0.35 - local * 0.23
        : shell
          ? local * 0.26
          : compete
            ? seed.polarity * local * 0.41
            : 0.14 * local
    }
    const shift = 0.1 + 0.06 * photo.nodes[seed.region].emphasis
    const sourceDepth = map.regions[seed.region].depth
    const stratification = Float32Array.from(columnDepth, (value, i) => {
      const difference = value - sourceDepth
      if (!depthField) return difference * 0.48
      const own = map.labels[surface[i]] === seed.region
      const gain = settings.engine === 'accretion' ? 0.86 : 0.69
      return clamp(difference, -0.46, 0.46) * (own ? gain : gain * 0.42)
    })
    return {
      along,
      across,
      cap,
      activity,
      thickness,
      shift,
      stratification,
      z: seed.point[2],
      invLength: (compete ? 0.83 : shell ? 1.14 : 1) / (seed.size[0] * material.length),
      invWidth: (compete ? 1.34 : deposit ? 0.91 : 1) / (seed.size[1] * material.width),
    }
  })
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const cell = i + j * nx + k * layer
        const column = i + j * nx
        const source = surface[column]
        const [x, y, z] = point(cell)
        let best = -Infinity
        for (let n = 0; n < seeds.length; n++) {
          const seed = seeds[n]
          const patch = regional[n]
          const along = patch.along[column],
            across = patch.across[column]
          const shift = seed.polarity * (patch.shift + attraction[column] * 0.15)
          const depth = z - patch.z - patch.stratification[column]
          const long = Math.abs((along + depth * shift) * patch.invLength)
          const turn = compete ? seed.polarity * patch.activity[column] * along * 0.35 : 0
          const wide = Math.abs((across - depth * shift * 0.48 - turn) * patch.invWidth)
          const tall = Math.abs(
            (depth + shift * along + patch.cap[column]) * patch.thickness[column],
          )
          const support =
            Math.max(long, wide, tall) > 1.75
              ? -1
              : envelope -
                (long ** 2.8 + wide ** 3.2 + tall ** 3.3) ** 0.41 +
                attraction[column] * 0.15 -
                barrier[column] * 0.13 +
                (map.labels[source] === seed.region ? 0.09 : 0) +
                footprints[n][column] * (0.71 + settings.memory * 0.59) -
                lanes[column] * (1 - Math.min(0.95, Math.abs(z - gapZ) * 0.53))
          domains[n][cell] = support
          if (support > best) {
            best = support
            preferred[cell] = n
          }
        }
        if (domains[preferred[cell]][cell] <= minimumSupport) continue
        sites.push(cell)
        const local = seeds[preferred[cell]]
        const patch = regional[preferred[cell]]
        const active = patch.activity[column]
        const rise = (z - local.point[2] - patch.stratification[column]) * patch.thickness[column]
        const phase = clamp(0.42 + 0.38 * rise + 0.32 * (1 - active) + 0.26 * barrier[column])
        const window = settings.engine === 'excavation' ? 5 + 2 * phase : 10 + 14 * phase
        release[cell] = Math.round(clamp((0.72 - best) * 1.57) * window)
        // Weakly supplied ledges stop early. Differentiation leaves a window
        // in the cap over older cells, without cutting the initial nucleus.
        if (deposit && best < 0.32 && active < 0.21 && rise > 0) release[cell] = maxIterations + 1
        if (shell && rise > 0.08 && best < 0.69 && active + rise * 0.42 > 0.91)
          release[cell] = maxIterations + 1
        if (settings.engine !== 'excavation') continue
        const [u, v] = primary.axis
        const a = (x - primary.point[0]) * u + (y - primary.point[1]) * v
        const b = (y - primary.point[1]) * u - (x - primary.point[0]) * v
        const cut =
          b -
          0.25 * primary.polarity -
          a * 0.26 -
          z * 0.33 -
          relief[column] +
          Math.sin(a * 3.5 + settings.seed * 0.00017) * 0.11
        const channel = clamp(1 - Math.abs(cut) / (0.43 + settings.complexity * 0.34))
        const base = Math.max(0, -z + primary.point[2] - 0.39) * 0.25
        erosion[cell] = clamp(
          channel * (0.65 + active * 0.24) +
            barrier[column] * 0.49 +
            map.voidness[source] * 0.2 +
            lanes[column] * 0.62 +
            stepEdge[column] * 0.34 +
            (map.occlusion?.[source] ?? 0) * 0.19 -
            base,
        )
      }
  return {
    map,
    width,
    height,
    nx,
    ny,
    nz,
    layer,
    size,
    step,
    center,
    seeds,
    origins,
    material,
    matter,
    point,
    address,
    surface,
    barrier,
    attraction,
    lanes,
    gapZ,
    spatialNodes: seeds.map((seed) => photo.nodes[seed.region]),
    preferred,
    domains,
    sites: Uint32Array.from(sites),
    erosion,
    release,
    links,
    offsets: [-1, 1, -nx, nx, -layer, layer],
    bounds: center.map((n) => n * step) as Vec,
    resolution: compact ? 39 : 49,
  }
}

export type FormationFields = ReturnType<typeof makeFields>
