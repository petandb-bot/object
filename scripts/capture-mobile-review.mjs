import assert from 'node:assert/strict'
import { mkdir, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const [url, directory, photo] = process.argv.slice(2)
if (!url || !directory)
  throw new Error('Usage: node scripts/capture-mobile-review.mjs <app-url> <output-directory> [photo]')
const require = createRequire(import.meta.url)
const { chromium, webkit } = require(process.env.OBJECT_PLAYWRIGHT_MODULE || 'playwright')
const sharp = require('sharp')
const engine = process.env.OBJECT_MOBILE_BROWSER === 'webkit' ? 'webkit' : 'chromium'
const browser =
  engine === 'webkit'
    ? await webkit.launch()
    : await chromium.launch({
        executablePath: process.env.OBJECT_CHROMIUM,
        args: [
          '--use-gl=angle',
          '--use-angle=swiftshader',
          '--enable-unsafe-swiftshader',
          '--use-fake-device-for-media-stream',
          '--use-fake-ui-for-media-stream',
        ],
      })
await mkdir(directory, { recursive: true })
const errors = []
function listen(page) {
  page.setDefaultTimeout(45000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && /shader|THREE\.WebGLProgram/i.test(message.text()))
      errors.push(message.text())
  })
}
async function context(width, height, mobile = true) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    acceptDownloads: true,
  })
  await ctx.addInitScript(() => {
    window.messages = []
    window.bufferWrites = 0
    const Original = window.Worker
    window.Worker = class extends Original {
      postMessage(request, options) {
        if (request.type === 'form') window.messages.push(request.settings)
        super.postMessage(request, options)
      }
      set onmessage(callback) {
        super.onmessage = (event) => {
          if (window.delayForm && event.data.type === 'form') {
            window.delayForm = false
            setTimeout(() => callback(event), 420)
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
    gl.uniformMatrix4fv = function (location, transpose, values, ...args) {
      // 深度用の投影カメラを除き、画面に描くカメラだけを記録する。
      if (names.get(location) === 'modelViewMatrix' && !this.getParameter(this.DRAW_FRAMEBUFFER_BINDING))
        window.pose = Array.from(values)
      matrix.call(this, location, transpose, values, ...args)
    }
  })
  if (process.env.OBJECT_REVIEW_SETUP)
    await (await import(process.env.OBJECT_REVIEW_SETUP)).prepare(ctx)
  return ctx
}
const button = (page, name) => page.getByRole('button', { name, exact: true })
const tab = (page, name) => page.getByRole('tab', { name, exact: true })
const by = (page, name) => page.getByLabel(name, { exact: true })
const pane = '#panel-controls'
const stage = '#stage canvas'
const frame = (page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
async function ready(page) {
  await page.waitForFunction(
    () =>
      !document.querySelector('#photo').disabled &&
      /faces|particles/.test(document.querySelector('#scene-data').textContent),
  )
  await frame(page)
}
async function start(page) {
  listen(page)
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
  await ready(page)
}
async function verifyProjectionRecovery(page) {
  const status = page.locator('#status')
  const previous = await status.textContent()
  const projection = button(page, 'Projection')
  await page.locator(stage).evaluate((canvas) => {
    const gl = canvas.getContext('webgl2')
    const check = gl.checkFramebufferStatus
    gl.checkFramebufferStatus = () => {
      gl.checkFramebufferStatus = check
      return gl.FRAMEBUFFER_UNSUPPORTED
    }
  })
  await projection.tap()
  assert.equal(await button(page, 'Material').getAttribute('aria-pressed'), 'true')
  assert.match(await status.textContent(), /Projection unavailable/)
  await projection.tap()
  assert.equal(await projection.getAttribute('aria-pressed'), 'true')
  assert.equal(await status.textContent(), previous)
  assert(await by(page, 'Photo Presence').isVisible())
  assert(await by(page, 'Transfer Coverage').isHidden())
  await button(page, 'Transfer').tap()
  await reachable(page, '#coverage')
  await button(page, 'Skin').tap()
  assert.equal(await button(page, 'Skin').getAttribute('aria-pressed'), 'true')
  assert(await by(page, 'Transfer Coverage').isHidden())
  await reachable(page, '#presence')
  await button(page, 'Material').tap()
  console.log('PASS', engine, 'projection fallback, retry and transfer controls')
}

async function settings(page) {
  const summary = page.locator('.settings > summary')
  if (!(await summary.evaluate((el) => el.parentElement.open))) await summary.click()
}
async function bounds(page, selectors) {
  const result = await page.evaluate((selectors) => {
    const width = document.documentElement.clientWidth
    const height = innerHeight
    const rects = Object.fromEntries(
      selectors.map((selector) => {
        const el = document.querySelector(selector)
        const r = el?.getBoundingClientRect()
        return [
          selector,
          r && {
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          },
        ]
      }),
    )
    return {
      width,
      height,
      scroll: document.documentElement.scrollWidth,
      pageHeight: document.documentElement.scrollHeight,
      rects,
    }
  }, selectors)
  assert(result.scroll <= result.width + 1, 'document horizontal overflow')
  for (const [selector, r] of Object.entries(result.rects)) {
    assert(r?.width > 0 && r?.height > 0, selector + ' is visible')
    assert(r.left >= -1 && r.right <= result.width + 1, selector + ' fits the screen')
  }
  return result
}
async function reachable(page, selector, withinPanel = true) {
  await page.locator(selector).scrollIntoViewIfNeeded()
  const box = await page.locator(selector).boundingBox()
  const panel = await page.locator(withinPanel ? pane : 'body').boundingBox()
  assert(
    box.y >= Math.max(0, panel.y) - 1 &&
      box.y + box.height <= Math.min(panel.y + panel.height, page.viewportSize().height) + 1,
    selector + ' can be reached',
  )
  await bounds(page, [selector])
}
async function capture(page, name) {
  await frame(page)
  await page.screenshot({ path: join(directory, name + '.png') })
}
async function view(page) {
  return page.evaluate(() => window.pose)
}
async function sameView(page, expected) {
  const actual = await view(page)
  assert.equal(actual.length, expected.length)
  assert(
    actual.every((value, i) => Math.abs(value - expected[i]) < 0.00001),
    'camera transform is preserved',
  )
}

const widths = [
  [320, 568],
  [360, 640],
  [375, 667],
  [390, 844],
  [393, 852],
  [402, 874],
  [414, 896],
  [430, 932],
  [440, 956],
]
try {
  if (process.env.OBJECT_MOBILE_REVIEW !== 'interactions') {
    for (const [width, height] of widths) {
      const ctx = await context(width, height)
      try {
        const page = await ctx.newPage()
        await start(page)
        const primary = [
          '#open',
          '#camera',
          '#photo',
          '#mobile-engine',
          '#mutate',
          '#undo',
          '#viewport',
          '.panel',
        ]
        const initial = await bounds(page, primary)
        const r = initial.rects
        assert.equal(initial.width, width)
        assert(initial.pageHeight <= height + 1, 'normal portrait layout stays on screen')
        for (const id of primary.slice(0, 6)) {
          assert(r[id].bottom <= height && r[id].top >= 0)
          assert(r[id].height >= 44 && r[id].width >= 44)
        }
        assert.equal(r['#photo'].right, r['#viewport'].right)
        assert.equal(r['#viewport'].width, r['.panel'].width)
        assert(r['#viewport'].height / height >= 0.4 && r['#viewport'].height / height <= 0.5)
        assert.equal(await page.locator('#mobile-engine').inputValue(), 'sediment')
        assert(await by(page, 'Morphology').isHidden())
        assert(await by(page, 'Formation').isHidden())
        assert(await button(page, 'Undo').isDisabled())
        await reachable(page, '#depth')
        if ([320, 393, 430].includes(width)) await capture(page, 'width-' + width)
        await tab(page, 'Surface').tap()
        await reachable(page, '[data-texture="grain"]')
        await tab(page, 'Light').tap()
        assert(await by(page, 'Exposure').isHidden())
        await button(page, 'Light settings').tap()
        await reachable(page, '#light-exposure')
        await settings(page)
        for (const selector of ['#background', '#png-background', '#resolution', '#depth-open'])
          await reachable(page, selector)
        assert.deepEqual((await bounds(page, primary)).rects['#viewport'], r['#viewport'])
        assert.equal(await page.evaluate(() => scrollY), 0, 'only the panel scrolls')
        console.log(
          'PASS',
          engine,
          width + '×' + height,
          r['#viewport'].height + 'px viewport',
          'all primary and secondary controls fit',
        )
        if (width === 320) {
          await page.evaluate(() => {
            const style = document.documentElement.style
            style.setProperty('--safe-top', '38px')
            style.setProperty('--safe-bottom', '22px')
            style.setProperty('--mobile-left', '26px')
            style.setProperty('--mobile-right', '20px')
          })
          await tab(page, 'Form').tap()
          await reachable(page, '#depth')
          const inset = await bounds(page, primary)
          assert.equal(inset.rects['#viewport'].left, 26)
          assert.equal(inset.rects['#photo'].right, width - 20)
          assert(inset.rects['#open'].top >= 38)
          assert.equal(await page.evaluate(() => scrollY), 0)
          console.log('PASS', engine, 'compact portrait with simulated safe-area insets')
        }
      } finally {
        await ctx.close()
      }
    }

    const short = await context(320, 460)
    try {
      const page = await short.newPage()
      await start(page)
      assert((await bounds(page, ['#open', '#camera', '#photo', '#viewport'])).pageHeight > 460)
      await settings(page)
      await reachable(page, '#depth-open', false)
      console.log('PASS', engine, 'short viewport uses full page scrolling')
    } finally {
      await short.close()
    }
  }

  const phone = await context(393, 852)
  try {
    if (engine === 'chromium' && photo) await phone.grantPermissions(['camera'])
    const page = await phone.newPage()
    await start(page)
    const selector = page.locator('#mobile-engine')
    const groups = await selector
      .locator('optgroup')
      .evaluateAll((items) => items.map((group) => [group.label, group.children.length]))
    assert.deepEqual(groups, [
      ['Engine', 8],
      ['Morphology', 4],
      ['Formation', 4],
    ])
    const modes = await selector
      .locator('option')
      .evaluateAll((items) => items.map((option) => option.value))
    for (const mode of modes) {
      await selector.selectOption(mode)
      await ready(page)
      assert.equal(await selector.inputValue(), mode)
    }
    await selector.selectOption('negative')
    await ready(page)
    await capture(page, 'engine')

    await selector.selectOption('differentiation')
    await ready(page)
    await by(page, 'Age').fill('65')
    await ready(page)
    await capture(page, 'age')
    await by(page, 'Mass').fill('74')
    await ready(page)
    await tab(page, 'Surface').tap()
    await by(page, 'Matter').selectOption('inclusion')
    await ready(page)
    await capture(page, 'surface')
    await tab(page, 'Light').tap()
    await button(page, 'Light settings').tap()
    await page.getByRole('combobox', { name: 'Light', exact: true }).selectOption('archive')
    await by(page, 'Exposure').fill('-0.4')
    await by(page, 'Reflection').fill('36')
    await by(page, 'Direction').fill('70')
    await capture(page, 'light')
    await tab(page, 'Form').tap()
    assert.equal(await by(page, 'Age').inputValue(), '65')
    assert.equal(await by(page, 'Mass').inputValue(), '74')

    await page.evaluate(() => {
      window.sculptureCanvas = document.querySelector('#stage canvas')
      new MutationObserver((changes) => {
        window.bufferWrites += changes.length
      }).observe(window.sculptureCanvas, { attributes: true, attributeFilter: ['width', 'height'] })
    })
    const camera = await view(page)
    const requests = await page.evaluate(() => window.messages.length)
    const sculpture = await page.locator('#viewport').boundingBox()
    await tab(page, 'Surface').tap()
    await verifyProjectionRecovery(page)
    await tab(page, 'Surface').press('ArrowRight')
    assert.equal(await tab(page, 'Light').getAttribute('aria-selected'), 'true')
    await button(page, 'Light settings').tap()
    assert(await by(page, 'Exposure').isHidden())
    assert.equal(await button(page, 'Light settings').getAttribute('aria-expanded'), 'false')
    await button(page, 'Light settings').tap()
    assert.equal(await by(page, 'Exposure').inputValue(), '-0.4')
    assert.equal(await by(page, 'Reflection').inputValue(), '36')
    assert.equal(await by(page, 'Direction').inputValue(), '70')
    await frame(page)
    await sameView(page, camera)
    assert.deepEqual(await page.locator('#viewport').boundingBox(), sculpture)
    assert.equal(await page.evaluate(() => window.messages.length), requests)
    assert(
      await page.evaluate(
        () =>
          document.querySelector('#stage canvas') === window.sculptureCanvas && !window.bufferWrites,
      ),
    )
    console.log('PASS', engine, 'tabs preserve camera, canvas size and worker state')

    await page.evaluate(() => {
      window.delayForm = true
    })
    await button(page, 'Mutate').tap()
    await page.locator('#viewport[aria-busy="true"]').waitFor()
    assert(await button(page, 'Mutate').isDisabled())
    await ready(page)
    const mutated = await page.evaluate(() => window.messages.at(-1).seed)
    await button(page, 'Undo').tap()
    await ready(page)
    assert.notEqual(await page.evaluate(() => window.messages.at(-1).seed), mutated)
    console.log('PASS', engine, 'Mutate, busy state and Undo')

    await tab(page, 'Form').tap()
    await settings(page)
    await reachable(page, '#png-background')
    await capture(page, 'settings')
    await by(page, 'PNG background').selectOption('transparent')
    if (engine === 'chromium') {
      const before = await page.locator(stage).evaluate((el) => [el.width, el.height])
      const cameraBefore = await view(page)
      for (const size of [2048, 4096]) {
        await by(page, 'PNG long edge').selectOption(String(size))
        const [file] = await Promise.all([
          page.waitForEvent('download', { timeout: 90000 }),
          button(page, 'Photo').press('Space'),
        ])
        const path = await file.path()
        const metadata = await sharp(path).metadata()
        const raw = await sharp(path).ensureAlpha().raw().toBuffer()
        assert(metadata.hasAlpha && Math.max(metadata.width, metadata.height) === size)
        assert.equal(raw[3], 0)
        assert(raw.some((value, i) => i % 4 === 3 && value > 30 && value < 230))
        assert.deepEqual(await page.locator(stage).evaluate((el) => [el.width, el.height]), before)
        await frame(page)
        await sameView(page, cameraBefore)
        console.log(
          'PASS',
          engine,
          'PNG',
          metadata.width + '×' + metadata.height,
          (await stat(path)).size,
          'bytes',
        )
      }
    }

    const beforeRotate = await view(page)
    await page.setViewportSize({ width: 852, height: 393 })
    await page.waitForFunction(() => {
      const el = document.querySelector('#stage canvas')
      const parent = document.querySelector('#stage')
      return Math.abs(el.width - parent.clientWidth * 1.5) <= 1
    })
    const landscape = await bounds(page, [
      '#open',
      '#camera',
      '#photo',
      '#viewport',
      '.panel',
      '#mobile-engine',
      '#mutate',
    ])
    assert(landscape.rects['.panel'].left > landscape.rects['#viewport'].right)
    await sameView(page, beforeRotate)
    await page.setViewportSize({ width: 393, height: 852 })
    await frame(page)
    await sameView(page, beforeRotate)
    await tab(page, 'Form').tap()
    await button(page, 'Reset View').tap()
    await frame(page)
    if (engine === 'chromium') await verifyTouch(phone, page)

    if (photo && engine === 'chromium') {
      const [choose] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Open').tap()])
      await choose.setFiles(resolve(photo))
      await page
        .locator('#status')
        .filter({ hasText: /AI depth ready/ })
        .waitFor({ timeout: 120000 })
      await ready(page)
      await button(page, 'Camera').tap()
      await page.locator('#camera-dialog[open]').waitFor()
      await bounds(page, ['#camera-dialog', '#capture'])
      await page.waitForFunction(() => !document.querySelector('#capture').disabled)
      await button(page, 'Capture').tap()
      await page.locator('#camera-dialog').waitFor({ state: 'hidden' })
      await page
        .locator('#status')
        .filter({ hasText: /AI depth ready/ })
        .waitFor({ timeout: 120000 })
      await ready(page)
      console.log('PASS', engine, 'file picker, virtual camera and WASM depth')
    }
  } finally {
    await phone.close()
  }

  const desktop = await context(1280, 850, false)
  try {
    const page = await desktop.newPage()
    await start(page)
    assert(await page.locator('#mobile-engine').isHidden())
    assert(await tab(page, 'Form').isHidden())
    await by(page, 'Formation').selectOption('accretion')
    await ready(page)
    await page.setViewportSize({ width: 740, height: 850 })
    assert.equal(await page.locator('#mobile-engine').inputValue(), 'accretion')
    await page.locator('#mobile-engine').selectOption('reverse')
    await ready(page)
    await page.setViewportSize({ width: 1280, height: 850 })
    assert.equal(await by(page, 'Morphology').inputValue(), 'reverse')
    await button(page, 'Undo').press('Space')
    await ready(page)
    assert.equal(await by(page, 'Formation').inputValue(), 'accretion')
    console.log('PASS', engine, 'desktop, breakpoint and shared selection')
  } finally {
    await desktop.close()
  }

  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

async function verifyTouch(ctx, page) {
  const cdp = await ctx.newCDPSession(page)
  async function touch(type, points) {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    })
  }
  const box = await page.locator(stage).boundingBox()
  const x = box.x + box.width * 0.5,
    y = box.y + box.height * 0.5
  const initial = await view(page)
  await touch('touchStart', [[x, y]])
  for (const delta of [15, 35, 60]) await touch('touchMove', [[x + delta, y]])
  await touch('touchEnd', [])
  await page.waitForFunction((initial) => Math.abs(window.pose[0] - initial[0]) > 0.02, initial)
  const distance = (await view(page))[14]
  await touch('touchStart', [
    [x - 30, y],
    [x + 30, y],
  ])
  for (const delta of [42, 55, 67])
    await touch('touchMove', [
      [x - delta, y],
      [x + delta, y],
    ])
  await touch('touchEnd', [])
  await page.waitForFunction((distance) => Math.abs(window.pose[14] - distance) > 0.2, distance)

  await settings(page)
  const controls = await page.locator(pane).boundingBox()
  await page.locator(pane).evaluate((el) => {
    el.scrollTop = 0
  })
  const origin = await page.locator('#viewport').boundingBox()
  const panelX = controls.x + 22,
    panelY = controls.y + controls.height - 18
  await touch('touchStart', [[panelX, panelY]])
  for (const delta of [25, 50, 95]) await touch('touchMove', [[panelX, panelY - delta]])
  await touch('touchEnd', [])
  await page.waitForFunction((pane) => document.querySelector(pane).scrollTop > 20, pane)
  assert.deepEqual(await page.locator('#viewport').boundingBox(), origin)
  assert.equal(await page.evaluate(() => scrollY), 0)
  console.log('PASS chromium touch orbit, pinch and independent panel scrolling')
}
