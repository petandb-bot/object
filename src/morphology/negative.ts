import { pockets, pocketCut, type Composition } from './composition'
import { accretion, carving, folding, solid } from './operators'
import { fallbackPocket, type Plan } from './plan'
import type { Vec } from '../engines/types'

export function negative(c: Composition): Plan {
  const { settings: s, rng } = c
  const gaps = pockets(c)
  const openings = gaps.length ? gaps : [fallbackPocket(c)]
  const selected = openings.slice(0, 2 + Math.floor(s.complexity * 2 + rng() * 2))
  const masses = selected.map((p, i) => {
    const z = p.center[2] + (rng() - 0.5) * 0.6 * (1 - s.memory * 0.7)
    const width = p.radii[0] * (1.17 + s.mass * 0.41) + 0.14
    const height = p.radii[1] * (1.14 + s.mass * 0.53) + 0.17
    const center: Vec = [p.center[0] * (1.04 + (1 - s.cohesion) * 0.22), p.center[1], z - i * 0.09]
    return solid({
      center,
      direction: p.direction + c.bias * 0.43,
      radii: [width, height, 0.52 + s.mass * 0.69 + (i === 0 ? 0.22 : 0)],
      exponent: 3.8,
    })
  })
  const shelter = selected[0]
  const backbone = c.structural[0]
  const [x, y] = shelter.center
  const bearing = shelter.direction
  const hollow = pocketCut(
    { ...shelter, center: [x - 0.16 * Math.sin(bearing), y + 0.16 * Math.cos(bearing), 0] },
    0.3 + s.complexity * 0.23,
    0.09 + s.cohesion * 0.19,
    0.77 + s.mass * 0.97,
  )
  const recess = solid({
    center: [x + 0.42 * Math.cos(bearing), y + 0.42 * Math.sin(bearing), -0.79],
    radii: [0.58, 0.37, 0.83],
    direction: bearing,
    exponent: 4.1,
  })
  const casting = accretion(masses, 0.11 + s.cohesion * 0.36)
  return {
    field: carving(folding(casting, 0.11 + s.complexity * 0.27, bearing), [hollow, recess]),
    behavior: 'chalk',
    paint: c.paint('chalk', [shelter.region, backbone.id], 0.38),
    parts: [],
    half: [4.4, 4.2, 2.65],
  }
}
