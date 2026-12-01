import { clamp } from '../analysis/features'
import { random } from '../analysis/random'
import { regionCell, type RegionMap } from '../analysis/regions'
import type { Vec } from '../engines/types'
import { maskDistance } from '../morphology/masks'
import type { Behavior } from '../morphology/types'
import type { FormationSeed, FormationSettings } from './types'

export const maxIterations = 24

const materials = {
  chalk: { length: 1, width: 1, thickness: 0.88, speed: 0.58, resistance: 0.31, packing: 0.66 },
  wax: { length: 0.99, width: 1.22, thickness: 1.22, speed: 0.92, resistance: 0.49, packing: 0.87 },
  skin: { length: 1.1, width: 1.08, thickness: 0.44, speed: 0.71, resistance: 0.29, packing: 0.63 },
  alloy: { length: 1.18, width: 0.87, thickness: 0.84, speed: 0.56, resistance: 0.81, packing: 0.94 },
  fiber: { length: 1.29, width: 0.6, thickness: 0.63, speed: 0.69, resistance: 0.68, packing: 0.72 },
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
      strength: region.importance * (0.53 + region.depth * 0.82) + region.edge * 0.16 + rng() * 0.09,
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
  const seeds = seedsFrom(map, settings)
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
  for (let i = 0; i < layer; i++) {
    const [x, y] = point(i)
    const j = regionCell(map, x / width + 0.5, 0.5 - y / height)
    surface[i] = j
    const r = map.regions[map.labels[j]]
    barrier[i] = clamp(map.edge[j] * 0.49 + map.voidness[j] * 0.78)
    attraction[i] = clamp(r.importance * 0.4 + map.depth[j] * 0.43 + map.texture[j] * 0.16)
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
  const erosion = new Float32Array(size)
  const primary = seeds[0]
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
          const [a, b, c] = seed.point
          const [dx, dy] = seed.axis
          const along = (x - a) * dx + (y - b) * dy
          const across = (y - b) * dx - (x - a) * dy
          const shift = seed.polarity * (0.12 + attraction[column] * 0.15)
          const depth = z - c - (map.depth[source] - map.regions[seed.region].depth) * 0.48
          const seam =
            Math.sin(along * 4.8 + across * 1.7 + n) * (settings.engine === 'accretion' ? 0.13 : 0.066)
          const long = (along + depth * shift) / (seed.size[0] * material.length)
          const wide = (across - depth * shift * 0.48) / (seed.size[1] * material.width)
          const tall = (depth + shift * along + seam) / (seed.size[2] * material.thickness)
          const envelope =
            settings.engine === 'negotiation' ? 1.12 : settings.engine === 'excavation' ? 1.18 : 1.06
          const support =
            envelope -
            (Math.abs(long) ** 2.8 + Math.abs(wide) ** 3.2 + Math.abs(tall) ** 3.3) ** 0.41 +
            attraction[column] * 0.15 -
            barrier[column] * 0.13 +
            (map.labels[source] === seed.region ? 0.09 : 0) +
            footprints[n][column] * (0.71 + settings.memory * 0.59)
          domains[n][cell] = support
          if (support > best) {
            best = support
            preferred[cell] = n
          }
        }
        const local = seeds[preferred[cell]]
        const grain = (x - local.point[0]) * local.axis[0] + (y - local.point[1]) * local.axis[1]
        const phase = 0.5 + 0.5 * Math.sin(grain * 2.4 + z * 3.7 + local.polarity * 1.9)
        const window = settings.engine === 'excavation' ? 5 + 2 * phase : 10 + 14 * phase
        release[cell] = Math.round(clamp((0.72 - best) * 1.57) * window)
        const [u, v] = primary.axis
        const a = (x - primary.point[0]) * u + (y - primary.point[1]) * v
        const b = (y - primary.point[1]) * u - (x - primary.point[0]) * v
        const cut =
          b -
          0.25 * primary.polarity -
          a * 0.26 -
          z * 0.33 +
          Math.sin(a * 3.5 + settings.seed * 0.00017) * 0.11
        const channel = clamp(1 - Math.abs(cut) / (0.43 + settings.complexity * 0.34))
        const base = Math.max(0, -z + primary.point[2] - 0.39) * 0.25
        erosion[cell] = clamp(
          channel * 0.75 + barrier[column] * 0.45 + map.voidness[source] * 0.2 - base,
        )
      }
  const links = seeds.map((from) =>
    seeds.map((to) => {
      const link = map.links.find(
        (edge) =>
          edge.a === Math.min(from.region, to.region) && edge.b === Math.max(from.region, to.region),
      )
      return link ? link.affinity + Math.min(0.24, link.shared * 0.016) : 0
    }),
  )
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
    material,
    matter,
    point,
    address,
    surface,
    barrier,
    attraction,
    preferred,
    domains,
    erosion,
    release,
    links,
    offsets: [-1, 1, -nx, nx, -layer, layer],
    bounds: center.map((n) => n * step) as Vec,
    resolution: compact ? 39 : 49,
  }
}

export type FormationFields = ReturnType<typeof makeFields>
