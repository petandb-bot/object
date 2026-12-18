import { clamp } from '../analysis/features'
import { sourceSample } from '../analysis/provenance'
import { mix, variation } from '../analysis/random'
import type { Vec } from '../engines/types'
import { profiles } from '../morphology/behavior'
import { delamination, growth } from '../morphology/composition'
import { PartBuilder, surfaceNets, type Paint } from '../morphology/surface'
import type { Behavior, PartData } from '../morphology/types'
import { maxIterations, type FormationFields } from './fields'
import type { FormationSettings, FormationState } from './types'

function densityField(f: FormationFields, state: FormationState, mineral = false) {
  const mask = mineral ? state.mineral : state.owner
  const filter = new Float32Array(f.size)
  for (let i = 0; i < f.size; i++) {
    if (!mask[i]) continue
    const density = 0.7 + state.density[i] / 820
    filter[i] += density * 0.65
    for (const offset of f.offsets) filter[i + offset] += density * 0.058
  }
  return (x: number, y: number, z: number) => {
    const a = x / f.step + f.center[0]
    const b = y / f.step + f.center[1]
    const c = z / f.step + f.center[2]
    const i = Math.floor(a),
      j = Math.floor(b),
      k = Math.floor(c)
    if (i < 0 || j < 0 || k < 0 || i >= f.nx - 1 || j >= f.ny - 1 || k >= f.nz - 1) return 0.42
    const start = i + j * f.nx + k * f.layer
    const u = a - i,
      v = b - j,
      w = c - k
    const slice = (at: number) =>
      mix(mix(filter[at], filter[at + 1], u), mix(filter[at + f.nx], filter[at + f.nx + 1], u), v)
    return (mineral ? 0.43 : 0.355) - mix(slice(start), slice(start + f.layer), w)
  }
}

function provenance(f: FormationFields, state: FormationState, x: number, y: number, z: number) {
  const i = f.address(x, y, z)
  let nearest = i
  let score = Infinity
  const [a, b, c] = f.point(i)
  for (const k of [-1, 0, 1])
    for (const j of [-1, 0, 1])
      for (const l of [-1, 0, 1]) {
        const index = i + k * f.layer + j * f.nx + l
        if (!state.owner[index]) continue
        const distance =
          (a + l * f.step - x) ** 2 + (b + j * f.step - y) ** 2 + (c + k * f.step - z) ** 2
        if (distance < score) {
          score = distance
          nearest = index
        }
      }
  return nearest
}

function paint(
  f: FormationFields,
  state: FormationState,
  s: FormationSettings,
  role: Behavior,
  buried = false,
): Paint {
  const tint = profiles[role].optical.tint
  const material = profiles[role].memory
  return (x, y, z) => {
    const i = provenance(f, state, x, y, z)
    const owner = (state.owner[i] || 1) - 1
    const seed = f.seeds[owner]
    const origin = f.origins[owner]
    const age = state.birth[i] / maxIterations
    const wear = clamp(state.erosion[i] * 0.11)
    const contact = clamp(state.contact[i] * 0.12)
    const dx = x - seed.point[0],
      dy = y - seed.point[1]
    const along = dx * seed.axis[0] + dy * seed.axis[1]
    const across = dy * seed.axis[0] - dx * seed.axis[1]
    const u = origin.uv[0] + ((along * origin.axis[0] - across * origin.axis[1]) / f.width) * 0.79
    const v = origin.uv[1] - ((along * origin.axis[1] + across * origin.axis[0]) / f.height) * 0.79
    const sample = sourceSample(f.map, seed.region, u, v)
    const tone = f.map.regions[seed.region].color
    const facing = clamp(0.64 + (z - seed.point[2]) * 0.83)
    const inherited = sample.retained ? s.memory * seed.memory : 0
    const exposure = buried
      ? 0
      : inherited * facing * clamp(0.75 - age * 0.7 + wear * 0.92) * material.trace
    // Read the change in deposition time across the actual material interface.
    let seam = 0
    for (const offset of f.offsets) {
      const j = i + offset
      if (state.owner[j])
        seam = Math.max(seam, Math.abs(state.birth[i] - state.birth[j]) / maxIterations)
    }
    const exposed = clamp(seam * 1.7 + contact * 0.49 + wear * 0.84)
    const young = clamp((state.iteration - state.birth[i]) * 0.065)
    const band = 1.05 - age * 0.19 - exposed * profiles[role].internal.strata * 0.26
    const solid = (0.69 + young * 0.13 + (state.density[i] || 150) / 1500) * band
    const pigment = clamp(
      s.memory * material.pigment * (0.32 + wear * 0.43 + exposed * 0.58 + Number(buried) * 0.7),
    )
    const channel = (k: number) =>
      mix(tint[k] * solid, sample.retained ? f.map.color[sample.cell * 3 + k] : tone[k], pigment)
    return [
      channel(0),
      channel(1),
      channel(2),
      sample.u,
      1 - sample.v,
      exposure,
      wear,
      clamp(0.13 + (1 - young) * 0.32 + exposed * 0.68),
      clamp(0.33 + (state.density[i] || 150) / 450),
    ]
  }
}

function exposedBanks(f: FormationFields, state: FormationState) {
  // A rib can span an opening only where excavation has left two banks.
  let bank: [number, number] | undefined
  let length = 2
  for (let i = 0; i < f.size; i++) {
    if (!state.owner[i] || state.erosion[i] < 2) continue
    for (const stride of [1, f.nx]) {
      const axis = stride === 1 ? i % f.nx : Math.floor(i / f.nx) % f.ny
      const width = stride === 1 ? f.nx : f.ny
      for (let n = 1; n < 7 && axis + n < width - 1; n++) {
        const next = i + n * stride
        if (!state.owner[next]) continue
        if (n > length && state.erosion[next] > 1) {
          bank = [i, next]
          length = n
        }
        break
      }
    }
  }
  return bank
}

function seams(f: FormationFields, state: FormationState) {
  const bonds = new Map<number, { points: [number, number]; score: number }>()
  for (let i = 0; i < f.size; i++) {
    const owner = state.owner[i]
    if (!owner || !state.contact[i]) continue
    for (const shift of [1, f.nx, f.layer]) {
      const next = i + shift
      const other = state.owner[next]
      if (!other || other === owner || f.links[owner - 1][other - 1] < 0.34) continue
      const open = Number(!state.owner[i + f.layer]) + Number(!state.owner[next + f.layer])
      if (!open) continue
      const key = Math.min(owner, other) * 8 + Math.max(owner, other)
      const score = open * 5 + state.contact[i]
      if (score > (bonds.get(key)?.score ?? 0)) bonds.set(key, { points: [i, next], score })
    }
  }
  return [...bonds.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(
      ({ points }) =>
        points.map((i) => {
          const point = f.point(i)
          const seed = f.seeds[state.owner[i] - 1]
          const inward = point.map((v, axis) => mix(v, seed.point[axis], 0.39)) as Vec
          return state.owner[f.address(...inward)] === state.owner[i] ? inward : point
        }) as [Vec, Vec],
    )
}

function sediment(f: FormationFields, state: FormationState, settings: FormationSettings) {
  const builder = new PartBuilder()
  const shade = paint(f, state, settings, 'chalk', true)
  let count = 0
  for (let i = 0; i < f.size && count < 22; i++) {
    if (state.owner[i] || state.erosion[i] < 4 || !state.owner[i + f.nx]) continue
    if (variation(settings.formationSeed, i, 157) < 0.94) continue
    const [x, y, z] = f.point(i)
    // Small fragments settle below a newly exposed wall.
    const floor = y - f.step * 0.18
    builder.point(x, floor, z, shade(x, floor, z))
    count++
  }
  return count ? builder.finish('chalk', 'points') : undefined
}

export function extract(f: FormationFields, state: FormationState, settings: FormationSettings) {
  const parts: PartData[] = []
  const hasCore = state.mineral.some(Boolean)
  const kind = settings.engine === 'differentiation' && hasCore ? 'inclusion' : f.matter
  const main = surfaceNets(
    densityField(f, state),
    paint(f, state, settings, kind),
    f.resolution,
    kind,
    f.bounds,
  )
  if (!main.part.indices.length) throw new Error('The formation has no visible surface.')
  parts.push(main.part)
  if (hasCore) {
    const core = surfaceNets(
      densityField(f, state, true),
      paint(f, state, settings, 'wax', true),
      f.resolution,
      'wax',
      f.bounds,
    ).part
    if (core.indices.length) parts.push({ ...core, embedded: true })
  }
  const membrane = f.matter === 'skin'
  if (
    state.iteration >= 9 &&
    (settings.engine === 'negotiation' || membrane || f.matter === 'fiber')
  ) {
    for (const [from, to] of seams(f, state)) {
      if (membrane)
        parts.push(delamination(from, to, 0.48, 0.59, paint(f, state, settings, 'skin'), 0.8))
      else parts.push(growth(from, to, 0.26, 0.053, 3, paint(f, state, settings, 'fiber', true)))
    }
  }
  if (settings.engine === 'excavation' && state.iteration >= 14) {
    const bank = exposedBanks(f, state)
    if (bank)
      parts.push(
        growth(
          f.point(bank[0]),
          f.point(bank[1]),
          -0.12,
          0.053,
          2,
          paint(f, state, settings, 'fiber', true),
        ),
      )
  }
  if (settings.engine === 'excavation' && state.iteration >= 16 && settings.complexity > 0.5) {
    const fragments = sediment(f, state, settings)
    if (fragments) parts.push(fragments)
  }
  return { parts, volume: state.occupied * f.step ** 3, boundsRetries: main.boundsRetries }
}
