import { clamp } from '../analysis/features'
import { pointMaterial } from '../rendering/materials'
import { field, projector, random, sampleColor, scaleDepth, Specks } from './geometry'
import type { Engine } from './types'

export const residue: Engine = {
  name: 'Residue',
  description: 'Scattered grains trace the photograph’s contours.',
  generate(f, design) {
    const {density, integrity, structure} = design.parameters
    const point = projector(f)
    const rng = random(design.seed)
    const grains = new Specks()
    for (let y = 0; y < f.height; y++) {
      for (let x = 0; x < f.width; x++) {
        const i = y * f.width + x
        const trace = Math.max(f.edge[i], f.gradient[i], f.contrast[i] * .65)
        const patch = field(design.seed, x / 15, y / 15)
        const keep = clamp((.14 + density * .82) * (.28 + f.foreground[i] * .56 + trace * .68) *
          (.48 + patch * (1.08 + structure)))
        if (rng() > keep) continue
        const hollow = trace < .15 && patch < structure * (1 - integrity) * .53
        if (hollow) continue
        const jitter = (.35 + structure * 2.5) * (1 - integrity * .75)
        const z = (f.depth[i] - .55) * scaleDepth(design) + (rng() - .5) * .25 * jitter
        const size = (.018 + density * .026) * (.45 + rng() * .72 + trace * .85)
        grains.add(point(x + (rng() - .5) * jitter, y + (rng() - .5) * jitter, z),
          sampleColor(f, i, .92 + f.normal[i * 3 + 2] * .21), size, .35 + trace * .62)
      }
    }
    return grains.finish(pointMaterial(design.material))
  },
}
