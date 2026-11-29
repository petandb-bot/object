import { surfaceColor, surfaceMaterial } from '../rendering/materials'
import { field, photoCoordinates, projector, sampleColor, scaleDepth, Surface, variation } from './geometry'
import type { Engine } from './types'

export const fracture: Engine = {
  name: 'Fracture',
  description: 'Fault lines break the image into solid shards.',
  generate(f, design) {
    const {density, integrity, structure} = design.parameters
    const stride = density > .74 ? 1 : 2
    const span = 8 + (1 - density) * 16 + structure * 10
    const depth = scaleDepth(design)
    const point = projector(f)
    const surface = new Surface()
    const cols = Math.floor((f.width - 2) / stride) + 1
    const rows = Math.floor((f.height - 2) / stride) + 1
    const tags = new Int32Array(cols * rows).fill(-1)
    const info = new Map<number, {x: number; y: number; shift: number; tilt: number}>()
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const px = x * stride, py = y * stride
        const i = py * f.width + px
        if (f.gradient[i] > .43 + integrity * .48 || f.foreground[i] < .028 + (1 - integrity) * .28) continue
        if (f.texture[i] * structure > .59 && f.edge[i] > .53) continue
        const col = Math.floor(px / span), row = Math.floor(py / span)
        const bearing = field(design.seed + 4, px * .22, py * .22) - .5
        let best = Infinity
        let selected = -1
        for (let ky = Math.max(0, row - 1); ky <= row + 1; ky++) {
          for (let kx = Math.max(0, col - 1); kx <= col + 1; kx++) {
            const id = ky * 1000 + kx
            let center = info.get(id)
            if (!center) {
              center = {
                x: (kx + variation(design.seed, kx, ky) * .88) * span,
                y: (ky + variation(design.seed + 1, kx, ky) * .88) * span,
                shift: variation(design.seed + 2, kx, ky) - .5,
                tilt: variation(design.seed + 3, kx, ky) - .5,
              }
              info.set(id, center)
            }
            const distance = Math.hypot(px - center.x + bearing * f.edge[i] * 4, py - center.y)
            if (distance >= best) continue
            best = distance
            selected = id
          }
        }
        tags[y * cols + x] = selected
      }
    }
    function vertex(x: number, y: number, id: number, back: boolean) {
      const center = info.get(id)!
      const pull = .025 + structure * (1 - integrity * .7) * .23
      const px = Math.min(f.width - 1, x * stride), py = Math.min(f.height - 1, y * stride)
      const i = py * f.width + px
      const newX = px + (center.x - px) * pull + center.tilt * structure * 5
      const newY = py + (center.y - py) * pull + center.shift * structure * 4
      const z = (f.depth[i] - .55) * depth + center.shift * (.15 + structure * (1.15 - integrity * .5)) +
        (px - center.x) / span * center.tilt * (.35 + structure) - Number(back) * (.048 + structure * .095)
      return surface.vertex(point(newX, newY, z), surfaceColor(design.material, sampleColor(f, i, back ? .58 : 1.07)), photoCoordinates(f, px, py, back ? .19 : .90))
    }
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows ? tags[y * cols + x] : -1
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const id = at(x, y)
        if (id < 0) continue
        const a = vertex(x, y, id, false), b = vertex(x, y + 1, id, false)
        const c = vertex(x + 1, y + 1, id, false), d = vertex(x + 1, y, id, false)
        const e = vertex(x, y, id, true), g = vertex(x, y + 1, id, true)
        const h = vertex(x + 1, y + 1, id, true), j = vertex(x + 1, y, id, true)
        surface.quad(a, b, c, d)
        surface.quad(j, h, g, e)
        if (at(x - 1, y) !== id) surface.quad(e, g, b, a)
        if (at(x + 1, y) !== id) surface.quad(d, c, h, j)
        if (at(x, y - 1) !== id) surface.quad(a, d, j, e)
        if (at(x, y + 1) !== id) surface.quad(g, h, c, b)
      }
    }
    return surface.finish(surfaceMaterial(design.material, true))
  },
}
