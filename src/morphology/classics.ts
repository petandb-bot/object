import { span } from '../spatial/geometry'
import { profiles } from './behavior'
import { delamination, growth, pockets, pocketCut, type Composition } from './composition'
import { bridging, carving, folding, solid, suspension } from './operators'
import type { Plan } from './plan'

export function castForm(c: Composition): Plan {
  const { settings: s, rng } = c
  const kind = c.matter('wax')
  const members = c.structural.slice(0, 2 + Math.floor(s.complexity * 2 + rng() * 2))
  const bodies = members.map((r, i) => {
    const [x, y, z] = c.interval(members[0], r, kind, 0.41)
    const step = (r.depth - members[0].depth) * (0.44 + s.memory * 0.28)
    return suspension(c.body(r, kind, 1.15, s.mass * (0.94 - i * 0.1)), [x, y, z + step - i * 0.1])
  })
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
  const amount = 0.17 + s.mass * 0.14
  const field = carving(
    folding(
      c.join([...contours, backing], profiles[kind].morphology.seam + s.cohesion * 0.29),
      amount,
      first.direction,
    ),
    cuts,
  )
  return {
    field,
    behavior: kind,
    paint: folding(c.paint(kind, [], 0.94, cuts[0], false, contours), amount, first.direction),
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
    const [x, y, z] = c.interval(members[0], r, kind, 0.9 + (1 - s.cohesion) * 0.51)
    return suspension(body, [x, y, z + (rng() - 0.5) * 0.62])
  })
  const first = bodies[0]
  const last = bodies.at(-1)!
  const supports = members.map((region, i) => c.contour(region, bodies[i], kind, i === 0 ? 1.04 : 0.78))
  const firstAnchor = c.anchor(members[0], first, 1.04)
  const lastAnchor = c.anchor(members.at(-1)!, last, 0.78)
  const parts: Plan['parts'] = []
  if (last !== first) {
    const relation = c.spatial.between(members[0].id, members.at(-1)!.id)
    const elbow = span(
      firstAnchor,
      lastAnchor,
      c.bias + 0.38 + (relation?.interval ?? 0.2) * 0.3,
      -0.52,
    )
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
  const bend = 0.35 + Math.abs(c.bias) * 0.5
  return {
    field: carving(
      folding(
        c.join(supports, profiles[kind].morphology.seam + s.cohesion * 0.22),
        bend,
        first.direction,
      ),
      cuts,
    ),
    behavior: kind,
    paint: folding(c.paint(kind, [], 0.93, cuts[0], false, supports), bend, first.direction),
    parts,
    half: [4.6, 4.6, 3.1],
  }
}
