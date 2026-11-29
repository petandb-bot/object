import { Quaternion, Vector3 } from 'three'
import { clamp } from '../analysis/features'
import { surfaceColor, surfaceMaterial } from '../rendering/materials'
import { field, photoCoordinates, random, sampleColor, Surface } from './geometry'
import type { Engine, Vec } from './types'
import { appendVolume, depthAt, imageCell, imageFocus } from './volume'

type Part = 'head' | 'body' | 'limb' | 'joint'
const up = new Vector3(0, 1, 0)
const axisZ = new Vector3(0, 0, 1)

export const effigy: Engine = {
  name: 'Effigy',
  description: 'A carved figure with asymmetric limbs.',
  generate(f, design) {
    const {depth, integrity, density, structure} = design.parameters
    const focus = imageFocus(f)
    const surface = new Surface()
    const rng = random(design.seed)
    const bend = (rng() - .5) * (.34 + structure * .43) + (focus.u - .5) * .62
    const imbalance = (rng() - .5) * (.17 + structure * .57) + (focus.v - .5) * .32
    const breadth = .92 + focus.relief * .28
    const bodyDepth = .68 + depth * .72
    const sides = 24 + Math.round(density * 24)
    const headWidth = .75 + rng() * .19 + structure * .10
    let partIndex = 0

    function part(center: Vec, radii: Vec, crop: [number, number, number, number], type: Part,
      orientation = new Quaternion()) {
      const phase = rng() * 6.28
      const seed = design.seed + partIndex++ * 31
      const quality = type === 'head' ? sides + 20 : type === 'joint' ? Math.round(sides * .65) : sides
      const point = new Vector3()
      const [u0, v0, w, h] = crop
      appendVolume(surface, Math.round(quality * .8), quality, (turn, radius, front) => {
        const x = Math.cos(turn) * radius
        const y = Math.sin(turn) * radius
        const u = clamp(u0 + x * w / 2)
        const v = clamp(v0 - y * h / 2)
        const i = imageCell(f, u, v)
        const facing = Math.max(0, front)
        const relief = depthAt(f, u, v) - focus.relief
        const pattern = field(seed, u * 15 + front * 2, v * 17) - .5
        const ripple = Math.sin(turn * 3 + phase) * radius * (.023 + structure * .060)
        const distortion = 1 + pattern * (.045 + structure * .075) + relief * (.03 + integrity * .16) + ripple
        let px = x * radii[0] * distortion
        const py = y * radii[1] * distortion
        let pz = front * radii[2] * bodyDepth * distortion
        let cut = 0
        if (type === 'head') {
          const eyeA = Math.exp(-(((x + .35) / .26) ** 2 + ((y - .18 - bend * .3) / .15) ** 2))
          const eyeB = Math.exp(-(((x - .30) / .19) ** 2 + ((y - .24 + bend * .3) / .20) ** 2))
          const ridge = Math.exp(-(((x - bend * .25) / .16) ** 2 + ((y + .02) / .44) ** 2))
          const lip = Math.exp(-(((x + bend * .30) / .37) ** 2 + ((y + .34 - x * .15) / .046) ** 2))
          cut = Math.min(1, eyeA + eyeB * .85 + lip * .44) * facing
          px *= 1 - .15 * Math.max(0, -y) + y * imbalance * .12
          pz += facing * (.27 * ridge - .24 * eyeA - .21 * eyeB - .07 * lip + relief * integrity * .16)
        }
        if (type === 'body') {
          px *= 1 + .22 * y - .13 * Math.cos(y * Math.PI)
          pz += facing * (relief * integrity * .24 + Math.cos(y * 14 + phase) * (.018 + structure * .035))
        }
        point.set(px, py, pz).applyQuaternion(orientation)
        const glaze = (type === 'head' ? .29 + facing * .45 : .18 + facing * .54) * (1 - cut * .85)
        const rgb = sampleColor(f, i, (1.06 + pattern * .22) * (1 - cut * .72), .043 * (1 - cut * .87))
        return [
          [center[0] + point.x, center[1] + point.y, center[2] + point.z],
          surfaceColor(design.material, rgb, 1 - cut * .65),
          photoCoordinates(f, u * (f.width - 1), v * (f.height - 1), glaze),
        ]
      })
    }

    function limb(from: Vec, to: Vec, radius: number, u: number, v: number) {
      const direction = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2])
      const length = direction.length()
      const middle: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]
      const rotation = new Quaternion().setFromUnitVectors(up, direction.normalize())
      part(middle, [radius, length * .55, radius * (.78 + rng() * .34)], [u, v, .28, .41], 'limb', rotation)
    }

    part([-.1, .33, -.06], [.78 * breadth, 1.03, .46], [focus.u, focus.v, .9, .92], 'body')
    part([.03, -.56, .04], [.57, .37, .40], [focus.u, .74, .54, .38], 'joint')
    part([bend * .72, 1.21, -.06], [.29, .4, .27], [focus.u, .42, .36, .33], 'joint')
    part([bend * 1.08, 1.94, .02 + imbalance * .4], [headWidth, .86 + rng() * .14, .52],
      [focus.u, focus.v * .71 + .095, .69, .62], 'head', new Quaternion().setFromAxisAngle(axisZ, bend * .86))

    for (const side of [-1, 1]) {
      const offset = side * imbalance
      const u = focus.u + side * .29
      const shoulder: Vec = [side * .66 - .1, .94 + offset * .23, -.10]
      const elbow: Vec = [side * (1.11 + offset * .47), .28 - offset * .85, -.19 + offset * .51]
      const palm: Vec = [side * (1.13 - offset * .32), -.49 + offset * 1.28, .08 + side * bend * .42]
      limb(shoulder, elbow, .235 + offset * .10, u, .40)
      part(elbow, [.176, .187, .17], [u, .48, .22, .22], 'joint')
      limb(elbow, palm, .178 - offset * .09, u, .62)
      part(palm, [.19, .26 + offset * .11, .18], [u, .70, .22, .26], 'limb',
        new Quaternion().setFromAxisAngle(axisZ, side * .35))

      const hip: Vec = [side * .29, -.63, -.03]
      const knee: Vec = [side * (.43 + offset * .5), -1.28 + offset * .26, .26 + offset * .59]
      const ankle: Vec = [side * (.60 - offset * .81), -1.98 + offset * .45, -.13 - offset * .62]
      limb(hip, knee, .28, u, .67)
      part(knee, [.21, .21, .21], [u, .7, .27, .24], 'joint')
      limb(knee, ankle, .20 - offset * .05, u, .81)
      part([ankle[0] + side * .065, ankle[1] - .08, ankle[2] + .14],
        [.25, .19, .43 + offset * .22], [u, .84, .24, .26], 'limb')
    }
    return surface.finish(surfaceMaterial(design.material))
  },
}
