import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { branch, buildings, fixture } from './fixtures.mjs'

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const load = (name) => server.ssrLoadModule('/src/' + name + '.ts')
const { extractFeatures } = await load('analysis/features')
const { decompose } = await load('analysis/regions')
const { extrudeMask, maskDistance } = await load('morphology/masks')
const { surfaceNets } = await load('morphology/surface')
const { assemble } = await load('morphology/assembly')
const { aggregate } = await load('morphology/aggregate')
const { remains } = await load('morphology/remains')
const { makeComposition } = await load('morphology/composition')
const { buildForm } = await load('morphology/plan')
const { morphSettings } = await load('morphology/registry')
after(() => server.close())

function source(layout) {
  const { pixels, depth } = fixture(layout)
  return decompose(extractFeatures(pixels, depth, pixels.width / pixels.height))
}
const paint = () => [0.3, 0.3, 0.3, 0, 0, 0]

test('mask distances keep a genuine opening and cache each outline', () => {
  const map = source(buildings)
  const cells = []
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) {
      const radius = Math.hypot((x + 0.5) / map.width - 0.5, (y + 0.5) / map.height - 0.5)
      if (radius > 0.13 && radius < 0.36) cells.push(y * map.width + x)
    }
  const mask = maskDistance(map, 'ring', cells, 4, 4)
  assert.equal(maskDistance(map, 'ring', cells, 4, 4), mask)
  assert(mask.sample(0, 0) > 0.4)
  assert(mask.sample(0.93, 0) < 0)
  const result = extrudeMask(mask, {
    origin: [0, 0, 0],
    center: [0, 0, 0],
    scale: 1,
    offset: 0,
    bevel: 0.06,
    section: () => [0, 0.3],
  })
  assert(result(0, 0, 0) > 0 && result(0.93, 0, 0) < 0 && result(0.93, 0, 0.7) > 0)
  const cast = surfaceNets(result, paint, 42, 'chalk', [2, 2, 1])
  assert(cast.part.indices.length > 0)
  const openArc = maskDistance(
    map,
    'arc',
    cells.filter((i) => i % map.width < map.width * 0.62),
    4,
    4,
  )
  assert(openArc.sample(0.93, 0) > 0.4)
  const arc = extrudeMask(openArc, {
    origin: [0, 0, 0],
    center: [0, 0, 0],
    scale: 1,
    offset: 0,
    bevel: 0.06,
    section: () => [0, 0.3],
  })
  const arcCast = surfaceNets(arc, paint, 42, 'chalk', [2, 2, 1])
  assert(arcCast.volume < cast.volume * 0.8)
})

test('adaptive bounds extend a cut-off axis and reject unbounded or invalid fields', () => {
  const offset = (x, y, z) => Math.hypot(x - 1.1, y, z) - 0.42
  const result = surfaceNets(offset, paint, 38, 'wax', [1, 1, 1])
  const maxX = Math.max(...result.part.positions.filter((_, i) => i % 3 === 0))
  assert(result.boundsRetries > 0)
  assert(maxX > 1.48)
  assert.throws(() => surfaceNets(() => -1, paint, 20, 'chalk', [1, 1, 1]), /adaptive field/)
  assert.throws(() => surfaceNets(() => NaN, paint, 20, 'chalk', [1, 1, 1]), /invalid coordinate/)
})

const design = {
  engine: 'aggregate',
  material: 'Original',
  texture: 'photo',
  seed: 639202,
  parameters: { depth: 0.68, integrity: 0.65, density: 0.71, structure: 0.55 },
}

test('Matter controls the geometry and Finish keeps the same geometry key', () => {
  const settings = morphSettings({ ...design, matter: 'chalk' })
  assert.deepEqual(
    morphSettings({ ...design, material: 'Metal', texture: 'grain', matter: 'chalk' }),
    settings,
  )
  assert.equal(morphSettings({ ...design, engine: 'cast', classic: true }), undefined)
  const map = source(buildings)
  const alternatives = ['chalk', 'wax', 'alloy', 'skin', 'fiber', 'inclusion'].map((matter) =>
    buildForm(map, { ...settings, matter }, true, aggregate),
  )
  assert.equal(new Set(alternatives.map((form) => form.parts[0].positions.length)).size, 6)
  assert(alternatives[1].volume > alternatives[3].volume * 1.6, 'wax collects more mass than skin')
  const inner = alternatives[5].parts.find((part) => part.behavior === 'wax')
  assert(inner?.indices.length > 0)
  assert(
    inner.appearance.every((value, i) => i % 6 !== 5 || value === 0),
    'the inner pigment uses vertex color',
  )
  const t = alternatives[5].parts[0].materialData.filter((_, index) => index % 3 === 2)
  assert(Math.max(...t) - Math.min(...t) > 0.18, 'the shell has varying optical thickness')
})

test('material and structural variation remain deterministic and independently seeded', () => {
  const map = source(branch)
  const settings = morphSettings({ ...design, matter: 'wax' })
  const variation = { ...settings, materialSeed: settings.materialSeed + 1 }
  const state = buildForm(map, settings, true, aggregate)
  assert.deepEqual(buildForm(map, settings, true, aggregate).parts, state.parts)
  const colorChange = buildForm(map, variation, true, aggregate)
  assert.notDeepEqual(colorChange.parts[0].appearance, state.parts[0].appearance)
  assert.notDeepEqual(colorChange.parts[0].positions, state.parts[0].positions)
  assert(Math.abs(colorChange.volume / state.volume - 1) < 0.24)
  const differentStructure = morphSettings({ ...design, seed: 31415, matter: 'wax' })
  assert.notEqual(settings.materialSeed, differentStructure.materialSeed)
  assert.notDeepEqual(
    buildForm(map, differentStructure, true, aggregate).parts[0].positions,
    state.parts[0].positions,
  )
})

test('fiber bundles share a junction and emerge from the body of Remains', () => {
  const map = source(buildings)
  const settings = morphSettings({ ...design, engine: 'remains', matter: 'chalk' })
  const composition = remains(makeComposition(map, settings, true))
  const [entry, ...branches] = composition.parts.filter((part) => part.behavior === 'fiber')
  assert(branches.length >= 2)
  const ringCenter = (positions, first) =>
    [0, 1, 2].map((axis) => {
      let sum = 0
      for (let i = 0; i < 7; i++) sum += positions[(first + i) * 3 + axis]
      return sum / 7
    })
  assert(composition.field(...ringCenter(entry.positions, 0)) < 0)
  assert(
    entry.positions.some(
      (_, i) => i % 3 === 0 && composition.field(...entry.positions.subarray(i, i + 3)) > 0,
    ) || branches.some((part) => composition.field(...ringCenter(part.positions, 84)) > 0),
  )
  const middleBranchEnd = ringCenter(entry.positions, (13 + 12) * 7)
  for (const branch of branches) {
    const gap = ringCenter(branch.positions, 0).map((value, i) => value - middleBranchEnd[i])
    assert(Math.hypot(...gap) < 0.00001)
  }
})

test('skin spans between anchors in the Aggregate field', () => {
  const composition = aggregate(
    makeComposition(source(buildings), morphSettings({ ...design, matter: 'skin' }), true),
  )
  const membrane = composition.parts.find((part) => part.behavior === 'skin')
  assert(membrane?.indices.length > 0)
  const points = membrane.positions
  const start = points.subarray(4 * 3, 5 * 3)
  const end = points.subarray((28 * 9 + 4) * 3, (28 * 9 + 5) * 3)
  assert(composition.field(...start) < 0)
  assert(composition.field(...end) < 0)
  assert(points.some((_, i) => i % 3 === 0 && composition.field(...points.subarray(i, i + 3)) > 0))
})

test('assembly rejects invalid vertices, indices, and computed normals', () => {
  const valid = surfaceNets((x, y, z) => Math.hypot(x, y, z) - 0.6, paint, 15, 'chalk', [1, 1, 1]).part
  const form = { parts: [valid] }
  const positions = valid.positions.slice()
  positions[4] = NaN
  assert.throws(() => assemble({ parts: [{ ...valid, positions }] }, design), /invalid mesh/)
  const indices = valid.indices.slice()
  indices[0] = 100000
  assert.throws(() => assemble({ parts: [{ ...valid, indices }] }, design), /invalid mesh/)
  const huge = Float32Array.from(valid.positions, (value) => value * 1e36)
  assert.throws(() => assemble({ parts: [{ ...valid, positions: huge }] }, design), /invalid normal/)
  const sculpture = assemble(form, design)
  assert(sculpture.mesh.children[0].geometry.attributes.normal.array.every(Number.isFinite))
})

test('generation reports an empty field instead of replacing the previous sculpture', () => {
  const plan = () => ({ field: () => 1, paint, behavior: 'chalk', parts: [], half: [1, 1, 1] })
  assert.throws(
    () => buildForm(source(buildings), morphSettings(design), true, plan),
    /no visible surface/,
  )
})

const { spatialSurvey, intervalOffset } = await load('spatial/layout')
const { attachment, maskedOpening } = await load('spatial/geometry')

test('photo boundaries establish depth intervals and Matter changes their reach', () => {
  const map = source(buildings)
  const graph = spatialSurvey(map)
  assert.equal(spatialSurvey(map), graph)
  const links = map.links.map(({ a, b }) => graph.between(a, b))
  assert(links.length > 1)
  const strongest = links.reduce((a, b) => (a.interval > b.interval ? a : b))
  assert(strongest.interval > Math.min(...links.map((link) => link.interval)))
  assert.equal(graph.between(strongest.edge.b, strongest.edge.a), strongest)
  assert(graph.nodes.some((node) => Math.hypot(...node.slope) > 0.01))
  const { a, b } = strongest.edge
  const context = { seed: 639202, memory: 0.6, cohesion: 0.5, complexity: 0.6 }
  const shift = (matter) =>
    intervalOffset(map, map.regions[a], map.regions[b], [3, 3], matter, context, 0.9)
  assert.deepEqual(shift('fiber'), shift('fiber'))
  assert(Math.hypot(...shift('fiber').slice(0, 2)) > Math.hypot(...shift('wax').slice(0, 2)))
})

test('spans can move toward a gap while staying inside the solid at their base', () => {
  const body = (x, y, z) => Math.hypot(x, y, z) - 0.6
  const point = attachment(body, [0, 0, 0], [2, 0, 0])
  assert(point[0] > 0.25)
  assert(body(...point) <= -0.085)
})

test('a masked opening keeps its elongated outline and terminates within its depth', () => {
  const map = source(buildings)
  const c = makeComposition(map, morphSettings({ ...design, engine: 'negative' }), true)
  const cells = Array.from({ length: map.labels.length }, (_, i) => i).filter(
    (i) =>
      Math.abs(((i % map.width) + 0.5) / map.width - 0.5) < 0.23 &&
      Math.abs((Math.floor(i / map.width) + 0.5) / map.height - 0.5) < 0.065,
  )
  const hole = maskedOpening(c, { center: [0, 0, 0], cells }, [0, 0, 0], 1, 0.45)
  assert(hole(0, 0, 0) < 0)
  assert(hole(0.5, 0, 0) < 0)
  assert(hole(0, 0.5, 0) > 0)
  assert(hole(0, 0, -0.75) > 0)
  assert(hole(0, 0, 0.75) > 0)
})
