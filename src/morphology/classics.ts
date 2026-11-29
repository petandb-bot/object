import { delamination, growth, pockets, pocketCut, type Composition } from './composition'
import { accretion, bridging, carving, folding, solid, suspension } from './operators'
import type { Plan } from './plan'
import type { Vec } from '../engines/types'

export function castForm(c: Composition): Plan {
  const { settings: s, rng } = c
  const members = c.structural.slice(0, 2 + Math.floor(s.complexity * 2 + rng() * 2))
  const bodies = members.map((r, i) =>
    suspension(c.body(r, 'wax', 1.15, s.mass * (0.94 - i * 0.1)), [
      (rng() - 0.5) * 0.14,
      (rng() - 0.5) * 0.12,
      -i * 0.19,
    ]),
  )
  const first = bodies[0]
  const backing = solid({
    center: [first.center[0] + c.bias, first.center[1] - 0.2, first.center[2] - 0.54],
    radii: [first.radii[0] * 0.58, first.radii[1] * 0.67, first.radii[2] * 0.9],
    direction: first.direction - 0.35,
    exponent: 2.2,
  })
  const cuts = pockets(c)
    .slice(0, Math.floor(s.complexity * 3 + rng()))
    .map((p) => pocketCut(p, 0.51 + s.complexity * 0.23, -0.12, 1 + s.mass * 1.5))
  const field = carving(
    folding(
      accretion([...bodies.map(solid), backing], 0.25 + s.cohesion * 0.48),
      0.17 + s.mass * 0.14,
      first.direction,
    ),
    cuts,
  )
  return {
    field,
    behavior: 'wax',
    paint: c.paint(
      'wax',
      members.slice(0, 2).map((r) => r.id),
      0.94,
    ),
    parts: [],
    half: [4.5, 4.3, 3],
  }
}

export function effigyForm(c: Composition): Plan {
  const { settings: s, rng } = c
  const members = c.structural.slice(0, 2 + Math.floor(s.complexity * 2 + rng() * 2))
  const bodies = members.map((r, i) => {
    const body = c.body(r, 'wax', i === 0 ? 1.03 : 0.66, s.mass * (i === 0 ? 1 : 0.61))
    const spread = 0.2 + (1 - s.cohesion) * 0.48
    return suspension(body, [body.center[0] * spread, body.center[1] * spread, (rng() - 0.5) * 0.94])
  })
  const first = bodies[0]
  const last = bodies.at(-1)!
  const supports = bodies.map(solid)
  const parts: Plan['parts'] = []
  if (last !== first) {
    const [x, y, z] = first.center
    const [a, b, d] = last.center
    const elbow: Vec = [(x + a) * 0.5 + c.bias, (y + b) * 0.5 + 0.29, Math.min(z, d) - 0.55]
    if (s.cohesion > 0.34)
      supports.push(
        bridging(first.center, elbow, 0.19 + s.mass * 0.11),
        bridging(elbow, last.center, 0.16),
      )
    else parts.push(growth(first.center, last.center, -0.64, 0.078, 2, c.paint('fiber', [], 0)))
    if (s.complexity > 0.66)
      parts.push(
        delamination(first.center, last.center, 0.34, 0.74, c.paint('skin', [members[0].id], 0.55)),
      )
  }
  const amount = s.complexity < 0.18 ? 0 : Math.floor(s.complexity * 3 + rng() * 2)
  const cuts = pockets(c)
    .filter((p) => p.score > 0.24)
    .slice(0, amount)
    .map((p) => pocketCut(p, 0.72, -0.09, 1.1 + s.mass * 0.9))
  return {
    field: carving(
      folding(
        accretion(supports, 0.13 + s.cohesion * 0.31),
        0.35 + Math.abs(c.bias) * 0.5,
        first.direction,
      ),
      cuts,
    ),
    behavior: 'wax',
    paint: c.paint(
      'wax',
      members.map((r) => r.id),
      0.93,
    ),
    parts,
    half: [4.6, 4.6, 3.1],
  }
}
