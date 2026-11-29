import { clamp } from '../analysis/features'
import { surfaceColor, surfaceMaterial } from '../rendering/materials'
import { field, mix, photoCoordinates, projector, sampleColor, Surface } from './geometry'
import type { Engine } from './types'
import { appendVolume, depthAt, imageCell, imageFocus } from './volume'

export const cast: Engine = {
  name: 'Cast',
  description: 'A rounded, solid mass shaped by the photograph’s relief.',
  generate(f, design) {
    const {depth, integrity, density, structure} = design.parameters
    const focus = imageFocus(f)
    const u0 = mix(.5, focus.u, .85)
    const v0 = mix(.5, focus.v, .72)
    const sides = 62 + Math.round(density * 90)
    const thickness = .55 + depth * 1.12
    const point = projector(f)
    const surface = new Surface()
    const radii = Array.from({length:sides}, (_, side) => {
      const angle = side * Math.PI * 2 / sides
      const dx = Math.cos(angle)
      const dy = -Math.sin(angle)
      const xLimit = Math.abs(dx) < 1e-5 ? Infinity : ((dx > 0 ? .982 : .018) - u0) / dx
      const yLimit = Math.abs(dy) < 1e-5 ? Infinity : ((dy > 0 ? .982 : .018) - v0) / dy
      const limit = Math.min(xLimit, yLimit)
      let rim = limit * .58
      for (let i = 8; i <= 24; i++) {
        const r = limit * i / 24
        const index = imageCell(f, u0 + dx * r, v0 + dy * r)
        if (f.foreground[index] > .33 + structure * .17) rim = r
      }
      const erosion = field(design.seed, dx * 2.8, dy * 2.8) - .5
      return mix(limit * .84, rim, integrity * .78) * (.92 + erosion * (.16 + structure * .4))
    })
    const contour = radii.map((r, i) =>
      (r * 2 + radii[(i + sides - 2) % sides] + radii[(i + sides - 1) % sides] +
        radii[(i + 1) % sides] + radii[(i + 2) % sides]) / 6)
    appendVolume(surface, 36 + Math.round(density * 50), sides, (angle, radius, front, segment) => {
      const r = contour[segment] * radius
      const u = clamp(u0 + Math.cos(angle) * r)
      const v = clamp(v0 - Math.sin(angle) * r)
      const i = imageCell(f, u, v)
      const grain = field(design.seed + 1, u * 14, v * 16) - .5
      const relief = depthAt(f, u, v) - focus.relief
      const crest = Math.max(0, front)
      const back = Math.max(0, -front)
      const z = front * thickness * (1 + relief * .24) + relief * (.19 + integrity * .36 + crest * depth * .69) +
        grain * (.025 + structure * .12) * (1 + back)
      const p = point(u * (f.width - 1) - .08 * back * f.width * structure, v * (f.height - 1), z)
      const color = sampleColor(f, i, .79 + crest * .23 + grain * .15, .031 + back * .024)
      return [p, surfaceColor(design.material, color), photoCoordinates(f, u * (f.width - 1), v * (f.height - 1), .12 + crest ** .67 * .81)]
    })
    return surface.finish(surfaceMaterial(design.material))
  },
}
