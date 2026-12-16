import { clamp } from '../analysis/features'
import { variation } from '../analysis/random'
import { maskedOpening } from '../spatial/geometry'
import { spatialMatter } from '../spatial/layout'
import { profiles } from './behavior'
import { pockets, pocketCut, type Composition } from './composition'
import { extrudeMask, maskDistance } from './masks'
import { carving, folding, solid } from './operators'
import { fallbackPocket, type Plan } from './plan'
import type { Vec } from '../engines/types'

export function negative(c: Composition): Plan {
  const { settings: s, rng } = c
  const kind = c.matter('chalk')
  const profile = profiles[kind].morphology
  const gaps = pockets(c)
  const selected = (gaps.length ? gaps : [fallbackPocket(c)]).slice(
    0,
    1 + Math.floor(s.complexity * 3 + rng() * 2),
  )
  const roots: Vec[] = []
  const fields = selected.map((p, i) => {
    const center: Vec = [
      p.center[0] * (1.05 + (1 - s.cohesion) * 0.28),
      p.center[1],
      p.center[2] + (rng() - 0.5) * 0.8 - i * 0.12,
    ]
    const thickness = (0.31 + s.mass * 0.63 + (i === 0 ? 0.14 : 0)) * profile.thickness
    if (!p.cells) {
      roots.push(center)
      return c.register(
        solid({
          center,
          radii: [p.radii[0] * 1.3 + 0.1, p.radii[1] * 1.24 + 0.1, thickness],
          direction: p.direction + c.bias,
          exponent: profile.exponent,
        }),
        c.map.regions[p.region],
        p.center,
        center,
        1,
      )
    }
    const mask = maskDistance(c.map, `void:${p.cells[0]}`, p.cells, c.width, c.height)
    const angle = c.bias * 0.31
    const [ax, ay] = mask.anchor
    const dx = ax - p.center[0],
      dy = ay - p.center[1]
    const mid = (x: number, y: number, relief: number) =>
      (relief - 0.4) * (0.16 + s.memory * 0.36) +
      Math.sin((x * Math.cos(p.direction) + y * Math.sin(p.direction)) * 2 + c.materialPhase) *
        profile.sag
    roots.push([
      center[0] + 1.04 * (dx * Math.cos(angle) - dy * Math.sin(angle)),
      center[1] + 1.04 * (dy * Math.cos(angle) + dx * Math.sin(angle)),
      center[2] + mid(ax, ay, c.depthAt(ax, ay)),
    ])
    const field = extrudeMask(mask, {
      origin: p.center,
      center,
      scale: 1.04,
      offset: 0.05 + s.mass * 0.1,
      bevel: Math.min(thickness * 0.35, profile.bevel),
      angle,
      section(x, y, d) {
        const relief = c.depthAt(x, y)
        return [mid(x, y, relief), thickness * (0.7 + relief * 0.48) + Math.max(0, -d) * 0.16]
      },
    })
    return c.register(field, c.map.regions[p.region], p.center, center, 1.04, angle)
  })
  const shelter = selected[0]
  const cuts = selected.slice(0, 1 + Math.floor(s.complexity * 2)).map((p, i) => {
    // The centroid of a concave gap may lie completely outside its solid.
    const root = roots[i]
    const shift = variation(s.seed, p.region, 79 + i) - 0.5
    const travel = (shift < 0 ? -1 : 1) * (0.18 + Math.abs(shift) * 0.46)
    const opening: Vec = [
      root[0] + Math.cos(p.direction) * p.radii[0] * travel,
      root[1] + Math.sin(p.direction) * p.radii[0] * travel,
      root[2] + (i === 0 ? 0.19 : -0.23) * profile.thickness,
    ]
    const hidden = p.occlusion ?? 0
    const through = i === 0 && (s.complexity > 0.54 || p.score > 2.8) && hidden < 0.38
    const depth = through ? 0.78 + s.mass * 0.8 : 0.3 + s.mass * 0.35 + hidden * 0.19
    const aperture = 0.31 + s.complexity * 0.24 + shift * 0.29
    return (
      maskedOpening(c, p, opening, aperture * spatialMatter[kind].opening, depth) ??
      pocketCut({ ...p, center: opening }, aperture, opening[2], depth)
    )
  })
  const bend = 0.11 + profile.fold * 0.42
  const stock = c.join(fields, profile.seam + s.cohesion * 0.24)
  const root = roots[0]
  const clearance = -fields[0](...root)
  // Keep a local web only where the mouth is wider than the supporting wall.
  // Intersect it with existing material so even a very small sliver stays small.
  const stop = clearance < shelter.radii[1] * 0.65 || clearance < 0.22
  const radius = clamp(clearance * 1.3, 0, 0.24)
  const opening = (x: number, y: number, z: number) => {
    let cut = cuts[0](x, y, z)
    for (let i = 1; i < cuts.length; i++) cut = Math.min(cut, cuts[i](x, y, z))
    return stop ? Math.max(cut, radius - Math.hypot(x - root[0], y - root[1], z - root[2])) : cut
  }
  const anchor: Vec = [
    root[0],
    root[1],
    root[2] +
      bend *
        Math.sin(
          (root[0] * Math.cos(shelter.direction) + root[1] * Math.sin(shelter.direction)) * 1.55,
        ),
  ]
  return {
    field: folding(carving(stock, [opening]), bend, shelter.direction),
    anchor: stop ? anchor : undefined,
    behavior: kind,
    paint: folding(c.paint(kind, [], 0.47, opening, false, fields), bend, shelter.direction),
    parts: [],
    half: [4.0, 4.0, 2.65],
  }
}
