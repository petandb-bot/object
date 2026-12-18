import { maskedOpening } from '../spatial/geometry'
import { profiles } from './behavior'
import { delamination, pockets, pocketCut, type Composition } from './composition'
import { carving, suspension } from './operators'
import { type Plan } from './plan'
import { surfaceNets } from './surface'
import type { Vec } from '../engines/types'

export function remains(c: Composition): Plan {
  const { settings: s, rng } = c
  const primary = c.structural[0]
  const kind = c.matter('chalk')
  const profile = profiles[kind]
  const surviving = [
    primary,
    ...c.structural.slice(1, 1 + Math.floor(s.complexity * 2 + rng() * 1.7)),
  ]
  const core = c.body(primary, kind, 1, s.mass * 0.86 + 0.08)
  const root = c.anchor(primary, core)
  const [x, y, z] = root
  const [a, , d] = core.radii
  const [riseX, riseY] = c.spatial.nodes[primary.id].slope
  const turn = Math.min(0.48, Math.hypot(riseX, riseY) * 4)
  const direction =
    core.direction +
    (rng() - 0.5) * 0.63 +
    Math.sin(Math.atan2(riseY, riseX) - core.direction) * turn
  const zone = c.focus(primary)
  const sign = (zone.x - x) * Math.cos(direction) + (zone.y - y) * Math.sin(direction) > 0 ? 1 : -1
  const dx = Math.cos(direction) * sign,
    dy = Math.sin(direction) * sign
  const main = c.contour(primary, core, kind, 1.03, 0.026)
  let extent = 0.14
  for (let distance = 0.14; distance <= a; distance += 0.07) {
    if (main(x + dx * distance, y + dy * distance, z) > 0) break
    extent = distance
  }
  const breakAt = extent * (0.56 + s.cohesion * 0.3)
  const fracture = (px: number, py: number, pz: number) => {
    const length = (px - x) * dx + (py - y) * dy
    const local = zone.at(px, py)
    const resistance = (c.depthAt(px, py) - primary.depth) * 0.33
    const fault =
      Math.sin((px * dy - py * dx) * 3 + pz * 2) * (0.06 + profile.morphology.erosion * 0.66)
    return (
      breakAt -
      length +
      (pz - z) * 0.21 +
      fault * (0.22 + 0.78 * local) +
      resistance -
      local * extent * profile.morphology.erosion * 1.8
    )
  }
  const cuts = [
    fracture,
    ...pockets(c)
      .slice(0, s.complexity > 0.66 ? 2 : 1)
      .map(
        (p) =>
          maskedOpening(c, p, [p.center[0], p.center[1], -0.48], 0.44, 0.57) ??
          pocketCut(p, 0.4, -0.44, 0.68),
      ),
  ]
  const neighbors = surviving
    .slice(1)
    .sort(
      (a, b) =>
        (c.spatial.between(primary.id, b.id)?.cohesion ?? 0) -
        (c.spatial.between(primary.id, a.id)?.cohesion ?? 0),
    )
  const bodies = neighbors.map((region) =>
    suspension(
      c.body(region, kind, 1, s.mass * 0.43),
      c
        .interval(primary, region, kind, 0.66)
        .map((value, axis) => value + (axis === 2 ? -0.31 : (rng() - 0.5) * 0.16)) as Vec,
    ),
  )
  const forms = [
    main,
    ...neighbors.map((region, i) => c.contour(region, bodies[i], kind, 0.81, 0.026)),
  ]
  const field = carving(c.join(forms, profile.morphology.seam + s.cohesion * 0.14), cuts)
  const end: Vec = [
    x + dx * (breakAt + extent * 0.63),
    y + dy * (breakAt + extent * 0.63),
    z - d * 0.26,
  ]
  const parts: Plan['parts'] = c.branching(primary, [x, y, z - d * 0.17], end)
  const peelStart: Vec = [x + dx * breakAt * 0.37, y + dy * breakAt * 0.37, z + d * 0.12]
  const companion = neighbors[0]
  if (companion && s.complexity > 0.29) {
    const peelEnd = c.anchor(companion, bodies[0], 0.81)
    parts.push(
      delamination(
        peelStart,
        peelEnd,
        0.39 + c.bias,
        0.43 + s.complexity * 0.55,
        c.paint('skin', [], 0.75, fracture, false, forms),
        0.71,
      ),
    )
  }
  if (s.complexity > 0.39) {
    const lamina = c.contour(primary, suspension(core, [0, 0, -0.27]), 'alloy', 0.87, -0.02)
    // The colored layer is bounded by the same break, so it only reads where material was removed.
    const exposed = (px: number, py: number, pz: number) =>
      Math.max(
        lamina(px, py, pz),
        -fracture(px, py, pz) - 0.25,
        fracture(px, py, pz) - 0.17,
        Math.abs(pz - z + d * 0.37) - 0.105,
      )
    parts.push(
      surfaceNets(
        exposed,
        c.paint('alloy', [primary.id], 0.2, fracture, true, [lamina]),
        c.compact ? 29 : 40,
        'alloy',
        [4.2, 4.2, 2.8],
      ).part,
    )
  }
  return {
    field,
    behavior: kind,
    paint: c.paint(kind, [], 0.55, fracture, false, forms),
    parts,
    half: [4.3, 4.3, 2.9],
  }
}
