import { clamp } from '../analysis/features'
import { surfaceColor, surfaceMaterial } from '../rendering/materials'
import { field, mix, photoCoordinates, random, sampleColor, Surface } from './geometry'
import type { Engine } from './types'
import { depthAt, imageCell, imageFocus } from './volume'

const circle = 2 * Math.PI

export const effigy: Engine = {
  name: 'Effigy',
  description: 'An oblique, hollow form folded around a single aperture.',
  generate(f, design) {
    const {depth, integrity, density, structure} = design.parameters
    const focus = imageFocus(f)
    const rng = random(design.seed)
    const phase = (rng() - .5) * 2.1
    const lean = (rng() - .5) * (.46 + structure * .63) + (focus.u - .45) * .93
    const knot = rng()
    const rings = 82 + Math.round(density * 62)
    const sections = 40 + Math.round(density * 46)
    const width = 1.62 + knot * .48
    const thickness = .43 + depth * .94
    const surface = new Surface()
    const cropU = clamp(focus.u, .39, .61)
    const cropV = clamp(focus.v, .39, .61)
    const aspect = 4.85 / 5.05
    const cropWidth = Math.min(.89, .89 * aspect / f.aspect)
    const cropHeight = cropWidth * f.aspect / aspect
    const tilt = .14 + lean * .23
    const cosTilt = Math.cos(tilt)
    const sinTilt = Math.sin(tilt)

    for (let ring = 0; ring < rings; ring++) {
      const angle = ring * circle / rings
      const x = Math.cos(angle)
      const y = Math.sin(angle)
      const top = Math.max(0, y)
      const base = Math.max(0, -y)
      const localDepth = depthAt(f, cropU + x * cropWidth * .44, cropV - y * cropHeight * .44)
      const crest = Math.exp((Math.cos(angle - .99 - phase * .22) - 1) * 8)
      const variation = (.14 + structure * .22) * Math.sin(angle * 2 + phase)
        + .10 * Math.cos(angle * 3 - phase * .65) + .048 * Math.sin(angle * 5 + phase * .6)
      const outerX = x * width * (1 + variation + integrity * (localDepth - focus.relief) * .3)
        + y * (lean + .35) + base ** 3 * .23 - top ** 3 * .28
      const outerY = y * (2.03 + .40 * crest + .27 * base + variation * .8) - .10 * x
      const innerWidth = (.39 + .18 * knot) * (1 - .36 * y)
      const innerX = (.13 + lean * .37) + x * innerWidth + y * (.38 + lean * .37)
      const innerY = .32 + y * (.83 + .26 * knot) - x * .15
      const fold = y * (.25 + structure * .50) + .37 * Math.sin(angle * 2 + phase) - .19 * x
      const band = thickness * (1 + .25 * base - .34 * crest + .13 * Math.cos(angle + phase))

      for (let section = 0; section < sections; section++) {
        const around = section * circle / sections
        const rim = Math.cos(around)
        const face = Math.sin(around)
        const t = .5 + .5 * rim
        const bend = face * Math.sin(angle + phase * .6) * (.12 + structure * .16)
        const px = mix(innerX, outerX, t) + bend
        const py = mix(innerY, outerY, t) - bend * .41
        const u = clamp(cropU + px / 4.85 * cropWidth)
        const v = clamp(cropV - py / 5.05 * cropHeight)
        const relief = depthAt(f, u, v) - focus.relief
        const worn = field(design.seed + 64, px * 1.9, py * 2.2 + face * .27) - .5
        const front = Math.max(0, face)
        const pz = fold * (.71 + .36 * t) + face * band * (1 + worn * .09)
          + (relief * (.29 + integrity * .52) + worn * (.04 + structure * .12)) * (.38 + .62 * front)
        const point: [number, number, number] = [px * cosTilt - py * sinTilt, px * sinTilt + py * cosTilt, pz]
        const wrap = face * band * (1 - front) ** 1.5
        const photoU = clamp(u + wrap * .68 * cropWidth / 4.85)
        const photoV = clamp(v + wrap * .26 * cropHeight / 5.05)
        const i = imageCell(f, photoU, photoV)
        const rgb = sampleColor(f, i, .82 + .23 * front + worn * .12, .029)
        const photo = photoCoordinates(f, photoU * (f.width - 1), photoV * (f.height - 1), .19 + front ** .65 * .79)
        surface.vertex(point, surfaceColor(design.material, rgb), photo)
      }
    }
    for (let ring = 0; ring < rings; ring++) {
      const next = (ring + 1) % rings
      for (let section = 0; section < sections; section++) {
        const seam = (section + 1) % sections
        surface.quad(
          ring * sections + section, next * sections + section,
          next * sections + seam, ring * sections + seam,
        )
      }
    }
    return surface.finish(surfaceMaterial(design.material))
  },
}
