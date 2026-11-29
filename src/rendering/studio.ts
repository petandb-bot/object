import {
  ACESFilmicToneMapping, Box3, CanvasTexture, Color, DirectionalLight, HemisphereLight, PerspectiveCamera,
  PMREMGenerator, Scene, ShaderMaterial, SRGBColorSpace, Vector3, WebGLRenderer, type Object3D,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { disposeMesh } from '../engines/geometry'
import type { Sculpture } from '../engines/types'

const backgrounds = {
  charcoal: ['#242421', '#20201e', '#161614'],
  black: ['#0b0b0b', '#050505', '#000000'],
  white: ['#f7f5f0', '#f1efeb', '#e1dfda'],
  gray: ['#a6a5a0', '#969590', '#7f7e78'],
}
export type Background = keyof typeof backgrounds
const illumination = {
  studio: {ambient:1.46, environment:.45, key:[0xffead4,2.65,-3,4,4], fill:[0xdde7ef,.85,4,1,3], rim:[0xffdeb9,2.2,1,4,-4]},
  neutral:{ambient:1.15, environment:.45, key:[0xfffaf2,2.7,-3,4,5], fill:[0xe7efff,.77,4,1,3], rim:[0xdfeaff,1.2,1,4,-4]},
  soft:{ambient:1.70, environment:.56, key:[0xfff5e8,1.85,-3,5,5], fill:[0xe9f1ff,.9,4,2,4], rim:[0xffeedb,.91,1,3,-4]},
  grazing:{ambient:.82, environment:.42, key:[0xf4faff,3.25,-5,1.4,2], fill:[0xffebd9,.43,4,1,4], rim:[0xddebff,1.5,1,5,-4]},
  backlit:{ambient:.95, environment:.60, key:[0xe9f2ff,1.15,-3,4,4], fill:[0xfff0e2,.49,4,1,3], rim:[0xffedcc,3.65,1,4,-5]},
}
export type Lighting = keyof typeof illumination
const startDirection = new Vector3(.54, .24, 1).normalize()

export class Studio {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(38, 1, .04, 80)
  private controls: OrbitControls
  private sculpture?: Object3D
  private points: ShaderMaterial[] = []
  private bounds?: Box3
  private backdrop?: CanvasTexture
  private frame = 0
  private dirty = true
  private lost = false
  private exporting = false
  private pixelRatio = Math.min(devicePixelRatio || 1, matchMedia('(pointer:coarse)').matches ? 1.5 : 2)
  private maxPoint = 32
  private ambient = new HemisphereLight(0xf1efe6,0x514b47,1.46)
  private lights = [new DirectionalLight(),new DirectionalLight(),new DirectionalLight()]
  private lighting?: Lighting

  constructor(private container: HTMLElement, onContext: (lost: boolean) => void) {
    this.renderer = new WebGLRenderer({alpha: true, antialias: true, powerPreference: 'high-performance'})
    this.renderer.setPixelRatio(this.pixelRatio)
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.18
    const gl = this.renderer.getContext()
    this.maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1]
    this.scene.add(this.ambient, ...this.lights)
    const environment = new RoomEnvironment()
    const generator = new PMREMGenerator(this.renderer)
    this.scene.environment = generator.fromScene(environment, .06).texture
    this.setLighting('studio')
    generator.dispose()
    environment.dispose()
    this.setBackground('charcoal')

    const canvas = this.renderer.domElement
    canvas.tabIndex = 0
    canvas.setAttribute('aria-label', '3D sculpture. Use arrow keys to orbit, plus and minus to zoom.')
    container.append(canvas)
    this.camera.position.copy(startDirection).multiplyScalar(7)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = .09
    this.controls.rotateSpeed = .58
    this.controls.zoomSpeed = .65
    this.controls.autoRotateSpeed = .62
    this.controls.minDistance = .38
    this.controls.maxDistance = 45
    this.controls.addEventListener('change', () => this.dirty = true)
    canvas.addEventListener('keydown', this.keyboard)
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      this.lost = true
      onContext(true)
    })
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      this.resize()
      onContext(false)
    })
    new ResizeObserver(this.resize).observe(container)
    this.resize()
    this.frame = requestAnimationFrame(this.renderFrame)
    window.addEventListener('pagehide', event => {
      if (!event.persisted) cancelAnimationFrame(this.frame)
    })
  }

  setLighting(name: Lighting) {
    if (this.lighting === name) return
    const preset = illumination[name]
    this.lighting = name
    this.ambient.intensity = preset.ambient
    this.scene.environmentIntensity = preset.environment
    for (const [index, [color,intensity,x,y,z]] of [preset.key,preset.fill,preset.rim].entries()) {
      const light = this.lights[index]
      light.color.setHex(color)
      light.intensity = intensity
      light.position.set(x,y,z)
    }
    this.dirty = true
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
    gradient.addColorStop(.53, stops[1])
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

  show(sculpture: Sculpture, box: Box3, fit: boolean) {
    if (this.sculpture) {
      this.scene.remove(this.sculpture)
      disposeMesh(this.sculpture)
    }
    this.sculpture = sculpture.mesh
    const center = box.getCenter(new Vector3())
    this.sculpture.position.copy(center).negate()
    this.bounds = box.clone().translate(center.negate())
    this.scene.add(this.sculpture)
    this.points = []
    this.sculpture.traverse(child => {
      if ('material' in child && child.material instanceof ShaderMaterial && child.material.uniforms.uPointScale)
        this.points.push(child.material)
    })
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
    const tangent = Math.tan(this.camera.fov * Math.PI / 360)
    const {min, max} = this.bounds
    let distance = 0
    for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
      const p = new Vector3(x, y, z)
      const horizontal = Math.abs(p.dot(right)) / (tangent * this.camera.aspect * .86)
      const vertical = Math.abs(p.dot(up)) / (tangent * .79)
      distance = Math.max(distance, Math.max(horizontal, vertical) + p.dot(direction))
    }
    const {autoRotate, enableDamping} = this.controls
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

  private resize = () => {
    if (this.exporting || this.lost) return
    const {clientWidth: width, clientHeight: height} = this.container
    if (!width || !height) return
    const ratio = width / height
    const fit = Math.abs(Math.log(ratio / this.camera.aspect)) > .35
    this.camera.aspect = ratio
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
    this.setPointScale(height * this.pixelRatio, this.pixelRatio)
    if (fit && this.bounds) this.fitView(this.camera.position.clone().sub(this.controls.target).normalize())
    this.dirty = true
  }

  private setPointScale(height: number, scale: number) {
    for (const points of this.points) {
      points.uniforms.uPointScale.value = height / (2 * Math.tan(this.camera.fov * Math.PI / 360))
      points.uniforms.uMaxPoint.value = Math.min(this.maxPoint, height * .036 + scale)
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
    const horizontal = event.key === 'ArrowLeft' ? -.08 : event.key === 'ArrowRight' ? .08 : 0
    const vertical = event.key === 'ArrowUp' ? .08 : event.key === 'ArrowDown' ? -.08 : 0
    const zoom = event.key === '+' || event.key === '=' ? .9 : event.key === '-' ? 1.11 : 1
    if (!horizontal && !vertical && zoom === 1) return
    event.preventDefault()
    offset.applyAxisAngle(this.camera.up, horizontal)
    const right = this.camera.up.clone().cross(offset).normalize()
    if (Math.abs(offset.clone().normalize().dot(this.camera.up)) < .97 || vertical * offset.y < 0) {
      offset.applyAxisAngle(right, -vertical)
    }
    offset.setLength(Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, offset.length() * zoom)))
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
    if (edge > gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) throw new Error('Choose a smaller PNG size on this device.')
    this.exporting = true
    try {
      this.renderer.setPixelRatio(1)
      this.renderer.setSize(width, height, false)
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
      return new Promise<{blob: Blob; width: number; height: number}>((resolve, reject) => {
        this.renderer.domElement.toBlob(blob => {
          if (blob) resolve({blob, width, height})
          else reject(new Error('PNG export failed. Try 2048 px.'))
        }, 'image/png')
      })
    } finally {
      this.exporting = false
      this.renderer.setPixelRatio(this.pixelRatio)
      this.resize()
    }
  }
}
