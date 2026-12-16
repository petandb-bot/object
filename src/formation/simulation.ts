import { clamp } from '../analysis/features'
import { variation } from '../analysis/random'
import type { RegionMap } from '../analysis/regions'
import { makeFields, maxIterations, minimumSupport, type FormationFields } from './fields'
import type { FormationSettings, FormationState } from './types'

function empty(size: number): FormationState {
  return {
    iteration: 0,
    occupied: 0,
    owner: new Uint8Array(size),
    density: new Uint8Array(size),
    birth: new Uint8Array(size),
    erosion: new Uint8Array(size),
    contact: new Uint8Array(size),
    mineral: new Uint8Array(size),
  }
}

function copy(state: FormationState): FormationState {
  return {
    ...state,
    owner: state.owner.slice(),
    density: state.density.slice(),
    birth: state.birth.slice(),
    erosion: state.erosion.slice(),
    contact: state.contact.slice(),
    mineral: state.mineral.slice(),
  }
}

function initialize(fields: FormationFields, settings: FormationSettings) {
  const state = empty(fields.size)
  for (let i = 0; i < fields.size; i++) {
    const n = fields.preferred[i]
    const support = fields.domains[n][i]
    const threshold =
      settings.engine === 'excavation' ? 0.53 : 0.72 + (1 - fields.seeds[n].vitality) * 0.16
    if (support < threshold) continue
    state.owner[i] = n + 1
    state.density[i] = 161 + Math.round(fields.material.packing * 71)
    state.occupied++
  }
  // A coarse lattice can miss the center of a thin seed.
  for (const [n, { point }] of fields.seeds.entries()) {
    const i = fields.address(...point)
    for (const cell of [i, ...fields.offsets.map((offset) => i + offset)]) {
      if (state.owner[cell] || fields.domains[n][cell] < 0.26) continue
      state.owner[cell] = n + 1
      state.density[cell] = 225
      state.occupied++
    }
  }
  return state
}

export function iterationFor(age: number) {
  return Math.round(clamp(age / 100) * maxIterations)
}

export class History {
  readonly fields: FormationFields
  private checkpoints = new Map<number, FormationState>()

  constructor(
    map: RegionMap,
    private settings: FormationSettings,
    compact: boolean,
  ) {
    if (!map.regions.length) throw new Error('Formation needs an analyzed region.')
    this.fields = makeFields(map, settings, compact)
    this.checkpoints.set(0, initialize(this.fields, settings))
  }

  at(age: number) {
    const target = iterationFor(age)
    let from = 0
    for (const key of this.checkpoints.keys()) if (key <= target && key > from) from = key
    const state = copy(this.checkpoints.get(from)!)
    const advanced = target - from
    if (advanced) this.run(state, target)
    return { state, advanced }
  }

  private run(state: FormationState, target: number) {
    const f = this.fields
    const s = this.settings
    const excavate = s.engine === 'excavation'
    const negotiate = s.engine === 'negotiation'
    const differentiate = s.engine === 'differentiation'
    const proposals = new Uint8Array(f.size)
    const scores = new Float32Array(f.size)
    const frontier: number[] = []
    const removals: number[] = []
    const materialSeed = s.materialSeed ?? s.seed
    for (let t = state.iteration + 1; t <= target; t++) {
      const eroding = excavate && t >= 11
      const canGrow = !eroding || t >= 21
      for (let site = 0; site < f.sites.length; site++) {
        const i = f.sites[site]
        const owner = state.owner[i]
        if (!owner) continue
        const n = owner - 1
        const seed = f.seeds[n]
        let open = 0
        let rivals = 0
        let own = 0
        for (const offset of f.offsets) {
          const other = state.owner[i + offset]
          if (other === owner) own++
          else if (other) rivals = other
          else open++
        }
        if (rivals) {
          state.contact[i] = Math.min(255, state.contact[i] + 1)
          if (negotiate) state.density[i] = Math.min(255, state.density[i] + 3)
        }
        state.mineral[i] = Number(
          (differentiate || f.matter === 'inclusion') &&
            t - state.birth[i] >= 5 &&
            own >= 5 &&
            f.domains[n][i] > 0.29 &&
            state.density[i] > 152 + f.lanes[i % f.layer] * 55,
        )
        if (!open) continue
        if (eroding) {
          const channel = f.erosion[i]
          const strength =
            f.material.resistance * 0.24 + seed.resistance * 0.09 + state.density[i] * 0.00056
          const threshold = 0.57 - Math.min(13, t - 10) * 0.026 + strength
          // A connected erosion front advances faster than disconnected pits.
          const core = clamp((f.domains[n][i] - 0.49) * 2) * seed.resistance
          const advance = Math.min(0.19, state.erosion[i] * 0.041)
          const chance = (channel + advance - threshold - core * 0.23) * 1.65
          if (
            chance > 0 &&
            state.occupied - removals.length > f.seeds.length * 9 &&
            variation(s.formationSeed, i, t) < chance
          ) {
            removals.push(i)
            continue
          }
        }
        if (!canGrow || (eroding && state.erosion[i] <= 1)) continue
        for (const offset of f.offsets) {
          const next = i + offset
          if (state.owner[next]) continue
          const support = f.domains[n][next]
          if (support <= minimumSupport || state.erosion[next] || f.release[next] > t) continue
          const column = next % f.layer
          const source = f.surface[column]
          const negativeSpace = f.map.voidness[source] > 0.56 && f.barrier[column] > 0.45
          if (negativeSpace && support < 0.51) continue
          const depth = (Math.floor(next / f.layer) - f.center[2]) * f.step
          const reserve = f.lanes[column] > 0.21 && Math.abs(depth - f.gapZ) < 0.41
          if (reserve && (negotiate || t < 12) && support < 0.44) continue
          const sediment = eroding && depth < -0.47 && state.erosion[i] > 1 && support > 0.27
          if (eroding && !sediment) continue
          const preferred = f.preferred[next]
          const affinity = f.links[n][preferred]
          const rival = preferred !== n
          if (negotiate && rival) {
            const difference = f.domains[preferred][next] - support
            if (difference > 0.16 + s.cohesion * 0.12 || (affinity < 0.36 && support < 0.43))
              continue
            if (reserve && t < 16 && affinity < 0.56) continue
          }
          let deflection = 0
          if (negotiate && rivals) {
            // Compressed cells can escape tangentially along the contact plane.
            const rivalSeed = f.seeds[rivals - 1]
            const axis = Math.abs(offset) === 1 ? 0 : Math.abs(offset) === f.nx ? 1 : 2
            const toward = Math.sign(offset) * (rivalSeed.point[axis] - seed.point[axis])
            if (toward > 0.15 && f.links[n][rivals - 1] < 0.53) continue
            if (Math.abs(toward) < 0.35) deflection = 0.29
          }
          let nearby = 0
          for (const delta of f.offsets) {
            if (state.owner[next + delta] === owner) nearby++
          }
          const lateral = Math.abs(offset) !== f.layer
          const bias =
            f.matter === 'fiber'
              ? (Math.abs(offset) === 1
                  ? Math.abs(seed.axis[0])
                  : lateral
                    ? Math.abs(seed.axis[1])
                    : 0.09) *
                  0.38 -
                0.13
              : f.matter === 'wax'
                ? nearby * 0.045
                : s.engine === 'accretion' && lateral
                  ? 0.14
                  : 0
          const pace =
            deflection +
            f.material.speed * seed.vitality * 0.47 +
            support * 0.64 +
            bias +
            s.cohesion * 0.14 +
            f.attraction[column] * 0.1 -
            f.barrier[column] * 0.14
          const jitter = variation(s.formationSeed, next + owner * 293, t)
          const anneal = differentiate && !lateral && t < 8 ? 0.21 : 0
          const score = (sediment ? pace * 0.32 : pace) - jitter * 0.75 - anneal
          if (score <= 0 || score <= scores[next]) continue
          if (!proposals[next]) frontier.push(next)
          proposals[next] = owner
          scores[next] = score
        }
      }
      for (const i of removals) {
        state.owner[i] = state.density[i] = state.mineral[i] = 0
        state.occupied--
        state.erosion[i] = Math.min(255, state.erosion[i] + 4)
        for (const offset of f.offsets) {
          const next = i + offset
          if (state.owner[next]) state.erosion[next] = Math.min(255, state.erosion[next] + 2)
        }
      }
      removals.length = 0
      for (const i of frontier) {
        const n = proposals[i] - 1
        const micro = variation(materialSeed, i, n)
        state.owner[i] = n + 1
        state.birth[i] = t
        state.density[i] = Math.min(
          255,
          Math.round(
            100 +
              f.material.packing * 75 +
              micro * 31 +
              f.domains[n][i] * 28 +
              f.spatialNodes[n].emphasis * 19,
          ),
        )
        state.occupied++
        proposals[i] = scores[i] = 0
      }
      frontier.length = 0
      state.iteration = t
      if (t % 4 === 0) this.checkpoints.set(t, copy(state))
    }
  }
}
