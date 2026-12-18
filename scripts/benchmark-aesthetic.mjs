import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'vite'

const [baseline, current, output] = process.argv.slice(2)
if (!output) throw new Error('Expected baseline URL, current URL and output JSON path')
const server = await createServer({
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const load = (name) => server.ssrLoadModule('/src/' + name + '.ts')
const { morphSettings } = await load('morphology/registry')
const { formationSettings } = await load('formation/registry')
const { random } = await load('analysis/random')
await server.close()
const plans = []
let seed = 639202
for (let i = 0; i < 3; i++) {
  for (const engine of [
    'cast',
    'effigy',
    'aggregate',
    'negative',
    'remains',
    'reverse',
    'accretion',
    'excavation',
    'negotiation',
    'differentiation',
  ]) {
    const design = {
      engine,
      seed,
      parameters: { depth: 0.68, integrity: 0.65, density: 0.71, structure: 0.55 },
    }
    plans.push(morphSettings(design) ?? formationSettings(design))
  }
  seed = Math.floor(random(seed)() * 4294967296)
}

// Replay the app's actual sandstone analysis request. Rendering and inference
// are outside the worker timings. Alternate version order between tiers.
const { chromium } = createRequire(import.meta.url)(
  process.env.OBJECT_PLAYWRIGHT_MODULE || 'playwright',
)
const browser = await chromium.launch({
  executablePath: process.env.OBJECT_CHROMIUM,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const rows = []
try {
  const builds = [
    [baseline, 'before'],
    [current, 'after'],
  ]
  for (const compact of [false, true]) {
    for (const [url, version] of builds) {
      const page = await browser.newPage({
        viewport: { width: 375, height: 812 },
        isMobile: compact,
        hasTouch: compact,
      })
      try {
        await page.addInitScript(() => {
          Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 })
          const Native = window.Worker
          window.Worker = class extends Native {
            constructor(url, options) {
              super(url, options)
              this.src = url
            }
            postMessage(request, options) {
              if (request.type === 'analysis' && request.photo)
                window.replay = { src: this.src, request, Native }
              super.postMessage(request, options)
            }
          }
        })
        await page.goto(url)
        await page.waitForFunction(() => window.replay !== undefined, null, { timeout: 120000 })
        const records = await page.evaluate(async (plans) => {
          const { src, request, Native } = window.replay
          const worker = new Native(src, { type: 'module' })
          const run = (job) =>
            new Promise((resolve, reject) => {
              worker.onmessage = ({ data }) =>
                data.type === 'error' ? reject(new Error(data.message)) : resolve(data)
              worker.onerror = (e) => reject(new Error(e.message))
              worker.postMessage(job)
            })
          const { preview } = await run(request)
          const results = []
          let id = 0
          const form = async (settings) =>
            (await run({ type: 'form', revision: request.revision, id: ++id, settings })).form
          for (const settings of plans.slice(0, 10)) await form(settings)
          for (const settings of [...plans, ...plans, ...plans]) {
            const data = await form(settings)
            results.push({
              engine: settings.engine,
              seed: settings.seed,
              ms: data.generationMs,
              faces: data.parts.reduce((sum, p) => sum + p.indices.length / 3, 0),
              grid: data.fieldResolution,
            })
          }
          worker.terminate()
          return { compact: request.compact, analysis: preview.analysisMs, results }
        }, plans)
        assert.equal(records.compact, compact)
        rows.push({ version, ...records })
        console.log('Measured', version, compact ? 'Compact' : 'Standard', records.results.length)
        await writeFile(output, JSON.stringify(rows, null, 2) + '\n')
      } finally {
        await page.close()
      }
    }
    builds.reverse()
  }
} finally {
  await browser.close()
}
