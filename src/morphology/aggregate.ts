import { behavior } from './behavior'
import { delamination, growth, pockets, pocketCut, type Composition } from './composition'
import { accretion, bridging, carving, erosion, solid, suspension } from './operators'
import type { Plan } from './plan'
import { PartBuilder } from './surface'

export function aggregate(c: Composition): Plan {
  const { settings: s, rng } = c
  const count = 3 + Math.floor(s.complexity * 2 + rng() * 2.5)
  const primary = c.structural[0]
  const members = c.structural.slice(0, count)
  const kind = primary.elongation > 2.9 || primary.edge > 0.24 ? 'alloy' : 'chalk'
  const mat = behavior[kind]
  const cores = members.map((r, i) => {
    const body = c.body(
      r,
      i === 0 ? kind : 'wax',
      1.0 + s.cohesion * 0.13,
      s.mass * (i === 0 ? 1 : 0.66),
    )
    const shift = (1 - s.cohesion) * (0.48 + s.complexity * 0.36)
    return suspension(body, [
      body.center[0] * shift,
      body.center[1] * shift,
      (rng() - 0.5) * (0.36 + s.complexity * 0.7),
    ])
  })
  const masses = cores.map(solid)
  const parts: Plan['parts'] = []
  const links = members
    .flatMap((left, a) =>
      members.slice(a + 1).map((right, i) => ({
        a,
        b: a + i + 1,
        link: c.strongestLink(left.id, right.id),
      })),
    )
    .filter((item) => item.link)
    .sort((a, b) => b.link!.affinity - a.link!.affinity)
  const seam = links.find((item) => item.link!.affinity > 0.19)
  if (seam) {
    const left = cores[seam.a].center,
      right = cores[seam.b].center
    if (s.cohesion > 0.48) masses.push(bridging(left, right, 0.13 + s.mass * 0.17))
    else
      parts.push(
        growth(left, right, -0.25, 0.062, 2 + Math.floor(s.complexity * 3), c.paint('fiber', [], 0)),
      )
  }
  const satellite = cores.at(-1)!
  if (cores.length > 2 && s.complexity > 0.23) {
    const anchor = cores[0].center
    parts.push(
      delamination(
        [anchor[0], anchor[1] + 0.16, anchor[2] + 0.26],
        [satellite.center[0], satellite.center[1], satellite.center[2] + 0.37],
        0.34 + c.bias,
        0.82,
        c.paint('skin', [members.at(-1)!.id], 0.71),
      ),
    )
    const dust = new PartBuilder()
    const paint = c.paint('chalk', [members.at(-1)!.id], 0.18)
    for (let n = 0; n < 42 + Math.round(s.complexity * 70); n++) {
      const [x, y, z] = satellite.center
      const px = x + (rng() - 0.5) * satellite.radii[0] * 1.8
      const py = y + (rng() - 0.58) * satellite.radii[1] * 2.0
      const pz = z + satellite.radii[2] * (0.86 + rng() * 0.43)
      dust.point(px, py, pz, paint(px, py, pz))
    }
    parts.push(dust.finish('chalk', 'points'))
  }
  const cuts = pockets(c)
    .slice(0, s.complexity > 0.36 ? 1 + Math.floor(rng() * 2) : 1)
    .map((p) => pocketCut(p, 0.46 + s.complexity * 0.36, 0.78, 1.5))
  const mass = accretion(masses, mat.seam + s.cohesion * 0.35)
  return {
    field: carving(erosion(mass, mat.erosion * s.complexity, c.bias), cuts),
    behavior: kind,
    paint: c.paint(
      kind,
      members.slice(0, 2).map((r) => r.id),
    ),
    parts,
    half: [4.5, 4.5, 2.9],
  }
}
