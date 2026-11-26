import { clamp } from '../analysis/features'
import { pointMaterial } from '../rendering/materials'
import { field, projector, random, sampleColor, scaleDepth, Specks } from './geometry'
import type { Engine } from './types'

export const apparition: Engine = {
  name: 'Apparition',
  description: 'Translucent matter gathers around internal voids.',
  generate(f, design) {
    const {density, integrity, structure} = design.parameters
    const point = projector(f)
    const rng = random(design.seed)
    const splats = new Specks()
    const depth = scaleDepth(design)
    const strata = 3 + Math.round(density * 4)
    for (let layer = 0; layer < strata; layer++) {
      for (let y = 0; y < f.height; y += 2) {
        for (let x = 0; x < f.width; x += 2) {
          const i = y * f.width + x
          const patch = field(design.seed + layer * 752, x / 15, y / 18)
          const mass = (.22 + (1 - f.luminance[i]) * .5 + f.contrast[i] * .3) *
            (.18 + f.foreground[i] * .82 + f.edge[i] * .30) * clamp((patch - .22 - structure * .16) * 2.1)
          if (rng() > mass * (.55 + density)) continue
          const offset = (layer / (strata - 1) - .5) * (.47 + structure * 1.03) * (1.1 - integrity * .56)
          const z = (f.depth[i] - .55 + offset * (.64 + f.depth[i] * .48)) * depth
          const p = point(x + (rng() - .5) * 2.6, y + (rng() - .5) * 2.6, z)
          p[0] += offset * (patch - .3) * .53
          p[1] += offset * (1 - f.luminance[i]) * .29
          const size = (.04 + rng() * .085 + (1 - mass) * .037) * (1 + structure * .47)
          splats.add(p, sampleColor(f, i, .97 + mass * .4, .035), size, clamp(.17 + mass * .68))
        }
      }
    }
    return splats.finish(pointMaterial(design.material, true))
  },
}
