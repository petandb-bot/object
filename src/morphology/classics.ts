import { profiles } from './behavior'
import { delamination, growth, pockets, pocketCut, type Composition } from './composition'
import { accretion, bridging, carving, folding, solid, suspension } from './operators'
import type { Plan } from './plan'
import type { Vec } from '../engines/types'

export function castForm(c: Composition): Plan {
  const { settings: s, rng } = c
  const kind = c.matter('wax')
  const members = c.structural.slice(0, 2 + Math.floor(s.complexity * 2 + rng() * 2))
  const bodies = members.map((r, i) =>
    suspension(c.body(r, kind, 1.15, s.mass * (0.94 - i * 0.1)), [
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
  const contours = members.map((region, i) => c.contour(region, bodies[i], kind, 1.08))
  const field = carving(
    folding(
      accretion([...contours, backing], profiles[kind].morphology.seam + s.cohesion * 0.29),
      0.17 + s.mass * 0.14,
      first.direction,
    ),
    cuts,
  )
  return {
    field,
    behavior: kind,
    paint: c.paint(
      kind,
      members.slice(0, 2).map((r) => r.id),
      0.94,
      cuts[0],
    ),
    parts: [],
    half: [4.5, 4.3, 3],
  }
}

export function effigyForm(c: Composition): Plan {
  const { settings: s, rng } = c
  const kind = c.matter('wax')
  const members = c.structural.slice(0, 2 + Math.floor(s.complexity * 2 + rng() * 2))
  const bodies = members.map((r, i) => {
    const body = c.body(r, kind, i === 0 ? 1.03 : 0.66, s.mass * (i === 0 ? 1 : 0.61))
    const spread = 0.2 + (1 - s.cohesion) * 0.48
    return suspension(body, [body.center[0] * spread, body.center[1] * spread, (rng() - 0.5) * 0.94])
  })
  const first = bodies[0]
  const last = bodies.at(-1)!
  const supports = members.map((region, i) => c.contour(region, bodies[i], kind, i === 0 ? 1.04 : 0.78))
  const firstAnchor = c.anchor(members[0], first, 1.04)
  const lastAnchor = c.anchor(members.at(-1)!, last, 0.78)
  const parts: Plan['parts'] = []
  if (last !== first) {
    const [x, y, z] = firstAnchor
    const [a, b, d] = lastAnchor
    const elbow: Vec = [(x + a) * 0.5 + c.bias, (y + b) * 0.5 + 0.29, Math.min(z, d) - 0.55]
    if (s.cohesion > 0.34)
      supports.push(
        bridging(firstAnchor, elbow, 0.19 + s.mass * 0.11),
        bridging(elbow, lastAnchor, 0.16),
      )
    else parts.push(growth(firstAnchor, lastAnchor, -0.64, 0.078, 2, c.paint('fiber', [], 0)))
    if (s.complexity > 0.66)
      parts.push(
        delamination(firstAnchor, lastAnchor, 0.34, 0.74, c.paint('skin', [members[0].id], 0.55)),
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
        accretion(supports, profiles[kind].morphology.seam + s.cohesion * 0.22),
        0.35 + Math.abs(c.bias) * 0.5,
        first.direction,
      ),
      cuts,
    ),
    behavior: kind,
    paint: c.paint(
      kind,
      members.map((r) => r.id),
      0.93,
      cuts[0],
    ),
    parts,
    half: [4.6, 4.6, 3.1],
  }
}
