import assert from 'node:assert/strict'
import { mkdir, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, extname, join, resolve } from 'node:path'

const [url, directory, ...sources] = process.argv.slice(2)
if (!url || !directory)
  throw new Error(
    'Usage: node scripts/capture-formation-review.mjs <app-url> <output-directory> <photo> …',
  )
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OBJECT_PLAYWRIGHT_MODULE || 'playwright')
const sharp = require('sharp')
const browser = await chromium.launch({
  executablePath: process.env.OBJECT_CHROMIUM,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const context = await browser.newContext({
  viewport: { width: 1090, height: 770 },
  acceptDownloads: true,
})
await context.addInitScript(() => {
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 })
  window.jobs = []
  const Original = window.Worker
  window.Worker = class extends Original {
    constructor(url, options) {
      super(url, options)
      if (String(url).includes('morphology')) window.morphology = this
    }
    postMessage(request, options) {
      if (request.type === 'form' || request.type === 'analysis') {
        window.jobs.push({ type: request.type, settings: request.settings, id: request.id })
      }
      super.postMessage(request, options)
    }
    set onmessage(callback) {
      super.onmessage = (event) => {
        if (event.data.type === 'form' && window.delayForm) {
          window.delayForm = false
          window.delayedReply = true
          setTimeout(() => {
            callback(event)
            window.deliveredOld = true
          }, 360)
        } else callback(event)
      }
    }
  }
  const gl = WebGL2RenderingContext.prototype
  const names = new WeakMap()
  const location = gl.getUniformLocation
  gl.getUniformLocation = function (program, name) {
    const result = location.call(this, program, name)
    if (result) names.set(result, name)
    return result
  }
  const matrix = gl.uniformMatrix4fv
  gl.uniformMatrix4fv = function (location, transpose, data, ...rest) {
    if (names.get(location) === 'modelViewMatrix') window.pose = Array.from(data)
    matrix.call(this, location, transpose, data, ...rest)
  }
})
if (process.env.OBJECT_REVIEW_SETUP) {
  await (await import(process.env.OBJECT_REVIEW_SETUP)).prepare(context)
}
await mkdir(directory, { recursive: true })
const page = await context.newPage()
page.setDefaultTimeout(45000)
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => {
  if (message.type() === 'error' && /shader|THREE\.WebGLProgram/i.test(message.text()))
    errors.push(message.text())
})
const mode = process.env.OBJECT_FORMATION_REVIEW ?? 'all'
const engines = ['accretion', 'excavation', 'negotiation', 'differentiation']
const button = (name) => page.getByRole('button', { name, exact: true })
const formation = page.getByLabel('Formation', { exact: true })
const morphology = page.getByLabel('Morphology', { exact: true })
const matter = page.getByLabel('Matter', { exact: true })
const light = page.getByLabel('Light', { exact: true })
const stage = page.locator('#stage canvas')
const metrics = page.locator('#composition-data')
const frame = () =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
const jobs = () => page.evaluate(() => window.jobs)
const view = () => page.evaluate(() => window.pose)
async function sameView(camera) {
  const current = await view()
  assert.equal(current.length, camera.length)
  assert(current.every((value, i) => Math.abs(value - camera[i]) < 1e-6), 'Age keeps the camera transform')
}

async function ready(tab = page) {
  await tab.waitForFunction(
    () =>
      !document.querySelector('#photo').disabled &&
      /faces|particles/.test(document.querySelector('#scene-data').textContent),
  )
  await tab.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  )
}
async function slider(name, value) {
  await page.getByRole('slider', { name, exact: true }).fill(String(value))
}
async function age(value) {
  await slider('Age', value)
  await ready()
  assert.match(await metrics.textContent(), new RegExp('Step ' + Math.round(value * 0.24) + '/24'))
}
async function capture(name) {
  return stage.screenshot({
    path: name ? join(directory, name + '.png') : undefined,
    style: '.viewport-heading,.viewport-footer,.crosshair,.process {visibility:hidden!important}',
  })
}
async function pose(turn = 5, tilt = 1) {
  await button('Reset View').press('Space')
  await orbit(turn, tilt)
}
async function orbit(turn, tilt = 0) {
  await stage.evaluate(
    (canvas, [turn, tilt]) => {
      for (let i = 0; i < turn; i++)
        canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
      for (let i = 0; i < tilt; i++)
        canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    },
    [turn, tilt],
  )
  await frame()
}
async function exportPng(size, label) {
  await page.getByLabel('PNG long edge').selectOption(String(size))
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 120000 }),
    button('Photo').press('Space', { timeout: 100000 }),
  ])
  const path = await file.path()
  const image = sharp(path)
  const metadata = await image.metadata()
  const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  assert(metadata.hasAlpha)
  assert.equal(Math.max(info.width, info.height), size)
  assert.equal(data[3], 0)
  let transparent = 0,
    translucent = 0,
    opaque = 0
  for (let i = 3; i < data.length; i += 4) {
    if (!data[i]) transparent++
    else if (data[i] === 255) opaque++
    else translucent++
  }
  assert(transparent > 1000 && translucent > 1000 && opaque > 1000)
  console.log('PNG', label, info.width, info.height, (await stat(path)).size, {
    transparent,
    translucent,
    opaque,
  })
}

try {
  await page.goto(url)
  await ready()
  await light.selectOption('archive')
  await button('Light settings').press('Space')
  await slider('Reflection', 0)
  if (mode !== 'checks') {
    for (const [name, path] of [
      ['sandstone'],
      ...sources.map((file) => [basename(file, extname(file)), file]),
    ]) {
      if (path) {
        await page.locator('#file').setInputFiles(resolve(path))
        await page
          .locator('#status')
          .filter({ hasText: /AI depth ready/ })
          .waitFor({ timeout: 120000 })
        await ready()
      }
      for (const engine of engines) {
        await formation.selectOption(engine)
        await ready()
        await age(100)
        await pose()
        const original = await capture(name + '-' + engine + '-a-100')
        const camera = await view()
        await age(35)
        assert(!original.equals(await capture(name + '-' + engine + '-a-35')))
        await sameView(camera)
        if (name === 'sandstone') {
          for (const value of [0, 10, 65]) {
            await age(value)
            await capture(name + '-' + engine + '-a-' + value)
            await sameView(camera)
          }
        }
        await age(100)
        assert(original.equals(await capture()), 'checkpoint returns to the same form')
        await button('Mutate').press('Space')
        await ready()
        assert(!original.equals(await capture(name + '-' + engine + '-b-100')))
        if (name === 'sandstone') {
          await age(35)
          await capture(name + '-' + engine + '-b-35')
          await button('Undo').press('Space')
          await ready()
        }
        await button('Undo').press('Space')
        await ready()
        assert(original.equals(await capture()), 'Undo restores the formation seed and Age')
        if (name === 'sandstone') {
          await orbit(15)
          await capture(name + '-' + engine + '-a-side')
          await orbit(19)
          await capture(name + '-' + engine + '-a-back')
        }
        console.log('PASS', name, engine, await metrics.textContent())
      }
    }
    await page.reload()
    await ready()
    await light.selectOption('archive')
    await button('Light settings').press('Space')
    await slider('Reflection', 0)
    await formation.selectOption('accretion')
    for (const role of ['chalk', 'wax', 'fiber', 'skin', 'alloy', 'inclusion']) {
      await matter.selectOption(role)
      await ready()
      await age(100)
      await pose()
      await capture('matter-' + role)
      console.log('MATTER', role, await metrics.textContent())
    }
  }

  if (mode !== 'images') {
    await formation.selectOption('excavation')
    await matter.selectOption('chalk')
    await ready()
    await age(65)
    await pose()
    const checkpoint = await capture()
    const before = await jobs()
    await light.selectOption('raw')
    await frame()
    assert(!checkpoint.equals(await capture()))
    await light.selectOption('archive')
    await button('Metal').press('Space')
    await ready()
    assert(!checkpoint.equals(await capture()))
    await button('Undo').press('Space')
    await ready()
    assert(checkpoint.equals(await capture()))
    assert.deepEqual(await jobs(), before, 'Finish and Light reuse the existing simulation and mesh')

    await page.evaluate(() => {
      window.delayForm = true
    })
    await slider('Age', 10)
    await page.waitForFunction(() => window.delayedReply === true)
    await slider('Age', 81)
    await slider('Age', 35)
    await slider('Age', 65)
    await page.waitForFunction(() => window.deliveredOld)
    await ready()
    assert(checkpoint.equals(await capture()), 'an obsolete response cannot replace the latest stage')
    const after = await jobs()
    assert.equal(
      after.filter((job) => job.type === 'analysis').length,
      before.filter((job) => job.type === 'analysis').length,
    )
    assert(after.length - before.length <= 2)
    const ageBefore = await capture()
    await age(35)
    await button('Undo').press('Space')
    await ready()
    assert.equal(await page.getByRole('slider', { name: 'Age', exact: true }).inputValue(), '65')
    assert(ageBefore.equals(await capture()))
    await page.evaluate(() => window.morphology.dispatchEvent(new Event('error')))
    await age(35)
    await age(65)
    assert(ageBefore.equals(await capture()), 'Worker restarts from the last analyzed image')
    assert.equal(
      (await jobs()).filter((job) => job.type === 'analysis').length,
      after.filter((job) => job.type === 'analysis').length + 1,
    )
    console.log('PASS stale response, slider debounce, seed, Age history and Worker recovery')

    await formation.selectOption('differentiation')
    await matter.selectOption('inclusion')
    await ready()
    await age(65)
    await pose()
    await page.getByText('Studio settings', { exact: true }).click()
    await page.getByLabel('PNG background').selectOption('transparent')
    await exportPng(2048, 'Archive, Age 65')
    await light.selectOption('raw')
    await frame()
    await exportPng(4096, 'Raw, Age 65')

    for (const engine of ['aggregate', 'negative', 'remains', 'reverse']) {
      await morphology.selectOption(engine)
      await ready()
      assert(await page.locator('#age-control').isHidden())
    }
    for (const engine of [
      'Residue',
      'Sediment',
      'Fracture',
      'Anatomy',
      'Apparition',
      'Displacement',
      'Cast',
      'Effigy',
    ]) {
      await button(engine).press('Space')
      await ready()
      assert(await page.locator('#age-control').isHidden())
      if (engine === 'Cast' || engine === 'Effigy') {
        await page.getByLabel('Cast / Effigy form').selectOption('classic')
        await ready()
        assert(await page.locator('#matter-controls').isHidden())
        await page.getByLabel('Cast / Effigy form').selectOption('regional')
        await ready()
      }
    }
    console.log('PASS all 12 existing engines and both Classic forms')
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
      for (const engine of engines) {
        await phone.getByRole('combobox', { name: 'Engine', exact: true }).selectOption(engine)
        await ready(phone)
        const result = await phone.locator('#composition-data').textContent()
        assert.match(result, /grid 39/)
        console.log('COMPACT', engine, result)
      }
      assert(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      assert.equal(await phone.locator('#viewport').evaluate((el) => el.clientHeight), height)
    } finally {
      await mobile.close()
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
