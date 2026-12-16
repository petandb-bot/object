import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { buildings, branch, fixture } from './fixtures.mjs'

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { extractFeatures } = await server.ssrLoadModule('/src/analysis/features.ts')
const { decompose } = await server.ssrLoadModule('/src/analysis/regions.ts')
const { surfaceNets } = await server.ssrLoadModule('/src/morphology/surface.ts')
const { accretion, carving, solid } = await server.ssrLoadModule('/src/morphology/operators.ts')
const { buildForm } = await server.ssrLoadModule('/src/morphology/plan.ts')
const { aggregate } = await server.ssrLoadModule('/src/morphology/aggregate.ts')
const { negative } = await server.ssrLoadModule('/src/morphology/negative.ts')

const { remains } = await server.ssrLoadModule('/src/morphology/remains.ts')
const { reverse } = await server.ssrLoadModule('/src/morphology/reverse.ts')
const { castForm, effigyForm } = await server.ssrLoadModule('/src/morphology/classics.ts')
const { assemble } = await server.ssrLoadModule('/src/morphology/assembly.ts')
const { disposeMesh } = await server.ssrLoadModule('/src/engines/geometry.ts')
after(() => server.close())
const features = (layout) => {
  const { pixels, depth } = fixture(layout)
  return extractFeatures(pixels, depth, pixels.width / pixels.height)
}

test('connected regions describe the source and retain boundary links', () => {
  const source = features(buildings)
  const map = decompose(source)
  assert(map.regions.length >= 4)
  assert.equal(
    map.regions.reduce((sum, r) => sum + r.cells.length, 0),
    map.labels.length,
  )
  assert.equal(map.regions.filter((r) => r.role === 'Primary mass').length, 1)
  assert(map.links.some((link) => link.shared > 0 && link.depthGap > 0.3))
  assert(map.voidness.some((value) => value > 0.27))
  assert.deepEqual(decompose(source), map)
  assert.notDeepEqual(decompose(features(branch)).labels, map.labels)
})

test('low-contrast inputs still form multiple regions and finite descriptors', () => {
  const map = decompose(
    features((u, v) => [111, 112, 113, 0.5 + 0.006 * u + 0.003 * v]),
    36,
  )
  assert(map.regions.length >= 3)
  assert(map.regions.every((r) => Number.isFinite(r.direction) && Number.isFinite(r.elongation)))
})

function inspect(part) {
  assert(part.indices.length > 0)
  const vertices = part.positions.length / 3
  assert(part.positions.every(Number.isFinite))
  assert(part.appearance.every(Number.isFinite))
  assert(part.indices.every((value) => value < vertices))
  assert.equal(part.appearance.length, vertices * 6)
}

test('surface nets resolve a closed solid and a subtractive cavity', () => {
  const main = solid({ center: [0, 0, 0], radii: [1, 0.8, 0.7], direction: 0, exponent: 2 })
  const hole = solid({ center: [0.1, 0, 0], radii: [0.29, 0.31, 1], direction: 0, exponent: 2 })
  const render = (field) =>
    surfaceNets(field, () => [0.2, 0.3, 0.4, 0.6, 0.6, 0], 35, 'chalk', [1.6, 1.6, 1.6])
  const intact = render(accretion([main], 0.1))
  const carved = render(carving(main, [hole]))
  inspect(carved.part)
  assert(carved.volume < intact.volume)
  const edgeCount = new Map()
  const { indices } = carved.part
  for (let i = 0; i < indices.length; i += 3)
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j],
        b = indices[i + ((j + 1) % 3)],
        k = Math.min(a, b) + ':' + Math.max(a, b)
      edgeCount.set(k, (edgeCount.get(k) ?? 0) + 1)
    }
  assert([...edgeCount.values()].every((value) => value === 2))
})

const design = { seed: 639202, memory: 0.65, mass: 0.68, cohesion: 0.71, complexity: 0.55 }
test('Aggregate and Negative produce reproducible and input-dependent compositions', () => {
  const map = decompose(features(buildings))
  const other = decompose(features(branch))
  for (const [engine, plan] of Object.entries({ aggregate, negative })) {
    const setup = { ...design, engine }
    const form = buildForm(map, setup, true, plan)
    inspect(form.parts[0])
    assert.deepEqual(buildForm(map, setup, true, plan).parts, form.parts)
    assert.notDeepEqual(
      buildForm(map, { ...setup, seed: 819911 }, true, plan).parts[0].positions,
      form.parts[0].positions,
    )
    assert.notDeepEqual(
      buildForm(other, setup, true, plan).parts[0].positions,
      form.parts[0].positions,
    )
  }
  assert.notEqual(
    buildForm(map, { ...design, engine: 'aggregate' }, true, aggregate).volume,
    buildForm(map, { ...design, engine: 'negative' }, true, negative).volume,
  )
})

function topology(part) {
  const vertexCount = part.positions.length / 3
  const parents = Array.from({ length: vertexCount }, (_, i) => i)
  const find = (i) => {
    while (i !== parents[i]) i = parents[i]
    return i
  }
  const edges = new Set()
  for (let i = 0; i < part.indices.length; i += 3)
    for (let j = 0; j < 3; j++) {
      const a = part.indices[i + j],
        b = part.indices[i + ((j + 1) % 3)]
      parents[find(a)] = find(b)
      edges.add(Math.min(a, b) + ':' + Math.max(a, b))
    }
  const connected = new Set(parents.map((_, i) => find(i))).size
  return [connected, vertexCount - edges.size + part.indices.length / 3]
}

test('Mutation can change the shell topology without changing the photo or controls', () => {
  const map = decompose(features(buildings))
  const alternatives = [0, 8, 20, 42, 77, 643, 5128].map((seed) => {
    const form = buildForm(
      map,
      { ...design, engine: 'effigy', seed, complexity: 0.83, cohesion: 0.42 },
      true,
      effigyForm,
    )
    return topology(form.parts[0]).join(':')
  })
  assert(new Set(alternatives).size > 1, alternatives.join(', '))
})

const fixtures = {
  slender: (u, v) =>
    Math.abs(u - 0.69 + 0.66 * (v - 0.5)) < 0.035
      ? [185, 161, 100, 0.84]
      : [49, 69, 78, 0.12 + u * 0.1],
  openings: (u, v) => {
    const aperture = Math.hypot((u - 0.51) * 1.33, v - 0.53) < 0.24
    const arch = Math.hypot((u - 0.51) * 1.07, v - 0.53) < 0.44
    return !aperture && arch ? [172, 146, 122, 0.81] : [72, 82, 87, 0.13 + 0.2 * v]
  },
  lowContrast: (u, v) => [110 + 2 * u, 112 + v, 113 + u, 0.44 + 0.004 * u + 0.003 * v],
  patterned: (u, v) => {
    const grain = 0.5 + 0.5 * Math.sin(u * 88) * Math.cos(v * 103)
    return [
      53 + 136 * grain,
      81 + 81 * grain,
      93 + 61 * grain,
      0.46 + 0.21 * Math.sin(u * 13) + 0.15 * Math.cos(v * 18),
    ]
  },
}

test('all regional engines tolerate thin details, large openings, flat tones and dense patterns', () => {
  for (const layout of Object.values(fixtures)) {
    const map = decompose(features(layout), 46)
    for (const [engine, plan] of Object.entries({
      aggregate,
      negative,
      remains,
      reverse,
      cast: castForm,
      effigy: effigyForm,
    })) {
      const first = buildForm(map, { ...design, engine }, true, plan)
      const second = buildForm(map, { ...design, engine, seed: 42, complexity: 0.92 }, true, plan)
      inspect(first.parts[0])
      inspect(second.parts[0])
      assert.notDeepEqual(first.parts[0].positions, second.parts[0].positions)
      assert(first.fieldResolution < 45)
    }
  }
})

test('compound assembly disposes surfaces and particles and keeps photographic patches selective', () => {
  const map = decompose(features(buildings))
  const form = buildForm(map, { ...design, engine: 'aggregate' }, true, aggregate)
  const surface = form.parts[0].appearance.filter((_, i) => i % 6 === 5)
  assert(Math.max(...surface) > 0.15)
  assert(Math.min(...surface) < 0.05)
  const sculpture = assemble(form, { ...design, material: 'Original', texture: 'photo' })
  assert(sculpture.mesh.isGroup)
  assert(sculpture.mesh.children.length > 1)
  let disposed = 0
  for (const child of sculpture.mesh.children) {
    child.material.addEventListener('dispose', () => disposed++)
    child.geometry.addEventListener('dispose', () => disposed++)
  }
  disposeMesh(sculpture.mesh)
  assert.equal(disposed, sculpture.mesh.children.length * 2)
})

test('Negative samples a one-cell wall between Compact grid planes without inflating it', () => {
  const map = decompose(
    features((u, v) =>
      Math.abs(u - 0.6 + v * 0.28) < 0.018 ? [78, 89, 70, 0.84] : [71, 68, 67, 0.14 + u * 0.1],
    ),
    51,
  )
  map.voidness.fill(0)
  for (let j = 12; j < 23; j++) map.voidness[j * map.width + 25] = 0.42
  for (const seed of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 32, 42, 77, 643, 5128, 639202]) {
    const form = buildForm(
      map,
      { engine: 'negative', matter: 'skin', mass: 0, cohesion: 0, memory: 1, complexity: 0, seed },
      true,
      negative,
    )
    inspect(form.parts[0])
    assert.equal(form.fieldResolution, 35)
    assert(form.volume > 0 && form.volume < 0.24)
  }
})

test('the seeded area of wear follows an actual photo boundary and leaves quiet space', async () => {
  const { boundaryFocus } = await server.ssrLoadModule('/src/spatial/focus.ts')
  const map = decompose(features(buildings))
  const region = map.regions.find((r) => r.role === 'Primary mass')
  const cells = new Set()
  for (const seed of [0, 1, 2, 3, 42, 639202]) {
    const focus = boundaryFocus(map, region, 4.7, 3.76, seed, 0.55)
    assert(region.boundary.includes(focus.cell))
    assert.equal(focus.at(focus.x, focus.y), 1)
    assert(
      region.cells.some(
        (i) =>
          focus.at(
            (((i % map.width) + 0.5) / map.width - 0.5) * 4.7,
            (0.5 - (Math.floor(i / map.width) + 0.5) / map.height) * 3.76,
          ) === 0,
      ),
    )
    cells.add(focus.cell)
  }
  assert(cells.size > 1)
})
