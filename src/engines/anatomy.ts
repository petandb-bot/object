import { clamp } from '../analysis/features'
import { surfaceColor, surfaceMaterial } from '../rendering/materials'
import { photoCoordinates, projector, random, sampleColor, scaleDepth, Surface } from './geometry'
import type { Engine, Vec } from './types'

export const anatomy: Engine = {
  name: 'Anatomy',
  description: 'Contours become a skeleton of connected fibers.',
  generate(f, design) {
    const {density, integrity, structure} = design.parameters
    const point = projector(f)
    const rng = random(design.seed)
    const surface = new Surface()
    const depth = scaleDepth(design)
    const visitation = new Uint8Array(f.depth.length)
    const step = density > .5 ? 3 : 4
    const strength = f.edge.map((edge, i) => Math.max(edge * .8, f.gradient[i] * .8, f.contrast[i] * .56))
    const locate = (x: number, y: number) => Math.round(y) * f.width + Math.round(x)
    for (let y0 = 2; y0 < f.height - 2; y0 += step) {
      for (let x0 = 2; x0 < f.width - 2; x0 += step) {
        let x = x0 + (rng() - .5) * 2, y = y0 + (rng() - .5) * 2
        let i = locate(x, y)
        if (visitation[i] > 0 || rng() > (.13 + density * .67) * (.13 + strength[i] * 1.8 + f.foreground[i] * .13)) continue
        const sign = rng() > .5 ? 1 : -1
        const root = rng()
        const maxLength = 5 + Math.floor((root + structure * .9) * (7 + density * 12))
        const radius = .007 + root * .014 + strength[i] * .013
        let prev: number[] | undefined
        let dx = 0, dy = 0
        for (let s = 0; s < maxLength; s++) {
          i = locate(x, y)
          visitation[i]++
          const sx = f.luminance[i + 1] - f.luminance[i - 1] + .7 * (f.depth[i + 1] - f.depth[i - 1])
          const sy = f.luminance[i + f.width] - f.luminance[i - f.width] + .7 * (f.depth[i + f.width] - f.depth[i - f.width])
          const norm = Math.hypot(sx, sy)
          const direction = s > 0 && sy * dx - sx * dy < 0 ? -1 : 1
          const vx = norm > .002 ? sy / norm * direction : Math.cos(root * 6.28 + s * .23)
          const vy = norm > .002 ? -sx / norm * direction : Math.sin(root * 6.28 + s * .23)
          dx = s === 0 ? vx * sign : dx * .38 + vx * .62
          dy = s === 0 ? vy * sign : dy * .38 + vy * .62
          const z = (f.depth[i] - .52) * depth + Math.sin(s * .22) * root * structure *
            (.28 + (1 - integrity) * 1.18)
          const center = point(x, y, z)
          const width = radius * (.35 + .65 * Math.sin(Math.PI * (s + 1) / (maxLength + 1)))
          const color = surfaceColor(design.material, sampleColor(f, i, 1.13, .040))
          const next: number[] = []
          for (let face = 0; face < 4; face++) {
            const angle = face * Math.PI / 2
            const p: Vec = [center[0] + dy * Math.cos(angle) * width,
              center[1] + dx * Math.cos(angle) * width, center[2] + Math.sin(angle) * width]
            next.push(surface.vertex(p, color, photoCoordinates(f, x, y, .55)))
          }
          if (prev) for (let face = 0; face < 4; face++) {
            const j = (face + 1) % 4
            surface.quad(prev[face], next[face], next[j], prev[j])
          }
          prev = next
          x += dx * (1.45 + structure * .7)
          y += dy * (1.45 + structure * .7)
          if (x < 1 || y < 1 || x >= f.width - 2 || y >= f.height - 2) break
          const nextIndex = locate(clamp(x, 1, f.width - 2), clamp(y, 1, f.height - 2))
          if (s > 2 && (visitation[nextIndex] > 2 || Math.abs(f.depth[i] - f.depth[nextIndex]) > .13 + integrity * .22)) break
        }
      }
    }
    return surface.finish(surfaceMaterial(design.material))
  },
}
