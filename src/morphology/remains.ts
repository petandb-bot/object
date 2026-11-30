import { behavior } from './behavior'
import { delamination, growth, pockets, pocketCut, type Composition } from './composition'
import { accretion, carving, erosion, solid, suspension } from './operators'
import { type Plan } from './plan'
import type { Vec } from '../engines/types'

export function remains(c: Composition): Plan {
  const { settings: s, rng } = c
  const primary = c.structural[0]
  const adjacent = c.strongestLink(primary.id)
  const companion = adjacent
    ? c.map.regions[adjacent.a === primary.id ? adjacent.b : adjacent.a]
    : c.ranked[1]
  const surviving = [primary, ...c.structural.slice(1, 1 + Math.floor(s.complexity * 2 + rng() * 1.7))]
  const core = c.body(primary, 'alloy', 1.14, s.mass * 0.83)
  const [x, y, z] = core.center
  const [a, b, d] = core.radii
  const direction = core.direction
  const along: Vec = [Math.cos(direction), Math.sin(direction), 0]
  const side: Vec = [-along[1], along[0], 0]
  const bite = rng() > 0.5 ? 1 : -1
  const split: Vec = [
    x + along[0] * a * bite * 0.74 + side[0] * b * 0.24,
    y + along[1] * a * bite * 0.74 + side[1] * b * 0.24,
    z + d * 0.24,
  ]
  const missing = solid({
    center: split,
    radii: [a * 0.49 + 0.16, b * 0.87 + 0.12, d * 1.63 + 0.14],
    direction: direction + bite * 0.52,
    exponent: 3.4,
  })
  const cuts = [
    missing,
    ...pockets(c)
      .slice(0, s.complexity > 0.65 ? 2 : 1)
      .map((p) => pocketCut(p, 0.51, -0.38, 0.83)),
  ]
  const forms = [
    core,
    ...surviving
      .slice(1)
      .map((region, i) =>
        suspension(c.body(region, 'chalk', 0.57, s.mass * 0.47), [
          (rng() - 0.5) * 0.41,
          (rng() - 0.5) * 0.39,
          -i * 0.32,
        ]),
      ),
  ].map(solid)
  const field = carving(
    erosion(
      accretion(forms, 0.1 + s.cohesion * 0.2),
      behavior.chalk.erosion * (0.36 + s.complexity),
      c.bias,
    ),
    cuts,
  )
  const parts: Plan['parts'] = []
  const root: Vec = [x + along[0] * a * bite * 0.29, y + along[1] * a * bite * 0.29, z - 0.25 * d]
  const tail: Vec = [
    split[0] + along[0] * bite * a * 0.48,
    split[1] + along[1] * bite * a * 0.48,
    z - 0.27,
  ]
  parts.push(
    growth(root, tail, -0.24, 0.047, 2 + Math.floor(s.complexity * 3), c.paint('fiber', [], 0)),
  )
  if (companion) {
    const [tx, ty, tz] = c.body(companion, 'skin', 0.66, 0.2).center
    parts.push(
      delamination(
        [root[0], root[1], z + d * 0.62],
        [tx, ty, tz + 0.76],
        0.42 + c.bias,
        0.52 + s.complexity * 0.5,
        c.paint('skin', [primary.id, companion.id], 0.96),
      ),
    )
  }
  return {
    field,
    behavior: 'chalk',
    paint: c.paint('chalk', [primary.id], 0.76),
    parts,
    half: [4.4, 4.3, 2.7],
  }
}
