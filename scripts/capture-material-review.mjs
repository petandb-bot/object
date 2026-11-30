import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, extname, join, resolve } from 'node:path'

const [url, directory, ...photos] = process.argv.slice(2)
if (!url || !directory || photos.length < 2) {
  throw new Error(
    'Usage: node scripts/capture-material-review.mjs <app-url> <output-directory> <photo> <photo> …',
  )
}
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OBJECT_PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({
  executablePath: process.env.OBJECT_CHROMIUM,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const context = await browser.newContext({ viewport: { width: 1120, height: 820 } })
await context.addInitScript(() => {
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 })
  window.geometryRequests = 0
  const post = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (message, ...options) {
    if (message.type === 'form') window.geometryRequests++
    return post.call(this, message, ...options)
  }
})
if (process.env.OBJECT_REVIEW_SETUP) {
  await (await import(process.env.OBJECT_REVIEW_SETUP)).prepare(context)
}
await mkdir(directory, { recursive: true })
const page = await context.newPage()
page.setDefaultTimeout(30000)
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => {
  if (message.type() === 'error' && message.text().includes('Shader Error')) errors.push(message.text())
})
const stage = page.locator('#stage canvas')
const matter = page.getByLabel('Matter', { exact: true })
const engine = page.getByLabel('Morphology', { exact: true })
const button = (name) => page.getByRole('button', { name, exact: true })
const frame = () =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
async function ready() {
  await page.waitForFunction(
    () =>
      !document.querySelector('#photo').disabled &&
      document.querySelector('#scene-data').textContent.includes('faces'),
  )
  await frame()
}
async function capture(name) {
  return stage.screenshot({
    path: name ? join(directory, name + '.png') : undefined,
    style: '.viewport-heading,.viewport-footer,.crosshair { visibility: hidden !important; }',
  })
}
async function front() {
  await button('Reset View').press('Space')
  await frame()
}
async function orbit(n) {
  await stage.evaluate((canvas, count) => {
    for (let i = 0; i < count; i++)
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
  }, n)
  await frame()
}
async function log(name) {
  console.log(
    name,
    await page.locator('#scene-data').textContent(),
    await page.locator('#composition-data').textContent(),
  )
}

try {
  await page.goto(url)
  await ready()
  await engine.selectOption('aggregate')
  const six = []
  for (const kind of ['chalk', 'wax', 'skin', 'alloy', 'fiber', 'inclusion']) {
    await matter.selectOption(kind)
    await ready()
    await front()
    const png = await capture('material-' + kind + '-front')
    await orbit(20)
    assert(!png.equals(await capture('material-' + kind + '-side')))
    await orbit(19)
    assert(!png.equals(await capture('material-' + kind + '-back')))
    assert(!six.some((other) => png.equals(other)))
    six.push(png)
    await log(kind)
  }
  await front()
  const original = await capture()
  const before = await page.evaluate(() => window.geometryRequests)
  await button('Metal').press('Space')
  await ready()
  assert.equal(
    await page.evaluate(() => window.geometryRequests),
    before,
    'a Finish change reuses geometry',
  )
  assert(!original.equals(await capture()), 'a Finish change alters the rendered image')
  await button('Undo').press('Space')
  await ready()
  assert(original.equals(await capture()), 'Undo restores the previous Finish')
  await matter.selectOption('chalk')
  await ready()
  await button('Undo').press('Space')
  await ready()
  await front()
  assert.equal(await matter.inputValue(), 'inclusion')
  assert(original.equals(await capture()), 'Undo restores the seeded Matter geometry')
  await matter.selectOption('auto')
  await ready()
  console.log('Finish cache and Matter Undo passed')

  for (const [name, photo] of [
    ['sandstone'],
    ...photos.map((photo) => [basename(photo, extname(photo)), photo]),
  ]) {
    if (photo) {
      await page.locator('#file').setInputFiles(resolve(photo))
      await page
        .locator('#status')
        .filter({ hasText: /AI depth ready/ })
        .waitFor({ timeout: 120000 })
      await ready()
    }
    const forms = []
    for (const key of ['aggregate', 'negative', 'remains', 'reverse']) {
      await engine.selectOption(key)
      await ready()
      await front()
      const base = name + '-' + key
      const initial = await capture(base + '-a-front')
      assert(!forms.some((other) => initial.equals(other)))
      forms.push(initial)
      await orbit(20)
      assert(!initial.equals(await capture(base + '-a-side')))
      await orbit(19)
      assert(!initial.equals(await capture(base + '-a-back')))
      await front()
      await button('Mutate').press('Space')
      await ready()
      await front()
      assert(!initial.equals(await capture(base + '-b-front')))
      await orbit(39)
      await capture(base + '-b-back')
      await button('Undo').press('Space')
      await ready()
      await front()
      assert(initial.equals(await capture()), 'Undo restores ' + base)
      await log(base)
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
