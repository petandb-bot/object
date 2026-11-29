import { surfaceColor, surfaceMaterial } from '../rendering/materials'
import { field, mix, photoCoordinates, projector, sampleColor, scaleDepth, Surface, variation } from './geometry'
import type { Engine } from './types'

export const displacement: Engine = {
  name: 'Displacement',
  description: 'Spatial relationships fold, stretch and invert.',
  generate(f, design) {
    const {density, integrity, structure} = design.parameters
    const stride = density > .65 ? 1 : density > .29 ? 2 : 3
    const cols = Math.floor((f.width - 1) / stride) + 1
    const rows = Math.floor((f.height - 1) / stride) + 1
    const surface = new Surface()
    const point = projector(f)
    const depth = scaleDepth(design)
    const turns = 2.2 + variation(design.seed, 0, 0) * 2.5
    const twist = variation(design.seed, 1, 0) - .5
    const cuts = new Float32Array(cols * rows)
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const u = x / (cols - 1), v = y / (rows - 1)
        const i = (y * f.width + x) * stride
        const d = f.depth[i]
        const patch = field(design.seed, u * turns, v * turns)
        const sign = Math.tanh((patch + f.gradient[i] * .15 - .45) * 8)
        const remapped = mix(d, sign < 0 ? 1 - d : d, Math.abs(sign) * structure * (1 - integrity * .58))
        const angle = Math.PI * (u - .5 + (d - .45) * .29 + (patch - .5) * .22) * (.38 + structure * (1.7 - integrity * .56))
        const p = point(x * stride, y * stride, (remapped ** (.75 + patch * 1.3) - .54) * depth)
        const radius = 1.52 + .59 * patch + .43 * d
        p[0] = mix(p[0], Math.sin(angle) * radius, .38 + structure * .61)
        p[1] += (d - .57) * (u - .5) * structure * 1.7 + Math.sin(angle) * twist * structure
        p[2] += (Math.cos(angle) - .74) * depth * (.18 + structure * .86)
        cuts[y * cols + x] = (1 - patch) * f.gradient[i] + (1 - f.foreground[i]) * .23
        surface.vertex(p, surfaceColor(design.material, sampleColor(f, i, .92 + patch * .34, .032)), photoCoordinates(f, x * stride, y * stride, .91))
      }
    }
    for (let y = 0; y < rows - 1; y++) {
      for (let x = 0; x < cols - 1; x++) {
        const a = y * cols + x, b = a + cols, c = b + 1, d = a + 1
        if (Math.max(cuts[a], cuts[b], cuts[c], cuts[d]) > .31 + integrity * .51 - structure * .12) continue
        surface.quad(a, b, c, d)
      }
    }
    return surface.finish(surfaceMaterial(design.material))
  },
}
