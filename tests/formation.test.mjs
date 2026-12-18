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
const { decompose, regionCell } = await load('analysis/regions')
const { seedsFrom, maxIterations } = await load('formation/fields')
const { History, iterationFor } = await load('formation/simulation')
const { FormationCache } = await load('formation/cache')
const { formationSettings } = await load('formation/registry')
const { assemble } = await load('morphology/assembly')
after(() => server.close())

function source(layout, width, height) {
  const { pixels, depth } = fixture(layout, width, height)
  return decompose(extractFeatures(pixels, depth, pixels.width / pixels.height))
}

const design = {
  engine: 'accretion',
  age: 100,
  seed: 639202,
  material: 'Original',
  texture: 'photo',
  parameters: { depth: 0.68, integrity: 0.65, density: 0.71, structure: 0.55 },
}
const settings = (engine, overrides) => formationSettings({ ...design, engine, ...overrides })
const façade = source(buildings)
const plant = source(branch)
const modes = ['accretion', 'excavation', 'negotiation', 'differentiation']

test('formation sources expose input-dependent seed positions, directions and provenance', () => {
  const chosen = settings('accretion')
  const initial = seedsFrom(façade, chosen)
  assert(initial.length >= 2 && initial.length <= 7)
  assert.deepEqual(seedsFrom(façade, chosen), initial)
  assert.notDeepEqual(seedsFrom(plant, chosen), initial)
  assert.notDeepEqual(seedsFrom(façade, settings('accretion', { seed: 321 })), initial)
  for (const seed of initial) {
    assert.equal(façade.labels[regionCell(façade, ...seed.uv)], seed.region)
    assert(seed.uv.every((value) => value >= 0 && value <= 1))
    assert(Math.abs(Math.hypot(...seed.axis) - 1) < 1e-8)
  }
})

test('checkpoints can replay an earlier branch of the same deterministic time line', () => {
  const chosen = settings('accretion')
  const history = new History(façade, chosen, true)
  const mature = history.at(100)
  assert.equal(mature.advanced, 24)
  const middle = history.at(65)
  assert.equal(middle.state.iteration, iterationFor(65))
  assert.equal(middle.advanced, 0)
  assert.deepEqual(history.at(100).state, mature.state)
  assert.deepEqual(new History(façade, chosen, true).at(65).state, middle.state)
  assert.notDeepEqual(
    new History(façade, { ...chosen, formationSeed: chosen.formationSeed + 7 }, true).at(35).state
      .birth,
    history.at(35).state.birth,
  )
})

test('later Accretion keeps early deposits in place while Excavation reduces mass selectively', () => {
  const accretion = new History(façade, settings('accretion'), true)
  const start = accretion.at(0).state
  const mid = accretion.at(35).state
  const final = accretion.at(100).state
  assert(start.occupied < mid.occupied && mid.occupied < final.occupied)
  assert(
    start.owner.every((owner, i) => !owner || (owner === final.owner[i] && final.birth[i] === 0)),
  )
  assert(new Set(final.birth.filter(Boolean)).size > 4)
  assert(final.birth.some((step) => step > 16))

  const excavation = new History(façade, settings('excavation'), true)
  const before = excavation.at(42).state
  const after = excavation.at(100).state
  assert(after.occupied < before.occupied * 0.93, before.occupied + ' to ' + after.occupied)
  assert(after.erosion.some((value, i) => value && after.owner[i]))
  assert(before.owner.some((value, i) => value && !after.owner[i] && after.erosion[i]))
  assert(before.owner.some((value, i) => value && after.owner[i] === value && !after.erosion[i]))
})

test('competition and differentiation derive contacts and enclosed material from the history', () => {
  const base = settings('accretion', { matter: 'fiber' })
  const ordinary = new History(façade, base, true).at(100).state
  const negotiated = new History(façade, { ...base, engine: 'negotiation' }, true).at(100).state
  assert.notDeepEqual(ordinary.owner, negotiated.owner)
  assert(negotiated.contact.some(Boolean))
  const cache = new FormationCache()
  const started = cache.build(plant, settings('differentiation', { age: 0 }), true)
  const mature = cache.build(plant, settings('differentiation'), true)
  assert(!started.parts.some((part) => part.embedded))
  assert(mature.parts.some((part) => part.embedded && part.indices.length > 0))
  assert.notDeepEqual(started.parts[0].positions, mature.parts[0].positions)
})

test('Matter alters cell occupancy and appearance while Finish and lighting are outside the key', () => {
  const make = (matter) =>
    new History(plant, settings('accretion', { matter }), true).at(100).state.owner
  const chalk = make('chalk')
  const wax = make('wax')
  const fiber = make('fiber')
  assert.notDeepEqual(chalk, wax)
  assert.notDeepEqual(chalk, fiber)
  assert(wax.filter(Boolean).length > fiber.filter(Boolean).length * 1.4)
  assert.deepEqual(
    settings('accretion', { material: 'Pale', texture: 'grain', reflection: 0, exposure: 1 }),
    settings('accretion'),
  )
  assert(!formationSettings({ ...design, engine: 'cast', classic: true }))
})

test('budget, mesh and cache remain valid across modes, ages, input revisions and device tiers', () => {
  const cache = new FormationCache()
  for (const engine of modes) {
    for (const age of [0, 35, 100]) {
      const form = cache.build(plant, settings(engine, { age }), true)
      assert(form.formation.occupied > 0)
      assert(form.formation.capacity < 30000 && form.formation.steps <= 24)
      assert(form.formation.advanced <= maxIterations)
      for (const part of form.parts) {
        assert(part.positions.every(Number.isFinite))
        assert(part.appearance.every(Number.isFinite))
        assert(part.indices.every((i) => i < part.positions.length / 3))
        if (part.kind === 'surface') assert(part.indices.length > 0)
        else assert(part.positions.length > 0 && part.positions.length <= 66)
      }
      const result = assemble(form, { ...design, engine })
      result.mesh.traverse((part) => {
        if (part.isMesh) assert(part.geometry.attributes.normal.array.every(Number.isFinite))
      })
    }
  }
  const selected = settings('accretion')
  const first = cache.build(plant, selected, true)
  const repeat = cache.build(plant, selected, true)
  assert.equal(repeat.formation.advanced, 0)
  assert.deepEqual(repeat.parts, first.parts)
  const next = cache.build(façade, selected, false)
  assert(next.formation.capacity > first.formation.capacity)
  assert(next.formation.capacity < 55000)
  assert.notDeepEqual(next.parts, first.parts)
  assert.throws(() => new History({ ...façade, regions: [] }, selected, true), /analyzed region/)
})

test('Age 0 retains visible seeds for a thin material on a narrow, nearly flat input', () => {
  const slim = source((u, v) => [108 + u, 112 + v, 116, 0.45 + v * 0.005], 23, 79)
  for (const matter of ['skin', 'fiber']) {
    const form = new FormationCache().build(
      slim,
      settings('accretion', {
        matter,
        age: 0,
        parameters: { depth: 0, integrity: 0, density: 0, structure: 0 },
      }),
      true,
    )
    assert(form.parts[0].indices.length >= 12)
    assert.equal(form.formation.iteration, 0)
  }
})

test('formation changes where cells can grow even with the same Matter, source and seed', () => {
  const states = []
  for (const engine of modes) {
    const chosen = settings(engine, { matter: 'wax' })
    const history = new History(façade, chosen, true)
    const { fields } = history
    const state = history.at(100).state
    const occupancy = state.owner.map((owner) => Number(owner !== 0))
    for (const previous of states) assert.notDeepEqual(occupancy, previous)
    states.push(occupancy)
    if (engine === 'differentiation' || engine === 'accretion') {
      assert(
        fields.release.some(
          (time, i) =>
            time > maxIterations &&
            fields.domains[fields.preferred[i]][i] > 0.08 &&
            !state.owner[i],
        ),
      )
    }
    if (engine === 'negotiation') {
      assert(state.contact.some((steps, i) => steps > 4 && state.density[i] > 210))
    }
    assert.deepEqual(history.at(50).state, new History(façade, chosen, true).at(50).state)
  }
})
