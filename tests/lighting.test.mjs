import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { BufferGeometry, Float32BufferAttribute, MeshPhysicalMaterial, ShaderLib } from 'three'
import { createServer } from 'vite'

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const load = (name) => server.ssrLoadModule('/src/rendering/' + name + '.ts')
const { defaultLighting, lightingFor, lightResponse } = await load('lighting')
const { lightingUniforms, shadeLighting } = await load('light-shader')
const { softenFieldNormals } = await load('normals')
after(() => server.close())

test('lighting Auto follows the engine and manual presets persist across engines', () => {
  assert.equal(lightingFor(defaultLighting, 'aggregate'), 'neutral')
  assert.equal(lightingFor(defaultLighting, 'negative'), 'grazing')
  assert.equal(lightingFor(defaultLighting, 'reverse'), 'backlit')
  assert.equal(lightingFor(defaultLighting), 'studio')
  const manual = { ...defaultLighting, preset: 'archive', exposure: -0.5, reflection: 0.4, azimuth: 40 }
  for (const engine of ['aggregate', 'reverse', undefined])
    assert.equal(lightingFor(manual, engine), 'archive')
})

test('reflection attenuates direct, environment, and clearcoat separately and is reversible', () => {
  assert.deepEqual(lightResponse('studio', 1), [1, 1, 1])
  assert.deepEqual(lightResponse('studio', 0.5), [0.5, 0.5, 0.5])
  assert.deepEqual(lightResponse('studio', 0), [0, 0, 0])
  const archive = lightResponse('archive', 1)
  assert(archive.every((amount) => amount > 0 && amount < 0.4))
  assert.equal(new Set(archive).size, 3)
  assert.deepEqual(lightResponse('raw', 1), [0, 0, 0])
  assert.deepEqual(lightResponse('archive', -1), [0, 0, 0])
  assert.deepEqual(lightResponse('archive', 2), archive)

  const material = new MeshPhysicalMaterial({ metalness: 0.9, roughness: 0.2, clearcoat: 0.7 })
  const uniforms = lightingUniforms()
  shadeLighting(material, uniforms)
  const program = material.customProgramCacheKey()
  const shader = { ...ShaderLib.physical, uniforms: {} }
  material.onBeforeCompile(shader)
  uniforms.objectReflection.value.set(...lightResponse('studio', 0))
  assert.deepEqual(shader.uniforms.objectReflection.value.toArray(), [0, 0, 0])
  uniforms.objectReflection.value.set(...lightResponse('studio', 1))
  assert.deepEqual(shader.uniforms.objectReflection.value.toArray(), [1, 1, 1])
  assert.equal(material.customProgramCacheKey(), program)
  assert.deepEqual([material.metalness, material.roughness, material.clearcoat], [0.9, 0.2, 0.7])
})

test('normal filtering keeps positions, triangle indices and sharp creases', () => {
  const geometry = new BufferGeometry()
  geometry.setIndex([0, 1, 2])
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))
  geometry.setAttribute(
    'normal',
    new Float32BufferAttribute([0, 0, 1, 0.23, 0, Math.sqrt(1 - 0.23 ** 2), 1, 0, 0], 3),
  )
  const positions = geometry.attributes.position.array.slice()
  const triangles = geometry.index.array.slice()
  softenFieldNormals(geometry)
  assert.deepEqual(geometry.attributes.position.array, positions)
  assert.deepEqual(geometry.index.array, triangles)
  const normals = geometry.attributes.normal.array
  assert(normals[0] > 0 && normals[3] < 0.23)
  assert.deepEqual([...normals.slice(6)], [1, 0, 0])
  for (let i = 0; i < normals.length; i += 3)
    assert(Math.abs(Math.hypot(...normals.slice(i, i + 3)) - 1) < 0.000001)
})
