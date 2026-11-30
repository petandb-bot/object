import { variation } from '../analysis/random'
import type { Design } from '../engines/types'
import type { MorphEngine, MorphSettings } from './types'
export const experimental = {
  aggregate: {
    name: 'Aggregate',
    description: 'Adjacent regions fuse into masses, seams and membranes.',
  },
  negative: {
    name: 'Negative',
    description: 'Gaps and recesses in the photograph become solid casts.',
  },
  remains: {
    name: 'Remains',
    description: 'Eroded masses expose fibers and a surviving photographic skin.',
  },
  reverse: {
    name: 'Reverse',
    description: 'A photographic face gives way to a built, branching underside.',
  },
}
export function morphSettings(design: Design): MorphSettings | undefined {
  const sculpturalClassic = (design.engine === 'cast' || design.engine === 'effigy') && !design.classic
  if (!(design.engine in experimental) && !sculpturalClassic) return
  const { depth, integrity, density, structure } = design.parameters
  return {
    engine: design.engine as MorphEngine,
    seed: design.seed,
    materialSeed: Math.floor(variation(design.seed, 129, 853) * 4294967296),
    matter: design.matter,
    memory: integrity,
    mass: depth,
    cohesion: density,
    complexity: structure,
  }
}
