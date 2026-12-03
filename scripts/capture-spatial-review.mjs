import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const [stable, spatial, directory, portrait, architecture, object, texture, lowContrast] =
  process.argv.slice(2)
if (!lowContrast)
  throw new Error(
    'Usage: node scripts/capture-spatial-review.mjs <stable-url> <spatial-url> <output> <portrait> <architecture> <object> <texture> <low-contrast>',
  )

const { chromium } = createRequire(import.meta.url)(
  process.env.OBJECT_PLAYWRIGHT_MODULE || 'playwright',
)
const browser = await chromium.launch({
  executablePath: process.env.OBJECT_CHROMIUM,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
await mkdir(directory, { recursive: true })
const records = []
const benchmarking = process.env.OBJECT_SPATIAL_BENCHMARK === '1'
const formation = ['accretion', 'excavation', 'negotiation', 'differentiation']
const sample = ['cast', 'effigy', 'aggregate', 'negative', 'remains', 'reverse', ...formation]
const sets = [
  ['sandstone', undefined, sample],
  ['portrait', portrait, ['effigy', 'negative']],
  ['architecture', architecture, ['cast', 'negative', 'reverse']],
  ['object', object, ['aggregate', 'negotiation']],
  ['texture', texture, ['remains', 'excavation']],
  ['low-contrast', lowContrast, ['negative', 'differentiation']],
]

async function review(url, version, compact = false, trial = 0) {
  const viewport = compact ? { width: 375, height: 812 } : { width: 1090, height: 770 }
  const context = await browser.newContext({ viewport, isMobile: compact, hasTouch: compact })
  const errors = []
  await context.addInitScript(() =>
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }),
  )
  if (process.env.OBJECT_REVIEW_SETUP)
    await (await import(process.env.OBJECT_REVIEW_SETUP)).prepare(context)
  const page = await context.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(60000)
  const by = (name) => page.getByLabel(name, { exact: true })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const stage = page.locator('#stage canvas')
  const frame = () =>
    page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  const ready = () =>
    page.waitForFunction(
      () =>
        !document.querySelector('#photo').disabled &&
        /faces|particles/.test(document.querySelector('#scene-data').textContent),
    )
  const rotate = async (steps) => {
    await button('Reset View').press('Space')
    await stage.evaluate((canvas, count) => {
      for (let i = 0; i < count; i++)
        canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    }, steps)
    await frame()
  }
  const capture = async (name) => {
    await frame()
    await stage.screenshot({
      path: join(directory, version + '-' + name + '.png'),
      scale: 'css',
      style: '.viewport-heading,.viewport-footer,.crosshair,.process{visibility:hidden!important}',
    })
  }
  const measure = async (source, engine, action, tier) => {
    const details = await page.locator('#composition-data').textContent()
    const faces = await page.locator('#scene-data').textContent()
    const [, grid, ms] = details.match(/grid (\d+) · (\d+) ms/)
    const advanced = details.match(/(\d+) simulated/)
    const record = {
      version,
      tier,
      source,
      engine,
      action,
      grid: Number(grid),
      ms: Number(ms),
      faces: Number(faces.match(/([\d,]+) faces/)[1].replaceAll(',', '')),
      ...(advanced && { advanced: Number(advanced[1]) }),
    }
    records.push(record)
    return record
  }
  const age = async (value) => {
    await by('Age').fill(String(value))
    await ready()
    assert.match(
      await page.locator('#composition-data').textContent(),
      new RegExp('Step ' + Math.round(value * 0.24) + '/24'),
    )
  }

  try {
    await page.goto(url)
    await ready()
    if (benchmarking) {
      const tier = compact ? 'compact' : 'standard'
      for (const engine of ['aggregate', 'negotiation']) {
        const selector = compact
          ? page.locator('#mobile-engine')
          : by(formation.includes(engine) ? 'Formation' : 'Morphology')
        await selector.selectOption(engine)
        await ready()
        await measure('sandstone', engine, 'first', tier)
        await button('Mutate').press('Space')
        await ready()
        await measure('sandstone', engine, 'mutate', tier)
        await button('Undo').press('Space')
        await ready()
        if (formation.includes(engine)) {
          await age(65)
          const cached = await measure('sandstone', engine, 'cached-age', tier)
          assert.equal(cached.advanced, 0)
        }
      }
      console.log('PASS', version, tier, 'trial', trial)
      assert.deepEqual(errors, [])
      return
    }

    await by('Light').selectOption('archive')
    await button('Light settings').press('Space')
    await by('Reflection').fill('0')
    for (const [source, photo, engines] of sets) {
      if (photo) {
        await page.locator('#file').setInputFiles(resolve(photo))
        await page
          .locator('#status')
          .filter({ hasText: /AI depth ready/ })
          .waitFor({ timeout: 120000 })
        await ready()
      }
      for (const engine of engines) {
        const name = source + '-' + engine
        const dynamic = formation.includes(engine)
        if (engine === 'cast' || engine === 'effigy') {
          await button(engine[0].toUpperCase() + engine.slice(1)).press('Space')
        } else {
          await by(dynamic ? 'Formation' : 'Morphology').selectOption(engine)
        }
        await ready()
        await rotate(4)
        await capture(name + '-front')
        if (source === 'sandstone' && ['negative', 'reverse', 'negotiation'].includes(engine)) {
          await rotate(19)
          await capture(name + '-side')
          await rotate(38)
          await capture(name + '-rear')
        }
        if (dynamic && source === 'sandstone') {
          await rotate(4)
          for (const value of [0, 35]) {
            await age(value)
            await capture(name + '-age-' + value)
          }
          await age(100)
        }
        if (
          (source === 'sandstone' && ['aggregate', 'negotiation'].includes(engine)) ||
          source === 'low-contrast'
        ) {
          await button('Mutate').press('Space')
          await ready()
          await capture(name + '-b')
          await button('Undo').press('Space')
          await ready()
        }
        if (source === 'sandstone' && engine === 'aggregate') {
          for (const matter of ['wax', 'fiber']) {
            await by('Matter').selectOption(matter)
            await ready()
            await rotate(4)
            await capture(name + '-' + matter)
          }
          await by('Matter').selectOption('auto')
          await ready()
        }
      }
      console.log('PASS', version, source, engines.join(', '))
    }
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

const versions = [
  [stable, 'stable'],
  [spatial, 'spatial'],
]
try {
  if (benchmarking) {
    for (const compact of [false, true]) {
      for (let trial = 1; trial <= 3; trial++) {
        const order = trial % 2 ? versions : versions.slice().reverse()
        for (const [url, version] of order) await review(url, version, compact, trial)
      }
    }
    await writeFile(join(directory, 'metrics.json'), JSON.stringify(records, null, 2) + '\n')
  } else {
    for (const [url, version] of versions) await review(url, version)
  }
} finally {
  await browser.close()
}
