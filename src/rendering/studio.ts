import {
  ACESFilmicToneMapping,
  Box3,
  CanvasTexture,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Mesh,
  MeshPhysicalMaterial,
  PMREMGenerator,
  RectAreaLight,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Object3D,
  type WebGLRenderTarget,
} from 'three'
import { defaultPhoto, PhotographicProjector, type PhotoSettings, type PhotoSource } from './projection'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { disposeMesh } from '../engines/geometry'
import type { Sculpture } from '../engines/types'
import {
  baseExposure,
  defaultLighting,
  illumination,
  lightResponse,
  type Lighting,
  type LightingState,
} from './lighting'
import { lightingUniforms, shadeLighting } from './light-shader'

const backgrounds = {
  charcoal: ['#242421', '#20201e', '#161614'],
  black: ['#0b0b0b', '#050505', '#000000'],
  white: ['#f7f5f0', '#f1efeb', '#e1dfda'],
  gray: ['#a6a5a0', '#969590', '#7f7e78'],
}
export type Background = keyof typeof backgrounds
const startDirection = new Vector3(0.54, 0.24, 1).normalize()

export class Studio {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(38, 1, 0.04, 80)
  private controls: OrbitControls
  private sculpture?: Object3D
  private projector?: PhotographicProjector
  private photoSettings = defaultPhoto
  private points: ShaderMaterial[] = []
  private bounds?: Box3
  private backdrop?: CanvasTexture
  private frame = 0
  private resizeFrame = 0
  private viewportWidth = 0
  private viewportHeight = 0
  private dirty = true
  private lost = false
  private exporting = false
  private pixelRatio = Math.min(devicePixelRatio || 1, matchMedia('(pointer:coarse)').matches ? 1.5 : 2)
  private maxPoint = 32
  private ambient = new HemisphereLight(0xf1efe6, 0x514b47, 1.46)
  private lights = [new DirectionalLight(), new DirectionalLight(), new DirectionalLight()]
  private uniformState = lightingUniforms()
  private lighting?: { preset: Lighting; exposure: number; reflection: number; azimuth: number }
  private environment?: WebGLRenderTarget
  private strip = new RectAreaLight(0xffffff, 0, 1.05, 5.5)
  private stripReady?: Promise<void>
  private hasStrip = false

  constructor(
    private container: HTMLElement,
    onContext: (lost: boolean) => void,
    private onProjectionError: () => void,
  ) {
    this.renderer = new WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(this.pixelRatio)
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.updateContext()
    this.scene.add(this.ambient, ...this.lights)
    this.setLighting('studio', defaultLighting)
    this.setBackground('charcoal')

    const canvas = this.renderer.domElement
    canvas.tabIndex = 0
    canvas.setAttribute('aria-label', '3D sculpture. Use arrow keys to orbit, plus and minus to zoom.')
    container.append(canvas)
    this.camera.position.copy(startDirection).multiplyScalar(7)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.09
    this.controls.rotateSpeed = 0.58
    this.controls.zoomSpeed = 0.65
    this.controls.autoRotateSpeed = 0.62
    this.controls.minDistance = 0.38
    this.controls.maxDistance = 45
    this.controls.addEventListener('change', () => (this.dirty = true))
    canvas.addEventListener('keydown', this.keyboard)
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault()
      this.lost = true
      this.projector?.dispose()
      onContext(true)
    })
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      this.updateContext()
      this.resize(true)
      onContext(false)
      this.setPhoto(this.photoSettings)
    })
    new ResizeObserver(() => {
      if (this.resizeFrame) return
      this.resizeFrame = requestAnimationFrame(() => {
        this.resizeFrame = 0
        this.resize()
      })
    }).observe(container)
    this.resize()
    this.frame = requestAnimationFrame(this.renderFrame)
    window.addEventListener('pagehide', (event) => {
      if (!event.persisted) {
        cancelAnimationFrame(this.frame)
        cancelAnimationFrame(this.resizeFrame)
      }
    })
  }

  private updateContext() {
    const gl = this.renderer.getContext()
    this.maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1]
    this.environment?.dispose()
    const room = new RoomEnvironment()
    const generator = new PMREMGenerator(this.renderer)
    this.environment = generator.fromScene(room, 0.06)
    this.scene.environment = this.environment.texture
    generator.dispose()
    room.dispose()
  }

  setLighting(preset: Lighting, { exposure, reflection, azimuth }: Readonly<LightingState>) {
    const previous = this.lighting
    if (
      previous?.preset === preset &&
      previous.exposure === exposure &&
      previous.reflection === reflection &&
      previous.azimuth === azimuth
    )
      return
    this.lighting = { preset, exposure, reflection, azimuth }
    const rig = illumination[preset]
    const gain = 2 ** exposure
    this.renderer.toneMappingExposure = baseExposure * gain
    this.uniformState.objectRaw.value = Number(preset === 'raw')
    this.uniformState.objectExposure.value = gain
    this.uniformState.objectReflection.value.set(...lightResponse(preset, reflection))
    this.ambient.intensity = rig.ambient
    const [sky, ground] = 'hemisphere' in rig ? rig.hemisphere : [0xf1efe6, 0x514b47]
    this.ambient.color.setHex(sky)
    this.ambient.groundColor.setHex(ground)
    this.scene.environmentIntensity = rig.environment

    const angle = (azimuth * Math.PI) / 180
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    for (const [index, [color, intensity, x, y, z]] of [rig.key, rig.fill, rig.rim].entries()) {
      const light = this.lights[index]
      light.color.setHex(color)
      light.intensity = preset === 'strip' && index === 0 ? 0 : intensity
      if (index === 0) light.position.set(x * cos + z * sin, y, z * cos - x * sin)
      else light.position.set(x, y, z)
    }
    const key = this.lights[0].position
    const usePointRig = Number(azimuth !== 0 || 'response' in rig)
    this.uniformState.objectPointKey.value.set(key.x, key.y, key.z, usePointRig)
    this.uniformState.objectPointContrast.value =
      preset === 'single' ? 0.74 : preset === 'diffuse' || preset === 'archive' ? 0.31 : 0.52
    if (preset === 'strip') {
      this.strip.color.setHex(rig.key[0])
      this.strip.intensity = rig.key[1]
      this.strip.position.copy(key)
      this.strip.lookAt(0, 0, 0)
      if (this.hasStrip) this.scene.add(this.strip)
      else this.prepareStrip()
    } else this.scene.remove(this.strip)
    this.dirty = true
  }

  private prepareStrip() {
    this.stripReady ??= import('three/addons/lights/RectAreaLightUniformsLib.js')
      .then(({ RectAreaLightUniformsLib }) => {
        RectAreaLightUniformsLib.init()
        this.hasStrip = true
        if (this.lighting?.preset === 'strip') {
          this.scene.add(this.strip)
          this.dirty = true
        }
      })
      .catch(() => {
        this.stripReady = undefined
        if (this.lighting?.preset === 'strip') {
          this.lights[0].intensity = 1.55
          this.dirty = true
        }
      })
  }

  setBackground(name: Background) {
    const stops = backgrounds[name]
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const context = canvas.getContext('2d')
    if (!context) {
      this.scene.background = new Color(stops[0])
      return
    }
    const gradient = context.createRadialGradient(120, 116, 0, 128, 128, 184)
    gradient.addColorStop(0, stops[0])
    gradient.addColorStop(0.53, stops[1])
    gradient.addColorStop(1, stops[2])
    context.fillStyle = gradient
    context.fillRect(0, 0, 256, 256)
    this.backdrop?.dispose()
    this.backdrop = new CanvasTexture(canvas)
    this.backdrop.colorSpace = SRGBColorSpace
    this.scene.background = this.backdrop
    this.dirty = true
  }

  get textureLimits() {
    return {
      size: this.renderer.capabilities.maxTextureSize,
      anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) || 1,
    }
  }

  setSpin(spin: boolean) {
    this.controls.autoRotate = spin
  }

  setPhoto(settings: Readonly<PhotoSettings>) {
    this.photoSettings = settings
    if (this.lost || !this.projector) return
    try {
      this.projector.update(settings, this.renderer)
    } catch (error) {
      console.error(error)
      this.photoSettings = defaultPhoto
      this.projector.update(defaultPhoto, this.renderer)
      this.onProjectionError()
    }
    this.dirty = true
  }

  show(sculpture: Sculpture, box: Box3, fit: boolean, photo?: PhotoSource) {
    this.projector?.dispose()
    if (this.sculpture) {
      this.scene.remove(this.sculpture)
      disposeMesh(this.sculpture)
    }
    this.sculpture = sculpture.mesh
    const center = sculpture.origin ? new Vector3(...sculpture.origin) : box.getCenter(new Vector3())
    this.sculpture.position.copy(center).negate()
    this.bounds = box.clone().translate(this.sculpture.position)
    this.scene.add(this.sculpture)
    this.points = []
    this.sculpture.traverse((child) => {
      if (!('material' in child)) return
      if (child.material instanceof ShaderMaterial && child.material.uniforms.uPointScale) {
        Object.assign(child.material.uniforms, this.uniformState)
        this.points.push(child.material)
      }
      if (child instanceof Mesh && child.material instanceof MeshPhysicalMaterial) {
        shadeLighting(child.material, this.uniformState)
      }
    })
    this.projector = photo ? new PhotographicProjector(this.sculpture, box, center, photo) : undefined
    this.setPhoto(this.photoSettings)
    this.setPointScale(this.container.clientHeight * this.pixelRatio, this.pixelRatio)
    if (fit) this.fitView()
    this.dirty = true
  }

  reset() {
    this.fitView(new Vector3(0, 0, 1))
  }

  private fitView(direction = startDirection) {
    if (!this.bounds) return
    const right = new Vector3().crossVectors(this.camera.up, direction).normalize()
    const up = new Vector3().crossVectors(direction, right).normalize()
    const tangent = Math.tan((this.camera.fov * Math.PI) / 360)
    const { min, max } = this.bounds
    let distance = 0
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          const p = new Vector3(x, y, z)
          const horizontal = Math.abs(p.dot(right)) / (tangent * this.camera.aspect * 0.86)
          const vertical = Math.abs(p.dot(up)) / (tangent * 0.79)
          distance = Math.max(distance, Math.max(horizontal, vertical) + p.dot(direction))
        }
    const { autoRotate, enableDamping } = this.controls
    this.controls.autoRotate = false
    this.controls.enableDamping = false
    this.controls.update()
    this.controls.target.set(0, 0, 0)
    this.camera.position.copy(direction).multiplyScalar(Math.max(1, distance))
    this.controls.update()
    this.controls.enableDamping = enableDamping
    this.controls.autoRotate = autoRotate
    this.dirty = true
  }

  private resize(force = false) {
    if (this.exporting || this.lost) return
    const { clientWidth: width, clientHeight: height } = this.container
    if (!width || !height) return
    if (!force && width === this.viewportWidth && height === this.viewportHeight) return
    this.viewportWidth = width
    this.viewportHeight = height
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setDrawingBufferSize(width, height, this.pixelRatio)
    this.setPointScale(height * this.pixelRatio, this.pixelRatio)
    this.dirty = true
  }

  private setPointScale(height: number, scale: number) {
    for (const points of this.points) {
      points.uniforms.uPointScale.value = height / (2 * Math.tan((this.camera.fov * Math.PI) / 360))
      points.uniforms.uMaxPoint.value = Math.min(this.maxPoint, height * 0.036 + scale)
    }
  }

  private renderFrame = () => {
    this.frame = requestAnimationFrame(this.renderFrame)
    if (this.lost || this.exporting) return
    this.controls.update()
    if (!this.dirty) return
    this.renderer.render(this.scene, this.camera)
    this.dirty = false
  }

  private keyboard = (event: KeyboardEvent) => {
    const offset = this.camera.position.clone().sub(this.controls.target)
    const horizontal = event.key === 'ArrowLeft' ? -0.08 : event.key === 'ArrowRight' ? 0.08 : 0
    const vertical = event.key === 'ArrowUp' ? 0.08 : event.key === 'ArrowDown' ? -0.08 : 0
    const zoom = event.key === '+' || event.key === '=' ? 0.9 : event.key === '-' ? 1.11 : 1
    if (!horizontal && !vertical && zoom === 1) return
    event.preventDefault()
    offset.applyAxisAngle(this.camera.up, horizontal)
    const right = this.camera.up.clone().cross(offset).normalize()
    if (Math.abs(offset.clone().normalize().dot(this.camera.up)) < 0.97 || vertical * offset.y < 0) {
      offset.applyAxisAngle(right, -vertical)
    }
    offset.setLength(
      Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, offset.length() * zoom)),
    )
    this.camera.position.copy(this.controls.target).add(offset)
    this.controls.update()
    this.dirty = true
  }

  async capture(edge: number, transparent = false) {
    if (this.lost || this.exporting || !this.sculpture) throw new Error('The viewport is unavailable.')
    const ratio = this.camera.aspect
    const width = ratio >= 1 ? edge : Math.max(1, Math.round(edge * ratio))
    const height = ratio >= 1 ? Math.max(1, Math.round(edge / ratio)) : edge
    const gl = this.renderer.getContext()
    if (edge > gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
      throw new Error('Choose a smaller PNG size on this device.')
    this.exporting = true
    try {
      if (this.lighting?.preset === 'strip') await this.stripReady
      if (this.lost) throw new Error('The viewport is unavailable.')
      this.renderer.setDrawingBufferSize(width, height, 1)
      if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) {
        throw new Error('Choose a smaller PNG size on this device.')
      }
      this.setPointScale(height, 1)
      const background = this.scene.background
      if (transparent) this.scene.background = null
      try {
        this.renderer.render(this.scene, this.camera)
      } finally {
        this.scene.background = background
      }
      return await new Promise<{ blob: Blob; width: number; height: number }>((resolve, reject) => {
        this.renderer.domElement.toBlob((blob) => {
          if (blob) resolve({ blob, width, height })
          else reject(new Error('PNG export failed. Try 2048 px.'))
        }, 'image/png')
      })
    } finally {
      this.exporting = false
      this.resize(true)
    }
  }
}
