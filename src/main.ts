import './style.css'
import { initMobileLayout } from './mobile-layout'
import type { Texture } from 'three'
import type { DepthRaster } from './analysis/depth'
import { approximateDepth, extractFeatures, resampleDepth, type Features, type PixelData } from './analysis/features'
import { decodeImage, fitSize, pixels } from './analysis/images'
import type { Backend, DepthMessage, DepthRequest } from './analysis/protocol'
import { random } from './engines/geometry'
import { engines, sculpt, validateSculpture, type EngineName } from './engines/registry'
import type { Design, Parameter } from './engines/types'
import { materials, materialNames, type MaterialName } from './rendering/materials'
import { photograph, type TextureStyle } from './rendering/photograph'
import { defaultPhoto, type PhotographicExpression } from './rendering/projection'
import { Studio, type Background } from './rendering/studio'
import { defaultLighting, lightingFor, type LightingState } from './rendering/lighting'
import { assemble } from './morphology/assembly'
import { MorphologyClient } from './morphology/client'
import { drawAnalysis, drawDepth } from './morphology/preview'
import { experimental, morphSettings } from './morphology/registry'
import { formations, formationSettings, isFormation } from './formation/registry'
import type { AnalysisPreview } from './morphology/protocol'
import type { Behavior, FormData } from './morphology/types'

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const file = element<HTMLInputElement>('file')
const depthFile = element<HTMLInputElement>('depth-file')
const viewport = element('viewport')
const sourceThumb = element<HTMLImageElement>('source-thumb')
const photo = element<HTMLButtonElement>('photo')
const undo = element<HTMLButtonElement>('undo')
const mutate = element<HTMLButtonElement>('mutate')
initMobileLayout()
const retryButton = element<HTMLButtonElement>('retry')
const progress = element<HTMLProgressElement>('process-progress')
const defaults: Design = {
  engine: 'sediment', material: 'Original', texture: 'photo', seed: 639202,
  parameters: {depth: .68, integrity: .65, density: .71, structure: .55},
}
const labels: Record<Parameter, string> = {
  depth: 'Depth', integrity: 'Integrity', density: 'Density', structure: 'Structure',
}
const hint: Record<Parameter, string> = {
  depth: 'Depth separation and relief',
  integrity: 'Preservation of the source structure',
  density: 'Amount of visible material',
  structure: 'Strength of the engine’s structural changes',
}
interface Source {
  grid: PixelData
  guide: PixelData
  texture?: Texture
  input?: PixelData
  ratio: number
  width: number
  height: number
  name: string
}
const sampleURL = new URL('./samples/mesa.webp', document.baseURI).href
const sampleDepthURL = new URL('./samples/mesa-depth.png', document.baseURI).href
const compactDevice = matchMedia('(pointer:coarse)').matches || (navigator.hardwareConcurrency || 4) < 5
const gridSize = compactDevice ? 154 : 212
let design: Design = defaults
const photoSettings = { ...defaultPhoto }
let lightState: LightingState = { ...defaultLighting }
let prepared: {features: Features; texture?: Texture} | undefined
let renderedTexture: Texture | undefined
let source: Source | undefined
let worker: Worker | undefined
let ticket = 0
let scheduled = 0
let renderDelay: ReturnType<typeof setTimeout> | undefined
let revision = 0
let morphologyBusy = false
let mutationPending = false
let sculptureError: string | undefined
let analysis: AnalysisPreview | undefined
let formCache: {signature: string; form: FormData} | undefined
let morphology: MorphologyClient | undefined
let needsFit = false
let currentStatus = 'Loading sample…'
let currentTone: '' | 'loading' | 'error' = 'loading'
let cameraLost = false
let exporting = false
let sourceBusy = false
let sliderStart: Design | undefined
const history: Design[] = []
let studio: Studio | undefined

function status(message: string, tone: typeof currentTone = '') {
  currentStatus = message
  currentTone = tone
  displayStatus()
}

function displayStatus(message = currentStatus, tone = currentTone) {
  element('status').textContent = cameraLost ? 'Graphics paused. Waiting for WebGL to recover…' : message
  element('status-dot').className = cameraLost ? 'error' : tone
}

function activity(message = '', percent?: number) {
  element('process').hidden = !message
  element('process-text').textContent = message
  progress.hidden = percent === undefined
  if (percent !== undefined) progress.value = percent
}

function updateAvailability() {
  photo.disabled = !studio || !prepared || exporting || cameraLost || morphologyBusy || mutationPending
  mutate.disabled = !studio || !prepared || cameraLost || mutationPending || morphologyBusy
  viewport.setAttribute('aria-busy', String(morphologyBusy || mutationPending))
  undo.disabled = !history.length
  element<HTMLButtonElement>('depth-open').disabled = !source || sourceBusy
}

try {
  studio = new Studio(element('stage'), lost => {
    cameraLost = lost
    displayStatus()
    updateAvailability()
  }, () => {
    photoSettings.expression = 'material'
    updatePhotoControls()
    displayStatus('Projection unavailable. Showing Material.', 'error')
  })
} catch (error) {
  console.error(error)
  element('stage').textContent = 'A browser with WebGL 2 is required for the 3D viewport.'
  element('stage').classList.add('stage-error')
}

const engineButtons = new Map<string, HTMLButtonElement>()
const materialButtons = new Map<MaterialName, HTMLButtonElement>()
const expressionButtons = document.querySelectorAll<HTMLButtonElement>('button[data-expression]')
function updatePhotoControls() {
  const {expression} = photoSettings
  element('photo-controls').hidden = design.texture === 'grain' || !prepared?.texture
  for (const button of expressionButtons)
    button.setAttribute('aria-pressed', String(button.dataset.expression === expression))
  for (const key of ['presence', 'coverage'] as const) {
    const input = element<HTMLInputElement>(key)
    input.parentElement!.hidden = expression === 'material' || (key === 'coverage' && expression !== 'transfer')
    input.value = String(Math.round(photoSettings[key] * 100))
    input.style.setProperty('--value', input.value + '%')
    element<HTMLOutputElement>(key + '-value').value = input.value + '%'
  }
}
for (const button of expressionButtons) {
  button.addEventListener('click', () => {
    displayStatus()
    photoSettings.expression = button.dataset.expression as PhotographicExpression
    updatePhotoControls()
    studio?.setPhoto(photoSettings)
  })
}
for (const key of ['presence', 'coverage'] as const) {
  const input = element<HTMLInputElement>(key)
  input.addEventListener('input', () => {
    photoSettings[key] = input.valueAsNumber / 100
    updatePhotoControls()
    studio?.setPhoto(photoSettings)
  })
}

const textureButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-texture]'))
for (const button of textureButtons) {
  button.addEventListener('click', () => changeDesign({...design, texture: button.dataset.texture as TextureStyle}))
}
const inputs = new Map<Parameter, HTMLInputElement>()
const outputs = new Map<Parameter, HTMLOutputElement>()
const mobileEngine = element<HTMLSelectElement>('mobile-engine')
const morphologyEngine = element<HTMLSelectElement>('morphology-engine')
const formationEngine = element<HTMLSelectElement>('formation-engine')
const age = element<HTMLInputElement>('age')
const ageValue = element<HTMLOutputElement>('age-value')
const settingsFor = (selection: Design) => formationSettings(selection) ?? morphSettings(selection)
age.addEventListener('input', () => {
  sliderStart ??= design
  design = { ...design, age: age.valueAsNumber }
  updateControls()
  queueSculpture(false, 95)
})
age.addEventListener('change', commitSlider)
const matter = element<HTMLSelectElement>('matter')
matter.addEventListener('change', () =>
  changeDesign({...design,matter:matter.value==='auto'?undefined:matter.value as Behavior},true))

const classicForm = element<HTMLSelectElement>('classic-form')
const lighting = element<HTMLSelectElement>('lighting')
const analysisDetails = element<HTMLDetailsElement>('analysis-details')
classicForm.addEventListener('change', () => changeDesign({...design,classic:classicForm.value==='classic'},true))
const lightToggle = element<HTMLButtonElement>('light-toggle')
const lightControls = element('light-controls')
const exposure = element<HTMLInputElement>('light-exposure')
const reflection = element<HTMLInputElement>('light-reflection')
const direction = element<HTMLInputElement>('light-direction')
const lightInputs = [
  [exposure, element<HTMLOutputElement>('light-exposure-value')],
  [reflection, element<HTMLOutputElement>('light-reflection-value')],
  [direction, element<HTMLOutputElement>('light-direction-value')],
] as const

let lightExpanded = false
function updateLightDisclosure() {
  lightControls.hidden = !lightExpanded
  lightToggle.setAttribute('aria-expanded', String(!lightControls.hidden))
}
lightToggle.addEventListener('click', () => {
  lightExpanded = !lightExpanded
  updateLightDisclosure()
})
updateLightDisclosure()
function changeLight() {
  lightState = {
    preset: lighting.value as LightingState['preset'],
    exposure: exposure.valueAsNumber,
    reflection: reflection.valueAsNumber / 100,
    azimuth: direction.valueAsNumber,
  }
  updateLighting(design)
}
lighting.addEventListener('change', changeLight)
for (const [input] of lightInputs) input.addEventListener('input', changeLight)
element('light-reset').addEventListener('click', () => {
  lighting.value = defaultLighting.preset
  exposure.value = String(defaultLighting.exposure)
  reflection.value = String(defaultLighting.reflection * 100)
  direction.value = String(defaultLighting.azimuth)
  changeLight()
})
analysisDetails.addEventListener('toggle', () => {
  if (analysisDetails.open && analysis) drawDiagnostics(analysis)
})
function updateLighting(selection: Design) {
  const formed = isFormation(selection.engine)
  const engine = formed ? (selection.engine === 'excavation' ? 'remains' : 'aggregate') : selection.engine
  const preset = lightingFor(lightState, settingsFor(selection) ? engine : undefined)
  reflection.disabled = direction.disabled = preset === 'raw'
  const labels = [
    `${lightState.exposure > 0 ? '+' : ''}${lightState.exposure.toFixed(1)} EV`,
    `${reflection.value}%`,
    `${direction.value}°`,
  ]
  for (const [index, [input, output]] of lightInputs.entries()) {
    const fraction = (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min))
    input.style.setProperty('--value', `${fraction * 100}%`)
    input.setAttribute('aria-valuetext', labels[index])
    output.value = labels[index]
  }
  studio?.setLighting(preset, lightState)
}
updateLighting(design)
function selectEngine(engine: string) {
  if (engine) changeDesign({ ...design, engine }, true)
  else updateControls()
}
for (const [title, group] of [['Engine', engines], ['Morphology', experimental], ['Formation', formations]] as const) {
  const options = document.createElement('optgroup')
  options.label = title
  for (const [key, engine] of Object.entries(group)) options.append(new Option(engine.name, key))
  mobileEngine.append(options)
}
mobileEngine.addEventListener('change', () => selectEngine(mobileEngine.value))
for (const [key, engine] of Object.entries(experimental)) {
  const option = new Option(engine.name,key)
  morphologyEngine.add(option)
}
morphologyEngine.addEventListener('change', () => selectEngine(morphologyEngine.value))
for (const [key, formation] of Object.entries(formations)) {
  formationEngine.add(new Option(formation.name, key))
}
formationEngine.addEventListener('change', () => selectEngine(formationEngine.value))
const morphologyLabels: Record<Parameter, string> = {
  depth:'Mass', integrity:'Memory', density:'Cohesion', structure:'Complexity',
}
function drawDiagnostics(preview: AnalysisPreview) {
  drawAnalysis(element<HTMLCanvasElement>('analysis-map'), preview)
  if (preview.depth) drawDepth(element<HTMLCanvasElement>('analysis-depth'), preview.depth)
}
function showAnalysis(preview: AnalysisPreview | undefined) {
  analysis = preview
  const canvas = element<HTMLCanvasElement>('analysis-map')
  const data = element('analysis-data')
  canvas.hidden = !preview
  element('analysis-depth').hidden = !preview?.depth
  if (!preview) {
    data.textContent = 'Waiting for region analysis.'
    return
  }
  if (analysisDetails.open) drawDiagnostics(preview)
  data.textContent = `${preview.regions.length} regions · ${preview.links.length} links · ${Math.round(preview.analysisMs)} ms`
  if(design.engine==='sediment')queueSculpture()
}

for (const [key, engine] of Object.entries(engines)) {
  const button = document.createElement('button')
  button.type = 'button'
  button.innerHTML = `<i class="icon icon-${key}" aria-hidden="true"></i><span>${engine.name}</span>`
  button.title = engine.description
  button.addEventListener('click', () => selectEngine(key))
  engineButtons.set(key, button)
  element('engines').append(button)
}

for (const name of materialNames) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'swatch'
  button.title = name
  button.setAttribute('aria-label', name)
  button.style.setProperty('--swatch', materials[name].swatch)
  button.addEventListener('click', () => changeDesign({...design, material: name}))
  materialButtons.set(name, button)
  element('materials').append(button)
}

for (const [key, label] of Object.entries(labels) as [Parameter, string][]) {
  const row = document.createElement('div')
  row.className = 'parameter'
  row.innerHTML = `<label for="${key}" title="${hint[key]}">${label}</label><input type="range" id="${key}" min="0" max="100"><output for="${key}" aria-hidden="true"></output>`
  const input = row.querySelector('input')!
  const output = row.querySelector('output')!
  input.addEventListener('input', () => {
    sliderStart ??= design
    design = {...design, parameters: {...design.parameters, [key]: Number(input.value) / 100}}
    updateControls()
    queueSculpture()
  })
  input.addEventListener('change', commitSlider)
  inputs.set(key, input)
  outputs.set(key, output)
  element('parameters').append(row)
}

function commitSlider() {
  if (sliderStart && sliderStart !== design) addHistory(sliderStart)
  sliderStart = undefined
  updateAvailability()
}

function addHistory(snapshot: Design) {
  history.push(snapshot)
  if (history.length > 32) history.shift()
}

function changeDesign(next: Design, fit = false) {
  commitSlider()
  if (next.engine === design.engine && next.material === design.material && next.seed === design.seed &&
    next.texture === design.texture && next.classic === design.classic && next.matter === design.matter && next.age === design.age && next.parameters === design.parameters) return
  if (prepared) addHistory(design)
  design = next
  updateControls()
  queueSculpture(fit)
}

function updateControls() {
  mobileEngine.value = design.engine
  for (const [key, button] of engineButtons) button.setAttribute('aria-pressed', String(key === design.engine))
  for (const [name, button] of materialButtons) button.setAttribute('aria-pressed', String(name === design.material))
  element('matter-controls').hidden = !settingsFor(design)
  matter.value = design.matter ?? 'auto'
  updatePhotoControls()
  for (const button of textureButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.texture === design.texture))
  }
  for (const [key, input] of inputs) {
    const value = Math.round(design.parameters[key] * 100).toString()
    input.value = value
    input.style.setProperty('--value', value + '%')
    outputs.get(key)!.value = value
  }
  const experiment = experimental[design.engine as keyof typeof experimental]
  morphologyEngine.value = experiment ? design.engine : ''
  const formation = isFormation(design.engine) ? formations[design.engine] : undefined
  formationEngine.value = formation ? design.engine : ''
  element('age-control').hidden = !formation
  age.value = String(design.age ?? 100)
  age.style.setProperty('--value', age.value + '%')
  ageValue.value = age.value + '%'
  age.setAttribute('aria-valuetext', ageValue.value)
  const classicAvailable = design.engine==='cast' || design.engine==='effigy'
  classicForm.hidden = !classicAvailable
  for(const label of classicForm.labels ?? []) label.hidden = !classicAvailable
  classicForm.value = design.classic ? 'classic' : 'regional'
  for (const [key, input] of inputs) {
    const label = input.labels?.[0]
    if (!label) continue
    label.textContent = experiment || formation ? morphologyLabels[key] : labels[key]
    label.title = experiment || formation ? '' : hint[key]
  }
  const engine = formation ?? experiment ?? engines[design.engine as EngineName]
  element('engine-display').textContent = engine.name
  element('engine-description').textContent = classicAvailable&&!design.classic
    ? (design.engine==='cast' ? 'Regional masses fuse into a thick cast.' : 'Masses, narrow joins and openings follow regional relations.')
    : engine.description
  element('material-name').textContent = design.material
  updateAvailability()
}

function queueSculpture(fit = false, delay = 0) {
  if (!studio || !prepared) return
  revision++
  needsFit ||= fit
  morphology?.cancelPending()
  morphologyBusy = Boolean(settingsFor(design))
  updateAvailability()
  clearTimeout(renderDelay)
  if (scheduled) cancelAnimationFrame(scheduled)
  scheduled = 0
  const render = () => {
    scheduled = requestAnimationFrame(() => {
      scheduled = 0
      void renderSculpture(revision)
    })
  }
  if (delay) renderDelay = setTimeout(render, delay)
  else render()
}

async function renderSculpture(current: number) {
  const source = prepared
  const view = studio
  const selected = design
  if (!source || !view) return
  try {
    const settings = settingsFor(selected)
    if (!settings) morphology?.cancelPending()
    const signature = settings && JSON.stringify(settings)
    const metrics = element('composition-data')
    let result
    if (settings && signature) {
      let form = formCache?.signature === signature ? formCache.form : undefined
      if (!form) {
        element('scene-data').textContent = 'Composing…'
        if (!morphology) throw new Error('The morphology worker is unavailable.')
        form = await morphology.generate(settings)
        if (current !== revision || !form) return
        formCache = {signature,form}
      }
      result = validateSculpture(assemble(form,selected,source.texture))
      metrics.hidden = false
      metrics.textContent = `${form.parts.length} parts · grid ${form.fieldResolution} · ${Math.round(form.generationMs)} ms${form.boundsRetries ? ` · ${form.boundsRetries} bounds expansions` : ''}`
      if (form.formation) {
        const { iteration, steps, advanced, occupied, capacity, simulationMs } = form.formation
        metrics.textContent += ` · Step ${iteration}/${steps} · ${advanced} simulated · ${occupied}/${capacity} cells · ${Math.round(simulationMs)} ms formation`
      }
    } else {
      result = sculpt(source.features,selected,source.texture,analysis)
      metrics.hidden = true
    }
    const {sculpture,box} = result
    updateLighting(selected)
    view.show(sculpture, box, needsFit, source.texture && selected.texture !== 'grain' ? {
      texture: source.texture, aspect: source.features.aspect, compact: compactDevice,
      span: isFormation(selected.engine) ? 4.5 : settings ? 4.7 : 4.8,
    } : undefined)
    needsFit = false
    if (renderedTexture !== source.texture) {
      renderedTexture?.dispose()
      renderedTexture = source.texture
    }
    const particles = sculpture.particles ? ` · ${sculpture.particles.toLocaleString('en-US')} particles` : ''
    element('scene-data').textContent = `${sculpture.count.toLocaleString('en-US')} ${sculpture.unit}${particles}`
    if (currentTone === 'error' && currentStatus === sculptureError) status(element('source-type').textContent ?? '')
    sculptureError = undefined
  } catch (error) {
    if (current !== revision) return
    element('scene-data').textContent = ''
    sculptureError = error instanceof Error ? error.message : 'Sculpture generation failed.'
    status(sculptureError, 'error')
  } finally {
    if (current === revision) {
      morphologyBusy = false
      mutationPending = false
      updateAvailability()
    }
  }
}

function installDepth(depth: Float32Array, title: string, fit: boolean, raster?: DepthRaster) {
  if (!source) return
  prepared = {features: extractFeatures(source.grid, depth, source.ratio), texture: source.texture}
  updatePhotoControls()
  formCache = undefined
  try {
    morphology ??= new MorphologyClient(showAnalysis)
    morphology.analyze(prepared.features, compactDevice, raster && { guide: source.guide, raster })
  } catch {
    showAnalysis(undefined)
  }
  element('source-type').textContent = title
  updateAvailability()
  queueSculpture(fit)
}

function setSource(image: HTMLImageElement, name: string) {
  const width = image.naturalWidth
  const height = image.naturalHeight
  const ratio = width / height
  const [gw, gh] = fitSize(ratio, gridSize)
  const grid = pixels(image, Math.max(8, gw), Math.max(8, gh))
  const [aw, ah] = fitSize(ratio, compactDevice ? 224 : 320)
  const guide = pixels(image, aw, ah)
  const limits = studio?.textureLimits
  const texture = limits && photograph(image, Math.min(limits.size, compactDevice ? 2048 : 3072), limits.anisotropy)
  if (source?.texture !== renderedTexture) source?.texture?.dispose()
  source = {grid, guide, ratio, width, height, name, texture}
  const thumb = document.createElement('canvas')
  const [tw, th] = fitSize(ratio, 160)
  thumb.width = tw
  thumb.height = th
  thumb.getContext('2d')?.drawImage(image, 0, 0, tw, th)
  sourceThumb.src = thumb.toDataURL('image/jpeg', .84)
  element('source-name').textContent = name
  element('source-name').title = name
  history.length = 0
  sliderStart = undefined
  retryButton.hidden = true
  updateAvailability()
}

function imageDepth(image: HTMLImageElement, grid: PixelData) {
  const map = pixels(image, grid.width, grid.height).rgba
  return Float32Array.from({length: grid.width * grid.height}, (_, i) =>
    (.2126 * map[i * 4] + .7152 * map[i * 4 + 1] + .0722 * map[i * 4 + 2]) / 255)
}

async function openSample() {
  const id = ++ticket
  try {
    const image = await decodeImage(sampleURL)
    if (id !== ticket) return
    setSource(image, 'Sandstone mesa')
    const map = await decodeImage(sampleDepthURL)
    if (id !== ticket || !source) return
    const raster = { width: source.guide.width, height: source.guide.height, depth: imageDepth(map, source.guide) }
    installDepth(imageDepth(map, source.grid), 'Bundled sample', true, raster)
    status(studio ? 'Precomputed AI depth · Sample' : 'WebGL 2 is unavailable.', studio ? '' : 'error')
  } catch (error) {
    if (id !== ticket) return
    if (source) installDepth(approximateDepth(source.grid), 'Approximate depth', true)
    status('Sample depth could not load. Open a photograph to continue.', 'error')
    console.error(error)
  }
}

async function openImage(blob: Blob, name: string) {
  const id = ++ticket
  sourceBusy = true
  status('Opening image…', 'loading')
  activity('Opening image…')
  updateAvailability()
  const url = URL.createObjectURL(blob)
  try {
    const image = await decodeImage(url)
    if (id !== ticket) return
    setSource(image, name)
    if (!source) return
    const [iw, ih] = fitSize(source.ratio, 518)
    source.input = pixels(image, iw, ih)
    installDepth(approximateDepth(source.grid), 'Approximate depth', true)
    requestDepth(id)
  } catch (error) {
    if (id !== ticket) return
    status('Could not read this image. Choose another image file.', 'error')
    activity()
    console.error(error)
  } finally {
    URL.revokeObjectURL(url)
    if (id === ticket) {
      sourceBusy = false
      updateAvailability()
    }
  }
}

const backendName = (backend: Backend) => backend === 'webgpu' ? 'WebGPU' : 'WASM'
function depthFailure(message: string) {
  retryButton.hidden = !source?.input
  activity()
  status(message, 'error')
}

function requestDepth(id: number) {
  if (!source?.input) return
  retryButton.hidden = true
  activity('Preparing AI depth…')
  status('Preparing AI depth model…', 'loading')
  try {
    if (!worker) {
      worker = new Worker(new URL('./workers/depth.ts', import.meta.url), {type: 'module'})
      worker.onmessage = ({data}: MessageEvent<DepthMessage>) => {
        if (data.id !== ticket || !source) return
        if (data.type === 'error') {
          depthFailure(data.message)
          return
        }
        const device = backendName(data.backend)
        if (data.type === 'progress') {
          const message = data.phase === 'inference' ? `Estimating depth · ${device}` :
            data.phase === 'fallback' ? 'Switching depth estimation to WASM…' : `Loading AI model · ${device}`
          status(message, 'loading')
          activity(message, data.percent)
          return
        }
        try {
          // Classic tools keep the original pipeline's interpolation through the input size.
          const input = source.input ?? source.guide
          const aligned = resampleDepth(data.depth, data.width, data.height, input.width, input.height)
          const depth = resampleDepth(aligned, input.width, input.height, source.grid.width, source.grid.height)
          installDepth(depth, `AI depth · ${device}`, true, {width: data.width, height: data.height, depth: data.depth})
          activity()
          status(`AI depth ready · ${device}`)
        } catch (error) {
          console.error(error)
          depthFailure('AI depth has insufficient variation. Approximate depth is shown.')
        }
      }
      worker.onerror = event => {
        console.error(event)
        worker?.terminate()
        worker = undefined
        if (source?.input && currentTone === 'loading' && !sourceBusy) depthFailure('AI worker failed. Approximate depth is shown.')
      }
    }
    const input: DepthRequest = {...source.input, rgba: source.input.rgba.slice(), id}
    worker.postMessage(input, [input.rgba.buffer])
  } catch (error) {
    console.error(error)
    depthFailure('AI worker unavailable. Approximate depth is shown.')
  }
}

file.addEventListener('change', () => {
  const image = file.files?.[0]
  file.value = ''
  if (image) void openImage(image, image.name)
})
for (const id of ['open', 'source-card']) element(id).addEventListener('click', () => file.click())

element('depth-open').addEventListener('click', () => depthFile.click())
depthFile.addEventListener('change', async () => {
  const map = depthFile.files?.[0]
  depthFile.value = ''
  const original = source
  if (!map || !original) return
  const previousStatus = currentStatus
  const previousTone = currentTone
  const id = ++ticket
  const url = URL.createObjectURL(map)
  try {
    const image = await decodeImage(url)
    if (id !== ticket) return
    const ratio = image.naturalWidth / image.naturalHeight
    if (Math.abs(ratio / original.ratio - 1) > .025) throw new Error('The depth map must match the source aspect ratio.')
    const { width, height } = original.guide
    installDepth(imageDepth(image, original.grid), 'Imported depth map', true, {
      width, height, depth: imageDepth(image, original.guide),
    })
    activity()
    status('Imported depth map · White is near')
    retryButton.hidden = true
  } catch (error) {
    if (id !== ticket) return
    activity()
    status(error instanceof Error && error.message.includes('aspect ratio') ? error.message : 'Could not use this depth map.', 'error')
    if (previousTone === 'loading' && original.input) retryButton.hidden = false
    console.warn('Depth map import failed', previousStatus, error)
  } finally {
    URL.revokeObjectURL(url)
  }
})
retryButton.addEventListener('click', () => requestDepth(++ticket))
element('reset').addEventListener('click', () => studio?.reset())
mutate.addEventListener('click', () => {
  if (mutate.disabled) return
  const seed = Math.floor(random(design.seed)() * 4294967296)
  if (seed === design.seed) return
  mutationPending = true
  element('scene-data').textContent = 'Composing…'
  changeDesign({ ...design, seed })
})
undo.addEventListener('click', () => {
  commitSlider()
  const previous = history.pop()
  if (!previous) return
  const fit = design.engine !== previous.engine || design.classic !== previous.classic || design.matter !== previous.matter
  design = previous
  updateControls()
  queueSculpture(fit)
})

const background = element<HTMLSelectElement>('background')
background.addEventListener('change', () => {
  studio?.setBackground(background.value as Background)
  viewport.classList.toggle('light', ['white', 'gray'].includes(background.value))
})
element<HTMLInputElement>('spin').addEventListener('change', event => {
  studio?.setSpin((event.currentTarget as HTMLInputElement).checked)
})

photo.addEventListener('click', async () => {
  if (!studio) return
  const name = design.engine
  const seed = design.seed
  const time = isFormation(name) ? `-age-${design.age ?? 100}` : ''
  const edge = Number(element<HTMLSelectElement>('resolution').value)
  const transparent = element<HTMLSelectElement>('png-background').value === 'transparent'
  const id = ticket
  const previous = currentStatus
  const previousTone = currentTone
  exporting = true
  updateAvailability()
  photo.querySelector('span')!.textContent = 'Saving…'
  if (previousTone !== 'loading') status(`Rendering ${edge} px PNG…`, 'loading')
  try {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    const {blob, width, height} = await studio.capture(edge, transparent)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `object-${name}${time}-${seed.toString(36)}-${Date.now()}${transparent ? '-transparent' : ''}.png`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 20_000)
    if (id === ticket && previousTone !== 'loading') {
      const size = blob.size >= 1_000_000 ? `${(blob.size / 1_000_000).toFixed(2)} MB` : `${Math.round(blob.size / 1000)} kB`
      status(`PNG saved · ${width} × ${height} px · ${size}`)
    }
  } catch (error) {
    if (id === ticket) status(error instanceof Error ? error.message : previous, 'error')
  } finally {
    exporting = false
    photo.querySelector('span')!.textContent = 'Photo'
    updateAvailability()
  }
})

let dragDepth = 0
const dropOverlay = element('drop-overlay')
const containsFile = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files')
viewport.addEventListener('dragenter', event => {
  if (!containsFile(event)) return
  event.preventDefault()
  dragDepth++
  dropOverlay.hidden = false
})
viewport.addEventListener('dragover', event => { if (containsFile(event)) event.preventDefault() })
viewport.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1)
  dropOverlay.hidden = dragDepth === 0
})
viewport.addEventListener('drop', event => {
  event.preventDefault()
  dragDepth = 0
  dropOverlay.hidden = true
  const image = event.dataTransfer?.files[0]
  if (image) void openImage(image, image.name)
})

const dialog = element<HTMLDialogElement>('camera-dialog')
const video = element<HTMLVideoElement>('camera-preview')
const capture = element<HTMLButtonElement>('capture')
let stream: MediaStream | undefined
let cameraRequest = 0
function stopCamera() {
  cameraRequest++
  stream?.getTracks().forEach(track => track.stop())
  stream = undefined
  video.srcObject = null
  capture.disabled = true
}
element('camera').addEventListener('click', async () => {
  const token = ++cameraRequest
  const message = element('camera-message')
  message.textContent = 'Waiting for camera access…'
  dialog.showModal()
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires a supported browser and a secure connection.')
    const next = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}}, audio: false})
    if (!dialog.open || token !== cameraRequest) {
      next.getTracks().forEach(track => track.stop())
      return
    }
    stream = next
    video.srcObject = next
    await video.play()
    if (token !== cameraRequest) return
    message.textContent = ''
    capture.disabled = false
  } catch (error) {
    if (token !== cameraRequest) return
    stopCamera()
    message.textContent = error instanceof DOMException ? 'Camera unavailable. Check browser permissions or open an image.' :
      'Camera access requires a supported browser and a secure connection.'
  }
})
dialog.addEventListener('close', stopCamera)
capture.addEventListener('click', () => {
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  if (!canvas.width || !canvas.height) return
  const context = canvas.getContext('2d')
  if (!context) return
  context.drawImage(video, 0, 0)
  dialog.close()
  canvas.toBlob(blob => { if (blob) void openImage(blob, 'Camera capture') }, 'image/jpeg', .95)
})
window.addEventListener('pagehide', () => { if (stream) stopCamera() })
updateControls()
void openSample()
