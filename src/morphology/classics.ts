import { mix, variation } from '../analysis/random'
import type { Vec } from '../engines/types'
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
  const zone = c.focus(members[0])
  const draw = 0.24 + 0.36 * s.mass
  const backing = solid({
    center: [
      mix(first.center[0], zone.x, draw),
      mix(first.center[1], zone.y, draw),
      first.center[2] - 0.36 - s.mass * 0.45,
    ],
    radii: [first.radii[0] * 0.58, first.radii[1] * 0.67, first.radii[2] * (1.12 + c.bias * 0.34)],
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
  const reach = variation(s.seed, members[0].id, 406)
  const sign = reach < 0.5 ? -1 : 1
  const axis = c.worldDirection(members[0])
  const bodies = members.map((r, i) => {
    const body = c.body(r, kind, i === 0 ? 1.03 : 0.66, s.mass * (i === 0 ? 1 : 0.61))
    const [x, y, z] = c.interval(members[0], r, kind, 0.9 + (1 - s.cohesion) * 0.51)
    const pull =
      i === 0
        ? 0
        : (i === members.length - 1 ? 1 : -0.31) *
          sign *
          (0.31 + Math.abs(reach - 0.5)) *
          (1.22 - s.cohesion * 0.63)
    return suspension(body, [
      x - Math.sin(axis) * pull,
      y + Math.cos(axis) * pull,
      z + (rng() - 0.5) * 0.62 - pull * 0.68,
    ])
  })
  const first = bodies[0]
  const last = bodies.at(-1)!
  const supports = members.map((region, i) =>
    c.contour(region, bodies[i], kind, i === 0 ? 1.04 : 0.78),
  )
  const firstAnchor = c.anchor(members[0], first, 1.04)
  const lastAnchor = c.anchor(members.at(-1)!, last, 0.78)
  const bend = 0.35 + Math.abs(c.bias) * 0.5
  const folded = (p: Vec): Vec => [
    p[0],
    p[1],
    p[2] +
      bend * Math.sin((p[0] * Math.cos(first.direction) + p[1] * Math.sin(first.direction)) * 1.55),
  ]
  const parts: Plan['parts'] = []
  if (last !== first) {
    const relation = c.spatial.between(members[0].id, members.at(-1)!.id)
    const elbow = span(
      firstAnchor,
      lastAnchor,
      sign * (0.33 + Math.abs(c.bias) + (relation?.interval ?? 0.2) * 0.56),
      -0.28 - reach * 0.72,
    )
    if (s.cohesion > 0.34)
      supports.push(
        bridging(firstAnchor, elbow, 0.19 + s.mass * 0.11),
        bridging(elbow, lastAnchor, 0.16),
      )
    else
      parts.push(
        growth(folded(firstAnchor), folded(lastAnchor), -0.64, 0.078, 2, c.paint('fiber', [], 0)),
      )
    if (s.complexity > 0.66)
      parts.push(
        delamination(
          folded(firstAnchor),
          folded(lastAnchor),
          0.34,
          0.74,
          folding(c.paint('skin', [], 0.55, undefined, false, supports), bend, first.direction),
        ),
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
