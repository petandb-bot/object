import { variation } from '../analysis/random'
import type { Design } from '../engines/types'
import type { Formation, FormationSettings } from './types'

export const formations = {
  accretion: {
    name: 'Accretion',
    description: 'Deposits gather along the structure of the photograph.',
  },
  excavation: {
    name: 'Excavation',
    description: 'An eroding front reveals buried material and cavities.',
  },
  negotiation: { name: 'Negotiation', description: 'Growing fronts compete and meet at shared seams.' },
  differentiation: {
    name: 'Differentiation',
    description: 'A translucent shell forms around an older mineral core.',
  },
}

export function isFormation(name: string): name is Formation {
  return Object.hasOwn(formations, name)
}

export function formationSettings(design: Design): FormationSettings | undefined {
  if (!isFormation(design.engine)) return
  const { depth, integrity, density, structure } = design.parameters
  return {
    engine: design.engine,
    age: design.age ?? 100,
    seed: design.seed,
    formationSeed: Math.floor(variation(design.seed, 487, 1597) * 4294967296),
    materialSeed: Math.floor(variation(design.seed, 129, 853) * 4294967296),
    matter: design.matter,
    memory: integrity,
    mass: depth,
    cohesion: density,
    complexity: structure,
  }
}
