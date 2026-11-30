import { profiles } from './behavior'
import { delamination, pockets, pocketCut, type Composition } from './composition'
import { accretion, bridging, carving, solid, suspension } from './operators'
import type { Plan } from './plan'
import { PartBuilder, surfaceNets } from './surface'
import type { Behavior } from './types'

export function aggregate(c: Composition): Plan {
  const { settings: s, rng } = c
  const count = 2 + Math.floor(s.complexity * 3 + rng() * 3)
  const primary = c.structural[0]
  const members = c.structural.slice(0, count)
  const kind = c.matter(primary.elongation > 2.9 || primary.edge > 0.24 ? 'alloy' : 'chalk')
  const profile = profiles[kind]
  const separated = rng() > 0.42
  const axial = kind === 'fiber'
  const axis = c.worldDirection(primary) + c.bias * 0.32
  const spread = [Math.cos(axis), Math.sin(axis)]
  const cores = members.map((region, i) => {
    const target = c.body(region, kind, 1, s.mass * (i === 0 ? 1 : 0.66))
    const link = c.linkBetween(primary.id, region.id)
    const gap =
      i === 0 ? 0 : (1 - s.cohesion) * 0.62 + (separated ? (1 - (link?.affinity ?? 0)) * 0.75 : 0.12)
    const stagger = i === 0 ? 0 : (separated ? 0.38 : 0.15) * (i % 2 === 0 ? -1 : 1)
    const stretch = axial ? (i === 0 ? -0.34 : 0.66 + i * 0.15) : 0
    return suspension(target, [
      target.center[0] * gap + stretch * spread[0],
      target.center[1] * gap + stagger + stretch * spread[1],
      (rng() - 0.5) * (0.63 + s.complexity) + stagger,
    ])
  })
  const scales = members.map((_, i) => {
    if (axial) return i === 0 ? 0.7 : 0.56
    return i === 0 ? 1 : separated ? 0.72 + 0.2 * rng() : 0.9
  })
  const anchors = members.map((region, i) => c.anchor(region, cores[i], scales[i]))
  const parts: Plan['parts'] = []
  const masses = members.map((region, i) =>
    c.contour(region, cores[i], kind, scales[i], i === 0 ? 0.06 : 0),
  )
  const links = members
    .flatMap((left, a) =>
      members.slice(a + 1).map((right, i) => ({
        a,
        b: a + i + 1,
        edge: c.linkBetween(left.id, right.id),
      })),
    )
    .filter((link) => link.edge)
    .sort((a, b) => b.edge!.affinity - a.edge!.affinity)
  const primaryLinks = axial ? links.filter((link) => link.a === 0) : []
  const spanScore = (link: (typeof links)[number]) => {
    const span = Math.hypot(...anchors[link.b].map((coordinate, axis) => coordinate - anchors[link.a][axis]))
    return span * (0.35 + (link.edge?.affinity ?? 0))
  }
  primaryLinks.sort((a, b) => spanScore(b) - spanScore(a))
  const join = (axial ? primaryLinks[0] : links.find((link) => link.edge!.affinity > 0.16)) ?? links[0]
  if (join) {
    const left = anchors[join.a],
      right = anchors[join.b]
    const tension = profile.morphology.tension
    if (kind === 'fiber') {
      parts.push(...c.branching(members[join.a], left, right, 0.51))
    } else if (kind === 'skin' || (s.complexity > 0.29 && (separated || s.complexity > 0.5))) {
      const support: Behavior = kind === 'skin' ? 'alloy' : 'skin'
      parts.push(
        delamination(
          left,
          right,
          (1 - tension) * 0.48 + c.bias * 0.36,
          0.45 + s.cohesion * 0.8,
          c.paint('skin', [members[join.a].id, members[join.b].id], 0.72),
          tension,
        ),
      )
      if (support === 'alloy') {
        const region = members[join.a]
        const core = c.body(region, support, 1, s.mass * 0.45)
        const local = c.contour(region, { ...core, center: cores[join.a].center }, support, 0.88, -0.08)
        parts.push(
          surfaceNets(
            local,
            c.paint(support, [region.id], 0.09),
            c.compact ? 25 : 34,
            support,
            [4.1, 4.1, 2.6],
          ).part,
        )
      }
    } else if (s.cohesion < 0.45) {
      parts.push(...c.branching(members[join.a], left, right))
    } else masses.push(bridging(left, right, 0.115 + s.mass * 0.15))
  }

  if (kind === 'wax' && members.length > 1) {
    const secondary = members.at(-1)!
    const host = cores.at(-1)!
    const support = c.body(secondary, 'alloy', 1, s.mass * 0.25)
    const hardCore = c.contour(
      secondary,
      { ...support, center: [host.center[0], host.center[1], host.center[2] - 0.36] },
      'alloy',
      0.88,
      -0.07,
    )
    parts.push(
      surfaceNets(
        hardCore,
        c.paint('alloy', [secondary.id], 0.08),
        c.compact ? 25 : 34,
        'alloy',
        [4.5, 4.5, 2.7],
      ).part,
    )
  }

  const cuts = pockets(c)
    .slice(0, Math.floor(s.complexity * 3 + rng()))
    .map((p) => pocketCut(p, 0.34 + s.complexity * 0.32, 0.48, 1.23))
  const seam = profile.morphology.seam + s.cohesion * (axial ? 0.1 : separated ? 0.13 : 0.29)
  const field = carving(accretion(masses, seam), cuts)
  if (kind === 'chalk' && s.complexity > 0.56 && cuts.length && members.length > 1) {
    const edge = pockets(c)[0]
    const dust = new PartBuilder()
    const paint = c.paint('chalk', [edge.region], 0.16)
    for (let i = 0; i < 54; i++) {
      const [x, y, z] = edge.center
      const px = x + (rng() - 0.5) * edge.radii[0] * 2,
        py = y + (rng() - 0.5) * edge.radii[1] * 2,
        pz = z + 0.36 + rng() * 0.37
      if (Math.abs(field(px, py, pz)) < 0.2) dust.point(px, py, pz, paint(px, py, pz))
    }
    parts.push(dust.finish('chalk', 'points'))
  }
  return {
    field,
    behavior: kind,
    paint: c.paint(
      kind,
      members.slice(0, 2).map((r) => r.id),
      0.84,
      cuts[0],
    ),
    parts,
    half: [4.5, 4.5, 3.05],
  }
}
