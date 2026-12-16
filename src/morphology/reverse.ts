import { clamp } from '../analysis/features'
import { maskedOpening, span } from '../spatial/geometry'
import { profiles } from './behavior'
import { delamination, pockets, pocketCut, type Composition } from './composition'
import { bridging, carving, solid } from './operators'
import { fallbackPocket, type Plan } from './plan'
import { surfaceNets } from './surface'
import type { Vec } from '../engines/types'

export function reverse(c: Composition): Plan {
  const { settings: s, rng } = c
  const kind = c.matter('chalk')
  const profile = profiles[kind]
  const image = c.structural.slice(0, 2 + Math.floor(s.memory * 3 + rng() * 2))
  const main = image[0]
  const slabs = image.map((region) => {
    const body = c.body(region, kind, 1, 0.04 + s.mass * 0.29)
    body.center[2] = 0.36 + body.center[2] * (c.map.photo ? 0.51 : 0.27)
    return body
  })
  const face = image.map((region, i) => c.contour(region, slabs[i], kind, 1, i === 0 ? 0.06 : 0))
  const origin = c.anchor(main, slabs[0])
  const zone = c.focus(main)
  const sign = zone.x < origin[0] ? -1 : 1
  const setback = clamp(
    Math.abs(main.depth - c.map.depth[zone.cell]) + (c.map.occlusion?.[zone.cell] ?? 0),
  )
  const back: Vec = [
    origin[0] + sign * (0.29 + Math.abs(c.bias)) + (zone.x - origin[0]) * 0.29,
    origin[1] - 0.24 + (zone.y - origin[1]) * 0.43,
    -0.63 - s.mass * 0.79 - setback * 0.52,
  ]
  const spine = solid({
    center: back,
    radii: [0.35 + s.mass * 0.25, 0.52 + s.mass * 0.24, 0.48 + s.mass * 0.23],
    direction: c.worldDirection(main),
    exponent: 3.5,
  })
  const shoulder: Vec = [
    back[0] - sign * (0.43 + 0.58 * s.complexity),
    back[1] + 0.24 + 0.62 * rng(),
    back[2] - 0.15 - 0.31 * setback,
  ]
  const supports = [
    bridging(origin, back, 0.24 + s.mass * 0.17),
    bridging(back, shoulder, 0.18 + s.cohesion * 0.1),
  ]
  const parts: Plan['parts'] = []
  const secondary = image
    .slice(1, 3)
    .sort(
      (a, b) =>
        (c.linkBetween(main.id, b.id)?.affinity ?? 0) -
        (c.linkBetween(main.id, a.id)?.affinity ?? 0),
    )
  for (const [index, region] of secondary.entries()) {
    const anchor = c.anchor(region, slabs[image.indexOf(region)])
    const link = c.spatial.between(main.id, region.id)
    const joint = span(
      back,
      anchor,
      sign * (0.19 + (link?.interval ?? 0.2) * 0.6),
      -0.2 - index * 0.24,
    )
    supports.push(bridging(anchor, joint, 0.15 + s.cohesion * 0.13), bridging(joint, back, 0.18))
    if (index === 0 || s.complexity > 0.69) {
      const end: Vec = [
        shoulder[0] - sign * (0.27 + index * 0.22),
        shoulder[1] + 0.19 + index * 0.4,
        shoulder[2] - 0.16,
      ]
      parts.push(...c.branching(region, joint, end))
    }
  }
  const recesses = pockets(c)
  const cuts = (recesses.length ? recesses : [fallbackPocket(c)])
    .slice(0, 1 + Math.floor(s.complexity * 2))
    .map(
      (p) =>
        maskedOpening(
          c,
          p,
          [p.center[0], p.center[1], back[2] - 0.36],
          0.54,
          0.53 + s.mass * 0.35,
        ) ?? pocketCut(p, 0.54 + s.complexity * 0.17, back[2] - 0.36, 0.53 + s.mass * 0.35),
    )
  cuts.push(
    solid({
      center: [back[0] + sign * 0.13, back[1] + 0.13, back[2] - 0.35],
      radii: [0.18 + s.complexity * 0.1, 0.25 + s.complexity * 0.12, 0.45],
      direction: c.worldDirection(main) + c.bias,
      exponent: 3,
    }),
  )
  const rim = secondary.length ? c.anchor(secondary[0], slabs[image.indexOf(secondary[0])]) : origin
  parts.push(
    delamination(
      shoulder,
      rim,
      -0.52 - Math.abs(c.bias),
      0.85 + s.complexity * 0.44,
      c.paint('skin', [main.id], 0.14, cuts[0], false, face),
      profile.morphology.tension,
    ),
  )

  if (s.complexity > 0.36) {
    const center: Vec = [back[0] + sign * 0.23, back[1] + 0.37, back[2] - 0.34]
    const enclosure = solid({ center, radii: [0.34, 0.46, 0.42], direction: c.bias, exponent: 2.7 })
    const resolution = c.compact ? 34 : 43
    const bounds: Vec = [4.1, 4.1, 2.9]
    const pigment = (x: number, y: number, z: number) =>
      Math.max(enclosure(x, y, z) + 0.11, Math.abs(y - center[1] + (z - center[2]) * 0.53) - 0.14)
    parts.push(
      {
        ...surfaceNets(
          pigment,
          c.paint('wax', [main.id], 0, undefined, true),
          resolution,
          'wax',
          bounds,
        ).part,
        embedded: true,
      },
      surfaceNets(enclosure, c.paint('inclusion', [main.id], 0.06), resolution, 'inclusion', bounds)
        .part,
    )
  }
  const field = carving(
    c.join([...face, spine, ...supports], profile.morphology.seam + s.cohesion * 0.17),
    cuts,
  )
  const source = c.paint(kind, [], 1, cuts[0], false, face)
  return {
    field,
    behavior: kind,
    parts,
    half: [4.3, 4.3, 3.2],
    paint: (x, y, z) => {
      const color = source(x, y, z)
      color[5] *= clamp((z + 0.29) * 1.86)
      return color
    },
  }
}
