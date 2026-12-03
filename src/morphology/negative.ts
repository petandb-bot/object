import { maskedOpening } from '../spatial/geometry'
import { spatialMatter } from '../spatial/layout'
import { profiles } from './behavior'
import { pockets, pocketCut, type Composition } from './composition'
import { extrudeMask, maskDistance } from './masks'
import { accretion, carving, folding, solid } from './operators'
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
  const fields = selected.map((p, i) => {
    const center: Vec = [
      p.center[0] * (1.05 + (1 - s.cohesion) * 0.28),
      p.center[1],
      p.center[2] + (rng() - 0.5) * 0.8 - i * 0.12,
    ]
    const thickness = (0.31 + s.mass * 0.63 + (i === 0 ? 0.14 : 0)) * profile.thickness
    if (!p.cells)
      return solid({
        center,
        radii: [p.radii[0] * 1.3 + 0.1, p.radii[1] * 1.24 + 0.1, thickness],
        direction: p.direction + c.bias,
        exponent: profile.exponent,
      })
    const mask = maskDistance(c.map, `void:${p.cells[0]}`, p.cells, c.width, c.height)
    return extrudeMask(mask, {
      origin: p.center,
      center,
      scale: 1.04,
      offset: 0.05 + s.mass * 0.1,
      bevel: Math.min(thickness * 0.35, profile.bevel),
      angle: c.bias * 0.31,
      section(x, y, d) {
        const relief = c.depthAt(x, y)
        const angle = x * Math.cos(p.direction) + y * Math.sin(p.direction)
        return [
          (relief - 0.4) * (0.16 + s.memory * 0.36) +
            Math.sin(angle * 2 + c.materialPhase) * profile.sag,
          thickness * (0.7 + relief * 0.48) + Math.max(0, -d) * 0.16,
        ]
      },
    })
  })
  const shelter = selected[0]
  const cuts = selected.slice(0, 1 + Math.floor(s.complexity * 2)).map((p, i) => {
    const opening: Vec = [
      p.center[0] + Math.cos(p.direction) * p.radii[0] * 0.23,
      p.center[1] + Math.sin(p.direction) * p.radii[0] * 0.23,
      i === 0 ? 0.1 : -0.27,
    ]
    const through = i === 0 && (s.complexity > 0.42 || p.score > 2.8)
    const depth = through ? 0.78 + s.mass * 0.8 : 0.35 + s.mass * 0.35
    return (
      maskedOpening(c, p, opening, (0.24 + s.complexity * 0.17) * spatialMatter[kind].opening, depth) ??
      pocketCut({ ...p, center: opening }, 0.34 + s.complexity * 0.16, opening[2], depth)
    )
  })
  return {
    field: carving(
      folding(
        accretion(fields, profile.seam + s.cohesion * 0.24),
        0.11 + profile.fold * 0.42,
        shelter.direction,
      ),
      cuts,
    ),
    behavior: kind,
    paint: c.paint(
      kind,
      selected.map((p) => p.region),
      0.47,
      cuts[0],
    ),
    parts: [],
    half: [4.0, 4.0, 2.65],
  }
}
