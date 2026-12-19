import {
  Box3,
  DepthTexture,
  DoubleSide,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  Points,
  RedFormat,
  ShaderMaterial,
  UnsignedIntType,
  Vector3,
  WebGLRenderTarget,
  type Material,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from 'three'
import { fieldOfView, fitDistance } from './framing'

export type PhotographicExpression = 'material' | 'projection' | 'transfer' | 'skin'
const modes = { material: 0, projection: 1, transfer: 2, skin: 3 } as const
export interface PhotoSettings {
  expression: PhotographicExpression
  presence: number
  coverage: number
}
export const defaultPhoto: Readonly<PhotoSettings> = {
  expression: 'material',
  presence: 1,
  coverage: 0.5,
}

export interface PhotoSource {
  texture: Texture
  aspect: number
  span: number
  compact: boolean
}

// 正面の基準距離は正方形の Reset View と同じ。写真の中心は生成時の原点に残す。
export function projectionFrame(
  box: Box3,
  center: Vector3,
  { aspect, span, compact }: PhotoSource,
) {
  const width = span * Math.min(1, aspect)
  const height = width / aspect
  const extent = box.clone().translate(center.clone().negate())
  const { min, max } = extent
  const distance = fitDistance(extent, new Vector3(0, 0, 1), 1)
  const near = Math.max(0.01, distance - max.z - 0.04)
  const far = distance - min.z + 0.04
  const camera = new PerspectiveCamera(fieldOfView, aspect, near, far)
  const scale = near / distance
  camera.projectionMatrix.makePerspective(
    (-width / 2 - center.x) * scale,
    (width / 2 - center.x) * scale,
    (height / 2 - center.y) * scale,
    (-height / 2 - center.y) * scale,
    near,
    far,
  )
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  camera.position.copy(center)
  camera.position.z += distance
  camera.updateMatrixWorld()
  const edge = compact ? 640 : 1024
  const w = Math.max(1, Math.round((edge * width) / span))
  const h = Math.max(1, Math.round((edge * height) / span))
  return { camera, w, h, pointScale: (h * distance) / height }
}

export class PhotographicProjector {
  private target?: WebGLRenderTarget
  private frame: ReturnType<typeof projectionFrame>
  private uniforms
  private localView: Matrix4

  constructor(
    private root: Object3D,
    box: Box3,
    center: Vector3,
    source: PhotoSource,
  ) {
    this.frame = projectionFrame(box, center, source)
    const { camera, pointScale } = this.frame
    this.localView = camera.matrixWorldInverse.clone()
    const size = box.getSize(new Vector3())
    const minimum = Math.max(size.x, size.y, size.z, 1e-4) * 0.24
    this.uniforms = {
      skinCenter: { value: box.getCenter(new Vector3()).applyMatrix4(this.localView) },
      skinScale: { value: new Vector3(2, 2, 2).divide(size.clampScalar(minimum, Infinity)) },
      photoMode: { value: 0 },
      photoPresence: { value: defaultPhoto.presence },
      transferCoverage: { value: defaultPhoto.coverage },
      photoDepth: { value: null as DepthTexture | null },
      photoLens: { value: camera.projectionMatrix },
      photoRange: { value: new Vector3(camera.near, camera.far, pointScale) },
    }
    root.updateWorldMatrix(true, true)
    const worldView = this.localView.clone().multiply(root.matrixWorld.clone().invert())
    root.traverse((child) => {
      if (!(child instanceof Points || child instanceof Mesh)) return
      const material: Material = child.material
      const photoView = { value: worldView.clone().multiply(child.matrixWorld) }
      if (child instanceof Points && material instanceof ShaderMaterial) {
        material.defines.OBJECT_PHOTO = 1
        Object.assign(material.uniforms, this.uniforms, { photoView, map: { value: source.texture } })
        return
      }
      if (!(material instanceof MeshPhysicalMaterial && material.map)) return
      const compile = material.onBeforeCompile
      const key = material.customProgramCacheKey()
      material.customProgramCacheKey = () => 'object-projector:' + key
      material.onBeforeCompile = (shader, renderer) => {
        compile.call(material, shader, renderer)
        Object.assign(shader.uniforms, this.uniforms, { photoView })
      }
    })
  }

  update(settings: PhotoSettings, renderer: WebGLRenderer) {
    const { expression, presence, coverage } = settings
    if ((expression === 'projection' || expression === 'transfer') && !this.target) this.buildDepth(renderer)
    this.uniforms.photoMode.value = modes[expression]
    this.uniforms.photoPresence.value = presence
    this.uniforms.transferCoverage.value = coverage
  }

  private buildDepth(renderer: WebGLRenderer) {
    const { camera, w, h, pointScale } = this.frame
    const depth = new DepthTexture(w, h, UnsignedIntType)
    const target = new WebGLRenderTarget(w, h, { format: RedFormat, depthTexture: depth })
    const previous = renderer.getRenderTarget()
    const meshDepth = new MeshDepthMaterial({ side: DoubleSide, colorWrite: false })
    const pointDepth = new ShaderMaterial({
      colorWrite: false,
      uniforms: { scale: { value: pointScale } },
      vertexShader: `
        attribute float aSize;
        uniform float scale;
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
          gl_PointSize = max(1., aSize * scale / gl_Position.w);
        }`,
      fragmentShader: `
        void main() {
          if (distance(gl_PointCoord,vec2(0.5)) > 0.5) discard;
          gl_FragColor = vec4(1.);
        }`,
    })
    const saved = new Map<Mesh | Points, Material | Material[]>()
    try {
      this.root.updateWorldMatrix(true, true)
      camera.matrixAutoUpdate = false
      camera.matrix.copy(this.root.matrixWorld).multiply(this.localView.clone().invert())
      camera.updateMatrixWorld(true)
      this.root.traverse((child) => {
        if (child instanceof Mesh || child instanceof Points) {
          saved.set(child, child.material)
          child.material = child instanceof Mesh ? meshDepth : pointDepth
        }
      })
      renderer.setRenderTarget(target)
      const gl = renderer.getContext()
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Projection depth buffer unavailable.')
      renderer.render(this.root, camera)
      this.target = target
      this.uniforms.photoDepth.value = depth
    } finally {
      renderer.setRenderTarget(previous)
      for (const [child, material] of saved) child.material = material
      meshDepth.dispose()
      pointDepth.dispose()
      if (!this.target) target.dispose()
    }
  }

  dispose() {
    this.target?.dispose()
    this.target = undefined
    this.uniforms.photoDepth.value = null
    this.uniforms.photoMode.value = 0
  }
}
