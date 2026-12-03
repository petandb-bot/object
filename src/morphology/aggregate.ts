import { attachment, span } from '../spatial/geometry'
import { spatialMatter } from '../spatial/layout'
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
    const weight = c.spatial.nodes[region.id].weight / c.spatial.nodes[primary.id].weight
    const target = c.body(
      region,
      kind,
      1,
      s.mass * (i === 0 ? 1.12 : 0.42 + 0.32 * Math.min(1, weight)),
    )
    const [dx, dy, dz] = c.interval(primary, region, kind, separated ? 1.58 : 0.54)
    const stagger = i === 0 ? 0 : (separated ? 0.34 : 0.12) * (i % 2 === 0 ? -1 : 1)
    const stretch = axial ? (i === 0 ? -0.26 : 0.37 + i * 0.13) : 0
    return suspension(target, [
      dx + stretch * spread[0],
      dy + stagger + stretch * spread[1],
      dz + (rng() - 0.5) * (0.49 + s.complexity * 0.55) + stagger,
    ])
  })
  const scales = members.map((region, i) => {
    if (!i) return axial ? 0.79 : 1.05
    const weight = Math.min(1, c.spatial.nodes[region.id].weight / c.spatial.nodes[primary.id].weight)
    return (axial ? 0.53 : separated ? 0.61 : 0.77) + weight * 0.19
  })
  const anchors = members.map((region, i) => c.anchor(region, cores[i], scales[i]))
  const parts: Plan['parts'] = []
  const masses = members.map((region, i) =>
    c.contour(region, cores[i], kind, scales[i], i === 0 ? 0.06 : 0),
  )
  const joins = members
    .flatMap((left, a) =>
      members.slice(a + 1).flatMap((right, index) => {
        const b = a + index + 1
        const relation = c.spatial.between(left.id, right.id)
        if (axial ? a !== 0 : !relation) return []
        const distance = Math.hypot(...anchors[b].map((coordinate, i) => coordinate - anchors[a][i]))
        const reach = distance > 0.45 && distance < 3.2 ? 0.19 : 0
        let gap = 0
        if (axial) {
          const center = span(anchors[a], anchors[b], 0, 0)
          const clearance = Math.min(...masses.map((field) => field(...center)))
          // A fiber bundle can cross open space between regions that never touched in the photograph.
          const lateral = Math.hypot(anchors[b][0] - anchors[a][0], anchors[b][1] - anchors[a][1])
          gap = Math.min(0.72, Math.max(0, clearance) * 2.7) + lateral * 0.84
        }
        const score =
          (relation?.cohesion ?? 0) +
          reach +
          gap +
          (a === 0 ? 0.14 : 0) -
          (relation?.interval ?? 0) * 0.16
        return [{ a, b, relation, score }]
      }),
    )
    .sort((a, b) => b.score - a.score)
  const join = joins[0]
  if (join) {
    const left = attachment(masses[join.a], anchors[join.a], anchors[join.b])
    const right = attachment(masses[join.b], anchors[join.b], anchors[join.a])
    const tension = profile.morphology.tension
    const mechanics = spatialMatter[kind]
    if (kind === 'fiber') {
      parts.push(...c.branching(members[join.a], left, right, 0.29))
    } else if (kind === 'skin' || (s.complexity > 0.29 && (separated || s.complexity > 0.5))) {
      const support: Behavior = kind === 'skin' ? 'alloy' : 'skin'
      parts.push(
        delamination(
          left,
          right,
          (1 - tension) * 0.49 + (join.relation?.interval ?? 0) * 0.32 + c.bias * 0.36,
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
    } else {
      const joint = span(left, right, c.bias * mechanics.bend, -0.19 * mechanics.bend)
      const neck = (0.105 + s.mass * 0.144) * mechanics.join
      masses.push(bridging(left, joint, neck), bridging(joint, right, neck * 0.77))
    }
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
