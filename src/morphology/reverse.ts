import { clamp } from '../analysis/features'
import { delamination, growth, pockets, pocketCut, type Composition } from './composition'
import { accretion, bridging, carving, solid } from './operators'
import { fallbackPocket, type Plan } from './plan'
import { surfaceNets } from './surface'
import type { Vec } from '../engines/types'

export function reverse(c: Composition): Plan {
  const { settings: s, rng } = c
  const image = c.structural.slice(0, 2 + Math.floor(s.memory * 3 + rng() * 2))
  const slabs = image.map((r) => c.body(r, 'chalk', 1.04, 0.02 + s.mass * 0.21))
  const mask = accretion(
    slabs.map((body) =>
      solid({ ...body, center: [body.center[0], body.center[1], 0.29 + body.center[2] * 0.19] }),
    ),
    0.12 + s.cohesion * 0.16,
  )
  const face = (x: number, y: number, z: number) => {
    return mask(x, y, z - (c.depthAt(x, y) - 0.5) * (0.25 + s.memory * 0.55))
  }
  const main = image[0]
  const [x, y] = slabs[0].center
  const anchor: Vec = [x, y, 0.1]
  const back: Vec = [x - (0.3 + c.bias) * 1.5, y - 0.44, -0.66 - s.mass * 0.92]
  const spine = solid({
    center: back,
    radii: [0.38 + s.mass * 0.24, 0.56 + s.mass * 0.25, 0.5 + s.mass * 0.24],
    direction: c.worldDirection(main),
    exponent: 3.9,
  })
  const supports = [bridging(anchor, back, 0.26 + s.mass * 0.15)]
  const parts: Plan['parts'] = []
  for (const r of image.slice(1, 3)) {
    const direction = c.worldDirection(r)
    const [px, py] = c.point(r.centroid[0], r.centroid[1], 0)
    const near: Vec = [px, py, 0.1]
    const junction: Vec = [
      (px + back[0]) * 0.5 + 0.23 * Math.cos(direction),
      (py + back[1]) * 0.5 + 0.23 * Math.sin(direction),
      back[2] - 0.18,
    ]
    supports.push(bridging(near, junction, 0.16 + s.cohesion * 0.12))
    parts.push(
      growth(junction, back, 0.26, 0.055, 2 + Math.floor(s.complexity * 2), c.paint('fiber', [], 0)),
    )
  }
  const recesses = pockets(c)
  const cut = (recesses.length ? recesses : [fallbackPocket(c)])
    .slice(0, 1 + Math.floor(s.complexity * 2))
    .map((p) => pocketCut(p, 0.7, -0.4, 0.63 + s.mass * 0.35))
  const foldingMembrane = delamination(
    [back[0] - 0.19, back[1], back[2] - 0.21],
    [anchor[0] + 0.62, anchor[1] + 0.9, -0.25],
    -0.35 + c.bias,
    1.08 + s.complexity * 0.3,
    c.paint('skin', [], 0),
  )
  parts.push(foldingMembrane)
  if (s.complexity > 0.39) {
    const seed = solid({
      center: [back[0] + 0.25, back[1] + 0.39, back[2] - 0.26],
      radii: [0.23, 0.36, 0.32],
      direction: c.bias,
      exponent: 2.2,
    })
    const cover = solid({
      center: [back[0] + 0.25, back[1] + 0.42, back[2] - 0.26],
      radii: [0.32, 0.44, 0.42],
      direction: c.bias,
      exponent: 2.3,
    })
    const resolution = c.compact ? 28 : 38
    parts.push(surfaceNets(seed, c.paint('alloy', [], 0), resolution, 'wax', [3.2, 3.2, 2.9]).part)
    parts.push(
      surfaceNets(
        cover,
        c.paint('inclusion', [main.id], 0.14),
        resolution,
        'inclusion',
        [3.2, 3.2, 2.9],
      ).part,
    )
  }
  const field = carving(accretion([face, spine, ...supports], 0.15 + s.cohesion * 0.19), cut)
  const source = c.paint(
    'chalk',
    image.map((r) => r.id),
    1,
  )
  return {
    field,
    behavior: 'chalk',
    parts,
    half: [4.3, 4.3, 3.2],
    paint: (x, y, z) => {
      const color = source(x, y, z)
      color[5] *= clamp((z + 0.12) * 2.42)
      return color
    },
  }
}
