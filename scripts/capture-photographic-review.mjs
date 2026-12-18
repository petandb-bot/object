import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const [baseline, current, output, portrait, architecture, object, overlap, muted, texture] =
  process.argv.slice(2)
if (!muted) {
  throw new Error(
    'Usage: node scripts/capture-photographic-review.mjs <baseline> <current> <output> <portrait> <architecture> <object> <overlap> <muted> [texture]',
  )
}
const { chromium } = createRequire(import.meta.url)(
  process.env.OBJECT_PLAYWRIGHT_MODULE || 'playwright',
)
const browser = await chromium.launch({
  executablePath: process.env.OBJECT_CHROMIUM,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
await mkdir(output, { recursive: true })
const formation = ['accretion', 'excavation', 'negotiation', 'differentiation']
const aesthetic = process.env.OBJECT_AESTHETIC === '1'
const sources = [
  ['sandstone', undefined, ['cast', 'reverse', 'aggregate', 'negative', ...formation]],
  ['portrait', portrait, ['cast', 'effigy']],
  ['architecture', architecture, ['cast', 'reverse']],
  ['object', object, ['cast', 'aggregate']],
  ['overlap', overlap, ['cast', 'negative', 'remains']],
  ['muted', muted, ['cast', 'negative']],
  ...(aesthetic && texture ? [['texture', texture, ['remains', 'aggregate']]] : []),
]
const fixtures = process.env.OBJECT_REVIEW_SETUP
const mode = process.env.OBJECT_PHOTO_BUILD
const benchmark = process.env.OBJECT_PHOTO_BENCHMARK === '1'
const selected = process.env.OBJECT_PHOTO_SOURCES?.split(',')

async function review(url, version, compact = false, records = []) {
  const context = await browser.newContext({
    viewport: compact ? { width: 375, height: 812 } : { width: 1090, height: 770 },
    isMobile: compact,
    hasTouch: compact,
  })
  try {
    if (fixtures) await (await import(fixtures)).prepare(context)
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 })
      const Original = window.Worker
      window.review = { analysis: 0, formRequests: 0 }
      window.Worker = class extends Original {
        constructor(url, options) {
          super(url, options)
          this.analysis = String(url).includes('morphology')
          this.depth = /\/depth[-.]/.test(String(url))
          this.addEventListener('message', ({ data }) => {
            if (this.analysis && data.type === 'analysis') {
              window.review.analysis++
              window.review.preview = data.preview
              window.review.applied = data.revision
            }
            if (this.depth && data.type === 'result') {
              window.review.model = {
                width: data.width,
                height: data.height,
                backend: data.backend,
                elapsed: performance.now() - this.start,
              }
            }
          })
        }
        postMessage(request, transfer) {
          if (this.analysis && request.type === 'analysis') {
            window.review.features = request.features
            window.review.requested = request.revision
          }
          if (this.analysis && request.type === 'form') {
            window.review.formRequests++
            window.review.settings = request.settings
          }
          if (this.depth) this.start = performance.now()
          super.postMessage(request, transfer)
        }
      }
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.setDefaultTimeout(75000)
    const by = (name) => page.getByLabel(name, { exact: true })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const canvas = page.locator('#stage canvas')
    const ready = () =>
      page.waitForFunction(
        () =>
          !document.querySelector('#photo').disabled &&
          /faces|particles/.test(document.querySelector('#scene-data').textContent),
      )
    const frame = () =>
      page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      )
    const settings = page.locator('.settings')
    const open = async (dialog) => {
      if (!(await dialog.evaluate((el) => el.open)))
        await dialog.locator(':scope > summary').click()
    }
    const snap = async (name, angle = 4) => {
      await button('Reset View').press('Space')
      await canvas.evaluate((stage, steps) => {
        for (let i = 0; i < steps; i++)
          stage.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
      }, angle)
      await frame()
      return canvas.screenshot({
        path: name && join(output, version + '-' + name + '.png'),
        scale: 'css',
        style:
          '.viewport-heading,.viewport-footer,.crosshair,.process{visibility:hidden!important}',
      })
    }
    const age = async (value) => {
      await by('Age').fill(String(value))
      await ready()
      assert.match(
        await page.locator('#composition-data').textContent(),
        new RegExp('Step ' + Math.round(value * 0.24) + '/24'),
      )
    }
    const pick = async (engine) => {
      if (compact) await page.locator('#mobile-engine').selectOption(engine)
      else if (engine === 'cast' || engine === 'effigy')
        await button(engine[0].toUpperCase() + engine.slice(1)).press('Space')
      else await by(formation.includes(engine) ? 'Formation' : 'Morphology').selectOption(engine)
      await ready()
      const text = await page.locator('#composition-data').textContent()
      assert.match(text, /\d+ parts · grid \d+ · \d+ ms/)
    }
    const metrics = async (source, engine, operation) => {
      const [fields, count] = await Promise.all(
        ['#composition-data', '#scene-data'].map((id) => page.locator(id).textContent()),
      )
      const [, grid, ms] = fields.match(/grid (\d+) · (\d+) ms/)
      records.push({
        version,
        source,
        engine,
        operation,
        settings: await page.evaluate(() => window.review.settings),
        compact,
        ms: Number(ms),
        grid: Number(grid),
        faces: Number(count.match(/([\d,]+) faces/)[1].replaceAll(',', '')),
      })
    }
    const readPhoto = async (path) => {
      const old = await page.evaluate(() => window.review.analysis)
      await page.locator('#file').setInputFiles(resolve(path))
      await page
        .locator('#status')
        .filter({ hasText: /AI depth ready/ })
        .waitFor({ timeout: 240000 })
      // With a real upload, approximate depth is installed first.
      await page.waitForFunction(
        (previous) =>
          window.review.analysis > previous && window.review.applied === window.review.requested,
        old,
      )
      await ready()
    }
    const diagnostics = async (name) => {
      await open(settings)
      await open(page.locator('#analysis-details'))
      const regionMap = page.locator('#analysis-map')
      await regionMap.screenshot({ path: join(output, version + '-' + name + '-regions.png') })
      const depth = page.locator('#analysis-depth')
      const path = join(output, version + '-' + name + '-depth.png')
      if (await depth.count()) await depth.screenshot({ path })
      else {
        const png = await page.evaluate(() => {
          const { width, height, depth } = window.review.features
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const ctx = canvas.getContext('2d')
          const data = ctx.createImageData(width, height)
          for (let i = 0; i < depth.length; i++) {
            data.data[i * 4] =
              data.data[i * 4 + 1] =
              data.data[i * 4 + 2] =
                Math.round(depth[i] * 255)
            data.data[i * 4 + 3] = 255
          }
          ctx.putImageData(data, 0, 0)
          return canvas.toDataURL().split(',')[1]
        })
        await writeFile(path, Buffer.from(png, 'base64'))
      }
      await settings.locator(':scope > summary').click()
    }

    await page.goto(url)
    await ready()
    await page.waitForFunction(() => window.review.preview)
    if (!benchmark) await page.locator('#lighting').selectOption('archive')
    const cases = benchmark
      ? [['sandstone'], ['overlap', overlap], ['architecture', architecture]]
      : sources
    for (const [source, photo, engines] of cases) {
      if (selected && !selected.includes(source)) continue
      if (photo) await readPhoto(photo)
      const analysis = await page.evaluate(() => {
        const { preview, model, features } = window.review
        return {
          ms: preview.analysisMs,
          size: [preview.width, preview.height],
          regions: preview.regions.length,
          detail: [
            preview.depth?.width ?? features.width,
            preview.depth?.height ?? features.height,
          ],
          ordered: preview.links.filter((x) => x.occlusion).length,
          model,
        }
      })
      records.push({ version, source, operation: 'analysis', compact, ...analysis })
      if (benchmark) {
        for (const engine of ['cast', 'aggregate', 'negotiation']) {
          await pick(engine)
          await metrics(source, engine, 'first')
          await button('Mutate').press('Space')
          await ready()
          await metrics(source, engine, 'mutate')
          await button('Undo').press('Space')
          await ready()
          await page.locator('#integrity').fill('82')
          await ready()
          await metrics(source, engine, 'parameter')
          await button('Undo').press('Space')
          await ready()
        }
      } else {
        if (!aesthetic) await diagnostics(source)
        for (const engine of engines) {
          await pick(engine)
          const name = source + '-' + engine
          if (aesthetic) await metrics(source, engine, 'first')
          if (engine === 'cast' || aesthetic) {
            await snap(name + '-original')
            const before = await page.evaluate(() => window.review.formRequests)
            await button('Pale').press('Space')
            await button('Grain texture').press('Space')
            await snap(name + '-pale')
            assert.equal(await page.evaluate(() => window.review.formRequests), before)
            if (aesthetic && source === 'sandstone' && ['negative', 'aggregate'].includes(engine)) {
              for (let i = 1; i <= 2; i++) {
                await button('Mutate').press('Space')
                await ready()
                await metrics(source, engine, 'mutation-' + i)
                await snap(name + '-seed-' + i)
              }
              for (let i = 0; i < 2; i++) {
                await button('Undo').press('Space')
                await ready()
              }
            }
            await button('Original').press('Space')
            await button('Photo texture').press('Space')
          } else await snap(name + '-original')
          if (source === 'sandstone' && ['reverse', 'negative'].includes(engine)) {
            await snap(name + '-side', 19)
            await snap(name + '-rear', 38)
          }
          if (source === 'sandstone' && engine === 'aggregate') {
            await button('Mutate').press('Space')
            await ready()
            await snap(name + '-mutation')
            await button('Undo').press('Space')
            await ready()
            for (const matter of ['chalk', 'wax', 'skin', 'alloy', 'fiber', 'inclusion']) {
              await by('Matter').selectOption(matter)
              await ready()
              await snap(name + '-' + matter)
            }
            await by('Matter').selectOption('auto')
            await ready()
          }
          if (source === 'sandstone' && formation.includes(engine)) {
            for (const value of aesthetic ? [0, 50] : [0, 35]) {
              await age(value)
              await snap(name + '-age-' + value)
            }
            await age(100)
          }
        }
      }
      console.log(
        'PASS',
        version,
        compact ? 'compact' : 'standard',
        source,
        analysis.model
          ? analysis.model.backend + ' ' + analysis.model.width + '×' + analysis.model.height
          : 'bundled',
      )
    }
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

const builds = [
  [baseline, 'before'],
  [current, 'after'],
].filter(([, version]) => !mode || mode === version)
try {
  if (benchmark) {
    const records = []
    for (const compact of [false, true]) {
      for (const [url, version] of builds) await review(url, version, compact, records)
    }
    await writeFile(join(output, 'benchmark.json'), JSON.stringify(records, null, 2) + '\n')
  } else {
    for (const [url, version] of builds) {
      const records = []
      await review(url, version, false, records)
      await writeFile(
        join(output, version + '-analysis.json'),
        JSON.stringify(records, null, 2) + '\n',
      )
    }
  }
} finally {
  await browser.close()
}
