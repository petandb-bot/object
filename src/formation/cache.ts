import type { RegionMap } from '../analysis/regions'
import type { FormData } from '../morphology/types'
import { extract } from './extraction'
import { maxIterations } from './fields'
import { History } from './simulation'
import type { FormationSettings } from './types'

export class FormationCache {
  private signature?: string
  private history?: History
  private map?: RegionMap
  private compact?: boolean

  clear() {
    this.signature = undefined
    this.history = undefined
    this.map = undefined
  }

  build(map: RegionMap, settings: FormationSettings, compact: boolean): FormData {
    const start = performance.now()
    const { age, ...conditions } = settings
    const signature = JSON.stringify(conditions)
    if (!this.history || map !== this.map || compact !== this.compact || signature !== this.signature) {
      this.history = new History(map, settings, compact)
      this.signature = signature
      this.map = map
      this.compact = compact
    }
    const { fields } = this.history
    const { state, advanced } = this.history.at(age)
    const simulationMs = performance.now() - start
    return {
      ...extract(fields, state, settings),
      fieldResolution: fields.resolution,
      generationMs: performance.now() - start,
      formation: {
        iteration: state.iteration,
        steps: maxIterations,
        advanced,
        occupied: state.occupied,
        capacity: fields.size,
        simulationMs,
      },
    }
  }
}
