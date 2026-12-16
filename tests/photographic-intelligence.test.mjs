import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { fixture } from './fixtures.mjs'

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const load = (name) => server.ssrLoadModule('/src/' + name + '.ts')
const { refineDepth, depthSampler } = await load('analysis/depth')
const { extractFeatures } = await load('analysis/features')
const { decompose } = await load('analysis/regions')
const { sourceProjection, sourceSample } = await load('analysis/provenance')
const { makeComposition } = await load('morphology/composition')
const { suspension } = await load('morphology/operators')
const { morphSettings } = await load('morphology/registry')
after(() => server.close())

const guide = fixture((u) => (u < 0.47 ? [32, 42, 48, 0.2] : [210, 192, 155, 0.8]), 180, 108).pixels

function input(depth) {
  return {
    width: 45,
    height: 27,
    depth: Float32Array.from({ length: 45 * 27 }, (_, i) =>
      depth(((i % 45) + 0.5) / 45, (Math.floor(i / 45) + 0.5) / 27),
    ),
  }
}

test('a photographic colour boundary cannot turn a depth ramp into an occlusion', () => {
  const field = refineDepth(
    input((u) => 0.2 + u * 0.6),
    guide,
    144,
  )
  assert.deepEqual([field.width, field.height], [144, 86])
  assert(field.boundary.every((edge) => edge === 0))
  assert(field.occluded.every((value) => value === 0))
  const sample = depthSampler(field.width, field.height, field.depth)
  assert(sample(0.43, 0.5) < sample(0.47, 0.5))
  assert(sample(0.47, 0.5) < sample(0.51, 0.5))
  assert.throws(
    () => refineDepth({ width: 8, height: 3, depth: new Float32Array(20) }, guide, 96),
    /dimensions/,
  )
})

test('refinement retains both depth planes and orders the regions at their shared edge', () => {
  const field = refineDepth(
    input((u) => (u < 0.47 ? 0.12 : 0.88)),
    guide,
    144,
  )
  const sample = depthSampler(field.width, field.height, field.depth)
  assert(sample(0.43, 0.5) < 0.05)
  assert(sample(0.51, 0.5) > 0.95)
  assert(field.boundary.some((value) => value > 0.45))
  assert(field.occluded.some((value) => value > 0.45))
  const depth = Float32Array.from({ length: guide.width * guide.height }, (_, i) =>
    sample(((i % guide.width) + 0.5) / guide.width, (Math.floor(i / guide.width) + 0.5) / guide.height),
  )
  const map = decompose(extractFeatures(guide, depth, guide.width / guide.height), 40, field)
  const ordered = map.links.filter((link) => link.occlusion?.confidence > 0.12)
  assert(ordered.length > 0)
  for (const { a, b, occlusion } of ordered) {
    const far = occlusion.near === a ? b : a
    assert(map.regions[occlusion.near].depth > map.regions[far].depth)
  }
})

test('translated and scaled solids keep the photo UV of their source region', () => {
  const { pixels, depth } = fixture((u, v) =>
    u < 0.47 ? [220, 20, 25, 0.78 + v * 0.13] : [15, 34, 204, 0.09 + v * 0.16],
  )
  const map = decompose(extractFeatures(pixels, depth, pixels.width / pixels.height))
  const region = map.regions.find((x) => x.centroid[0] < 0.42 && x.depth > 0.66)
  const settings = morphSettings({
    engine: 'cast',
    seed: 17,
    parameters: { depth: 0.6, integrity: 0.7, structure: 0.5, density: 0.6 },
  })
  const c = makeComposition(map, settings, false)
  const body = c.body(region, 'wax')
  const moved = suspension(body, [c.width * 0.46, 0.18, 0.2])
  const field = c.contour(region, moved, 'wax', 0.76)
  const from = c.anchor(region, body)
  const target = c.anchor(region, moved, 0.76)
  const paint = c.paint('wax', [], 1, undefined, false, [field])
  const appearance = paint(...target)
  assert(Math.abs(appearance[3] - (from[0] / c.width + 0.5)) < 1e-7)
  assert(Math.abs(appearance[4] - (from[1] / c.height + 0.5)) < 1e-7)
  assert(sourceSample(map, region.id, appearance[3], 1 - appearance[4]).retained)
  assert(!sourceSample(map, region.id, target[0] / c.width + 0.5, 0.5 - target[1] / c.height).retained)

  const rotate = sourceProjection([0, 0, 0], [1, 1, 0], 2, 4, 4, Math.PI / 2)
  const [u, v] = rotate(1, 2)
  assert(Math.abs(u - 0.625) < 1e-7 && Math.abs(v - 0.5) < 1e-7)
})
