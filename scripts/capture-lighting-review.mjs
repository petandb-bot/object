import assert from 'node:assert/strict'
import { mkdir, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const [url, directory] = process.argv.slice(2)
if (!url || !directory)
  throw new Error('Usage: node scripts/capture-lighting-review.mjs <app-url> <output-directory>')
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OBJECT_PLAYWRIGHT_MODULE || 'playwright')
const sharp = require('sharp')
const browser = await chromium.launch({
  executablePath: process.env.OBJECT_CHROMIUM,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
await mkdir(directory, { recursive: true })
const context = await browser.newContext({
  viewport: { width: 1140, height: 800 },
  acceptDownloads: true,
})
await context.addInitScript(() => {
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 })
  window.requests = []
  const post = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (message, ...options) {
    if (message.type === 'form' || message.type === 'analysis') window.requests.push(message)
    return post.call(this, message, ...options)
  }

  const gl = WebGL2RenderingContext.prototype
  window.gpu = { buffers: 0, textures: 0, programs: 0, targets: 0 }
  for (const [verb, type, key] of [
    ['create', 'Buffer', 'buffers'],
    ['delete', 'Buffer', 'buffers'],
    ['create', 'Texture', 'textures'],
    ['delete', 'Texture', 'textures'],
    ['create', 'Program', 'programs'],
    ['delete', 'Program', 'programs'],
    ['create', 'Framebuffer', 'targets'],
    ['delete', 'Framebuffer', 'targets'],
  ]) {
    const method = verb + type
    const original = gl[method]
    gl[method] = function (...args) {
      const value = original.apply(this, args)
      if (verb === 'create' ? value : args[0]) window.gpu[key] += verb === 'create' ? 1 : -1
      return value
    }
  }
  const locations = new WeakMap()
  const location = gl.getUniformLocation
  gl.getUniformLocation = function (program, name) {
    const result = location.call(this, program, name)
    if (result) locations.set(result, name)
    return result
  }
  const matrix = gl.uniformMatrix4fv
  gl.uniformMatrix4fv = function (location, transpose, data, ...rest) {
    if (locations.get(location) === 'modelViewMatrix') window.modelView = Array.from(data)
    return matrix.call(this, location, transpose, data, ...rest)
  }
})
const page = await context.newPage()
page.setDefaultTimeout(40000)
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => {
  if (message.type() === 'error' && /shader|THREE\.WebGLProgram/i.test(message.text()))
    errors.push(message.text())
})
const stage = page.locator('#stage canvas')
const scene = page.locator('#scene-data')
const selector = page.getByLabel('Light', { exact: true })
const morphology = page.getByLabel('Morphology', { exact: true })
const matter = page.getByLabel('Matter', { exact: true })
const button = (name) => page.getByRole('button', { name, exact: true })
const frame = () =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
const snapshot = (name) =>
  stage.screenshot({
    path: name ? join(directory, name + '.png') : undefined,
    style: '.viewport-heading,.viewport-footer,.crosshair,.process {visibility:hidden !important}',
  })
const generation = () =>
  page.evaluate(() => window.requests.map((item) => [item.type, item.settings?.seed, item.id]))
async function ready() {
  await page.waitForFunction(
    () =>
      !document.querySelector('#photo').disabled &&
      /faces|particles/.test(document.querySelector('#scene-data').textContent),
  )
  await frame()
}
async function light(name) {
  const firstStrip =
    name === 'strip' &&
    (await page.evaluate(
      () =>
        !performance
          .getEntriesByType('resource')
          .some((entry) => entry.name.includes('RectAreaLightUniformsLib')),
    ))
  if (firstStrip) {
    await Promise.all([
      page.waitForResponse((response) => response.url().includes('RectAreaLightUniformsLib')),
      selector.selectOption(name),
    ])
  } else await selector.selectOption(name)
  await frame()
}
async function slider(name, value) {
  await page.getByRole('slider', { name, exact: true }).fill(String(value))
  await frame()
}
async function pose() {
  await button('Reset View').press('Space')
  await stage.evaluate((canvas) => {
    for (const key of [
      'ArrowRight',
      'ArrowRight',
      'ArrowRight',
      'ArrowRight',
      'ArrowRight',
      'ArrowUp',
      'ArrowUp',
    ]) {
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key }))
    }
  })
  await frame()
}
async function png(edge, mode, content) {
  const preview = mode === 'scene' ? await snapshot() : undefined
  await page.getByLabel('PNG background').selectOption(mode)
  await page.getByLabel('PNG long edge').selectOption(String(edge))
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 100000 }),
    button('Photo').press('Space', { timeout: 100000 }),
  ])
  const path = await file.path()
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  assert.equal(Math.max(info.width, info.height), edge)
  let clear = 0,
    translucent = 0,
    opaque = 0
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] === 0) clear++
    else if (data[i] === 255) opaque++
    else translucent++
  }
  if (mode === 'transparent') {
    assert(clear > 1000 && translucent > 1000)
    assert.equal(data[3], 0)
  } else assert.equal(clear + translucent, 0)
  console.log('PNG', content, info.width, info.height, (await stat(path)).size, {
    clear,
    translucent,
    opaque,
  })
  if (preview) {
    const pixels = (input) =>
      sharp(input).resize(320, 300, { fit: 'fill' }).removeAlpha().raw().toBuffer()
    const [a, b] = await Promise.all([pixels(preview), pixels(path)])
    const error = a.reduce((sum, channel, i) => sum + Math.abs(channel - b[i]), 0) / a.length
    assert(error < 8, 'scene PNG matches preview framing and exposure')
    console.log('Preview/export mean channel difference', error.toFixed(2), '/ 255')
  }
}

try {
  await page.goto(url)
  await ready()
  assert.equal(await selector.inputValue(), 'auto')
  await morphology.selectOption('aggregate')
  await ready()
  await button('Light settings').press('Space')

  const presets = ['neutral', 'diffuse', 'archive', 'single', 'underlight', 'strip', 'raw', 'backlit']
  for (const kind of ['chalk', 'alloy', 'inclusion', 'skin']) {
    await matter.selectOption(kind)
    await ready()
    await pose()
    const geometry = await generation()
    const camera = await page.evaluate(() => window.modelView)
    const shots = []
    for (const preset of presets) {
      await light(preset)
      const image = await snapshot(kind + '-' + preset)
      assert(
        !shots.some((prior) => prior.equals(image)),
        kind + ' ' + preset + ' has a distinct rendering',
      )
      shots.push(image)
      assert.deepEqual(
        await page.evaluate(() => window.modelView),
        camera,
        'the same object-to-camera transform',
      )
    }
    await light('neutral')
    const responses = []
    for (const value of [100, 50, 0]) {
      await slider('Reflection', value)
      responses.push(await snapshot(kind + '-reflection-' + value))
    }
    if (kind === 'alloy') {
      assert(!responses[0].equals(responses[1]) && !responses[1].equals(responses[2]))
    }
    await slider('Reflection', 100)
    assert(shots[0].equals(await snapshot()), 'restoring reflection restores the original rendering')
    assert.deepEqual(await generation(), geometry, 'no new analysis, seed, or mesh request')
    console.log('PASS fixed geometry lighting and reversible reflection', kind)
  }

  const existing = []
  for (const name of ['studio', 'neutral', 'soft', 'grazing', 'backlit']) {
    await light(name)
    const image = await snapshot()
    assert(!existing.some((entry) => entry.equals(image)))
    existing.push(image)
  }

  await light('neutral')
  await pose()
  const base = await snapshot()
  const generationBefore = await generation()
  await slider('Exposure', -1)
  assert(!base.equals(await snapshot()))
  await slider('Exposure', 0)
  await slider('Direction', 130)
  assert(!base.equals(await snapshot()))
  await slider('Direction', 0)
  assert(base.equals(await snapshot()))
  await light('auto')
  assert(base.equals(await snapshot()), 'Aggregate Auto resolves to Neutral')
  assert.deepEqual(await generation(), generationBefore)
  await light('archive')
  await morphology.selectOption('reverse')
  await ready()
  assert.equal(await selector.inputValue(), 'archive')
  const archive = await snapshot()
  await button('Reset Light').press('Space')
  assert.equal(await selector.inputValue(), 'auto')
  await frame()
  assert(!archive.equals(await snapshot()))
  const auto = await snapshot()
  await light('backlit')
  assert(auto.equals(await snapshot()), 'Reverse Auto resolves to Backlit')

  // Warm both shader variants before counting WebGL allocations under repeated light changes.
  await light('strip')
  await light('raw')
  await light('neutral')
  const metrics = await page.evaluate(() => window.gpu)
  const savedRequests = await generation()
  for (let i = 0; i < 15; i++) {
    await light('strip')
    await slider('Reflection', i * 6)
    await light('raw')
    await light('neutral')
  }
  assert.deepEqual(await page.evaluate(() => window.gpu), metrics)
  assert.deepEqual(await generation(), savedRequests)
  await button('Reset Light').press('Space')
  await frame()
  const beforeLoss = await snapshot()
  await stage.evaluate((canvas) => {
    window.lostContext = canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
    window.lostContext.loseContext()
  })
  await page
    .locator('#status')
    .filter({ hasText: /Graphics paused/ })
    .waitFor()
  await light('archive')
  await page.evaluate(() => window.lostContext.restoreContext())
  await ready()
  await light('auto')
  assert(
    beforeLoss.equals(await snapshot()),
    'restored context regenerates the same lighting and environment',
  )
  assert.deepEqual(await generation(), savedRequests)
  console.log('PASS stable allocations and context recovery', metrics)

  await matter.selectOption('inclusion')
  await ready()
  await pose()
  await page.getByText('Studio settings', { exact: true }).click()
  await light('underlight')
  await slider('Exposure', -0.3)
  await slider('Reflection', 36)
  await png(2048, 'transparent', 'Inclusion and Underlight')
  await light('strip')
  await png(2048, 'scene', 'Inclusion and Strip')
  await light('raw')
  await png(4096, 'transparent', 'Inclusion and Raw')
  const engines = [
    'Residue',
    'Sediment',
    'Fracture',
    'Anatomy',
    'Apparition',
    'Displacement',
    'Cast',
    'Effigy',
  ]
  for (const engine of engines) {
    await button(engine).press('Space')
    await ready()
    assert.equal(await selector.inputValue(), 'raw')
    await light('strip')
    await light('raw')
    if (engine === 'Cast' || engine === 'Effigy') {
      await page.getByLabel('Cast / Effigy form').selectOption('classic')
      await ready()
      await light('strip')
      await light('raw')
      await page.getByLabel('Cast / Effigy form').selectOption('regional')
      await ready()
    }
  }
  await button('Apparition').press('Space')
  await ready()
  await png(2048, 'scene', 'Apparition and Raw')
  await light('single')
  await slider('Direction', 125)
  await png(2048, 'transparent', 'Apparition and Single')
  console.log('PASS compatible classic engines and particles')

  const mobile = await browser.newContext({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  })
  try {
    const phone = await mobile.newPage()
    await phone.goto(url)
    const height = await phone.locator('#viewport').evaluate((el) => el.clientHeight)
    await phone.getByRole('tab', { name: 'Light', exact: true }).tap()
    await phone.getByRole('button', { name: 'Light settings', exact: true }).tap()
    assert(await phone.getByRole('slider', { name: 'Direction', exact: true }).isVisible())
    await phone.getByRole('combobox', { name: 'Light', exact: true }).selectOption('archive')
    assert(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.equal(await phone.locator('#viewport').evaluate((el) => el.clientHeight), height)
    console.log('PASS 375 px portrait touch layout')
  } finally {
    await mobile.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
