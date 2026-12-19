import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { Box3, BoxGeometry, Group, Mesh, MeshPhysicalMaterial, Points, Texture, Vector3 } from 'three'
import { createServer } from 'vite'

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
after(() => server.close())
const { PhotographicProjector, defaultPhoto, projectionFrame } = await server.ssrLoadModule(
  '/src/rendering/projection.ts',
)

const { fitDistance } = await server.ssrLoadModule('/src/rendering/framing.ts')
const { pointMaterial } = await server.ssrLoadModule('/src/rendering/materials.ts')

const source = { texture: new Texture(), aspect: 1.5, span: 4.5, compact: false }
const box = new Box3(new Vector3(-2, -1, -1), new Vector3(3, 2, 1))
const center = box.getCenter(new Vector3())

test('the source plane keeps its origin and aspect across budgets and off-center forms', () => {
  for (const aspect of [0.5, 1, 1.5, 3]) {
    for (const compact of [true, false]) {
      const { camera, w, h } = projectionFrame(box, center, { ...source, compact, aspect })
      assert.equal(Math.max(w, h), compact ? 640 : 1024)
      const width = source.span * Math.min(1, aspect)
      const corner = new Vector3(width / 2, width / aspect / 2, center.z).project(camera)
      assert(Math.abs(corner.x - 1) < 1e-6 && Math.abs(corner.y - 1) < 1e-6)
      const origin = new Vector3(0, 0, center.z).project(camera)
      assert(Math.abs(origin.x) < 1e-6 && Math.abs(origin.y) < 1e-6)
    }
  }
})

test('the projector follows a square front fit even for a portrait viewport', () => {
  const bounds = box.clone().translate(center.clone().negate())
  const front = new Vector3(0, 0, 1)
  const distance = fitDistance(bounds, front, 1)
  const { camera } = projectionFrame(box, center, source)
  assert.equal(camera.position.z, center.z + distance)
  assert(fitDistance(bounds, front, 0.5) > distance)
  assert.equal(fitDistance(new Box3(new Vector3(), new Vector3()), front, 1), 1)
})

test('one local frame and one depth pass serve nested receivers, rotations and mode changes', () => {
  const root = new Group()
  const group = new Group()
  group.position.x = 1
  root.add(group)
  const make = () => new Mesh(new BoxGeometry(), new MeshPhysicalMaterial({ map: source.texture }))
  const a = make(),
    b = make()
  b.position.x = -1
  const points = new Points(new BoxGeometry(), pointMaterial('Original'))
  root.add(a, points)
  group.add(b)
  const material = a.material
  const projector = new PhotographicProjector(root, box, center, source)
  const shader = (mesh) => {
    const shader = { uniforms: {} }
    mesh.material.onBeforeCompile(shader)
    return shader.uniforms
  }
  const first = shader(a),
    second = shader(b)
  assert.deepEqual(first.photoView.value, second.photoView.value)
  assert.equal(first.photoDepth, second.photoDepth)
  assert.equal(points.material.uniforms.map.value, source.texture)
  assert.equal(points.material.uniforms.photoDepth, first.photoDepth)
  assert.equal(points.material.uniforms.photoMode, first.photoMode)
  assert.deepEqual(points.material.uniforms.photoView.value, first.photoView.value)
  let renders = 0,
    released = 0,
    active = null
  const renderer = {
    getRenderTarget: () => active,
    setRenderTarget: (target) => {
      active = target
      active?.addEventListener('dispose', () => released++)
    },
    getContext: () => ({ FRAMEBUFFER_COMPLETE: 1, checkFramebufferStatus: () => 1 }),
    render(object, camera) {
      renders++
      assert.equal(object, root)
      assert.notEqual(a.material, material)
      const expected = camera.matrixWorldInverse.clone().multiply(b.matrixWorld)
      expected.elements.forEach((v, i) =>
        assert(Math.abs(v - second.photoView.value.elements[i]) < 1e-6),
      )
    },
  }
  projector.update(defaultPhoto, renderer)
  assert.equal(first.photoMode.value, 0)
  assert.equal(renders, 0)
  projector.update({ ...defaultPhoto, expression: 'skin', presence: 0 }, renderer)
  assert.equal(first.photoMode.value, 3)
  assert.equal(second.photoPresence.value, 0)
  assert.equal(first.skinCenter, second.skinCenter)
  assert.equal(first.skinScale, points.material.uniforms.skinScale)
  assert.deepEqual(center.clone().applyMatrix4(first.photoView.value), first.skinCenter.value)
  assert.equal(first.photoDepth.value, null)
  assert.equal(renders, 0)
  root.rotation.y = 0.85
  root.position.y = 4
  for (const expression of ['projection', 'transfer', 'skin', 'material', 'transfer']) {
    projector.update({ expression, presence: 0.7, coverage: 0.3 }, renderer)
    assert.equal(a.material, material)
    assert.equal(active, null)
  }
  assert.equal(first.photoMode.value, 2)
  assert.equal(second.transferCoverage.value, 0.3)
  assert.equal(second.photoPresence.value, 0.7)
  assert.equal(renders, 1)
  projector.dispose()
  assert.equal(released, 1)
  assert.equal(first.photoDepth.value, null)
  renderer.render = () => {
    throw new Error('lost context')
  }
  assert.throws(
    () => projector.update({ ...defaultPhoto, expression: 'projection' }, renderer),
    /lost context/,
  )
  assert.equal(a.material, material)
  assert.equal(first.photoDepth.value, null)
  assert.equal(active, null)
  assert.equal(released, 2)
})

test('Skin bounds are recomputed per sculpture and stay finite on thin objects', () => {
  const root = new Group()
  const mesh = new Mesh(new BoxGeometry(), new MeshPhysicalMaterial({ map: source.texture }))
  root.add(mesh)
  for (const depth of [0, 3]) {
    const bounds = new Box3(new Vector3(), new Vector3(4, 2, depth))
    const projector = new PhotographicProjector(root, bounds, new Vector3(), source)
    const shader = { uniforms: {} }
    mesh.material.onBeforeCompile(shader)
    const { skinScale, skinCenter, photoView } = shader.uniforms
    const outer = bounds.max.clone().applyMatrix4(photoView.value).sub(skinCenter.value)
    assert(outer.multiply(skinScale.value).distanceTo(new Vector3(1, 1, depth ? 1 : 0)) < 1e-6)
    assert(skinScale.value.z < 3)
    projector.dispose()
    mesh.material = new MeshPhysicalMaterial({ map: source.texture })
  }
})
