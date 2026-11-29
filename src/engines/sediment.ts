import { clamp } from '../analysis/features'
import { regionCell } from '../analysis/regions'
import { surfaceColor, surfaceMaterial } from '../rendering/materials'
import { field, photoCoordinates, projector, random, sampleColor, scaleDepth, Surface } from './geometry'
import type { Engine } from './types'

export const sediment: Engine = {
  name: 'Sediment',
  description: 'Depth settles into layered, eroded strata.',
  generate(f, design, analysis) {
    const {density, integrity, structure} = design.parameters
    const stride = density < .25 ? 3 : density < .54 ? 2 : 1
    const cols = Math.floor((f.width - 2) / stride) + 1
    const rows = Math.floor((f.height - 2) / stride) + 1
    const bands = 8 + Math.round(density * 9 + structure * 14)
    const rng = random(design.seed)
    const widths = Array.from({length: bands}, () => .7 + rng() * .65)
    const total = widths.reduce((sum, v) => sum + v, 0)
    let cursor = 0
    const cuts = widths.map(width => cursor += width / total)
    const shifts = widths.map(() => (rng() - .5) * (.035 + structure * .15) * (1.08 - integrity * .5))
    const tags = new Int16Array(cols * rows).fill(-1)
    const point = projector(f)
    const depth = scaleDepth(design)
    const surface = new Surface()
    const photoIndex = (x: number, y: number) => Math.min(f.height - 1, y * stride) * f.width + Math.min(f.width - 1, x * stride)
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = photoIndex(x, y)
        const patch = field(design.seed, x * stride / 18, y * stride / 15)
        const v = y / rows
        const u = x / cols
        const trim = Math.abs(u - .5) * .24 + patch * .045
        if (f.foreground[i] < .065 + (1 - integrity) * .26 + patch * .09 || v > 1.06 - trim) continue
        const region = analysis?.regions[analysis.labels[regionCell(analysis,u,v)]]
        const slope = region ? (u-region.centroid[0])*Math.sin(region.direction)*(.14+.16*structure) : 0
        const level = clamp(v * .54 + slope + f.depth[i] * .46 + (patch - .5) * (.025 + structure * .072))
        const band = cuts.findIndex(cut => level <= cut)
        tags[y * cols + x] = band < 0 ? bands - 1 : band
      }
    }
    const vertices = new Map<number, number>()
    function vertex(x: number, y: number, band: number, side: number) {
      const key = (((band * 2 + side) * (rows + 1) + y) * (cols + 1)) + x
      const prior = vertices.get(key)
      if (prior !== undefined) return prior
      const i = photoIndex(x, y)
      const t = band / (bands - 1)
      const wave = Math.sin(x / cols * 5.5 + t * 3.1) * (.032 + structure * .115)
      const gap = (.125 + structure * .53) * t
      const tilt = (t * .72 - .29) * (1 - integrity) * (1.4 + structure)
      const thickness = (.039 + widths[band] * .033 + structure * .045) * (1.2 - f.luminance[i] * .32)
      const position = point(Math.min(f.width - 1, x * stride), Math.min(f.height - 1, y * stride), ((f.depth[i] - .62) * (.42 + integrity * .48) + gap + wave - .19) * depth -
        side * thickness)
      position[0] = position[0] * (1 + Math.sin(t * 3.8) * .13 * structure) + shifts[band] * 2 + tilt
      position[1] += t * (.14 - structure * .54) + wave * .75 - side * thickness * .24
      const grain = field(design.seed + 72, x * .64, y * .55)
      const gain = side ? .62 + grain * .22 : .95 + grain * .18 + f.texture[i] * .21
      const index = surface.vertex(position, surfaceColor(design.material, sampleColor(f, i, gain, side ? .012 : .032)), photoCoordinates(f, i % f.width, Math.floor(i / f.width), side ? .19 : .90))
      vertices.set(key, index)
      return index
    }
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows ? tags[y * cols + x] : -1
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const band = at(x, y)
        if (band < 0) continue
        const a = vertex(x, y, band, 0), b = vertex(x, y + 1, band, 0)
        const c = vertex(x + 1, y + 1, band, 0), d = vertex(x + 1, y, band, 0)
        const e = vertex(x, y, band, 1), g = vertex(x, y + 1, band, 1)
        const h = vertex(x + 1, y + 1, band, 1), j = vertex(x + 1, y, band, 1)
        surface.quad(a, b, c, d)
        surface.quad(j, h, g, e)
        if (at(x - 1, y) !== band) surface.quad(e, g, b, a)
        if (at(x + 1, y) !== band) surface.quad(d, c, h, j)
        if (at(x, y - 1) !== band) surface.quad(a, d, j, e)
        if (at(x, y + 1) !== band) surface.quad(g, h, c, b)
      }
    }
    return surface.finish(surfaceMaterial(design.material))
  },
}
