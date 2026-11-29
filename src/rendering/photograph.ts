import { CanvasTexture, Mesh, MeshPhysicalMaterial, SRGBColorSpace, type Texture } from 'three'
import { fitSize } from '../analysis/images'

export type TextureStyle = 'photo' | 'grain'

export function photograph(image: HTMLImageElement, maxEdge: number, anisotropy: number) {
  const canvas = document.createElement('canvas')
  const [width, height] = fitSize(image.naturalWidth / image.naturalHeight,
    Math.min(maxEdge, Math.max(image.naturalWidth, image.naturalHeight)))
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return undefined
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, width, height)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = anisotropy
  return texture
}

export function applyPhotograph(mesh: Mesh, texture: Texture, tint: number, colorMix: number) {
  const {material, geometry} = mesh
  if (!(material instanceof MeshPhysicalMaterial) || !geometry.hasAttribute('photoWeight')) return
  material.map = texture
  material.customProgramCacheKey = () => 'sculpture-photo'
  material.onBeforeCompile = shader => {
    shader.uniforms.photoColorMix = {value: colorMix}
    shader.uniforms.photoTint = {value: material.color.clone().setHex(tint)}
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float photoWeight;\nvarying float vPhotoWeight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPhotoWeight = photoWeight;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vPhotoWeight;
        uniform float photoColorMix;
        uniform vec3 photoTint;
      `)
      .replace('#include <map_fragment>', `
        vec3 photoColor = texture2D(map, vMapUv).rgb;
        float photoLight = dot(photoColor, vec3(0.2126, 0.7152, 0.0722));
        vec3 glaze = mix(photoTint * (0.53 + 0.47 * photoLight), photoColor, photoColorMix);
        diffuseColor.rgb = mix(diffuseColor.rgb, glaze, clamp(vPhotoWeight, 0.0, 1.0));
      `)
      .replace('#include <tonemapping_fragment>', `
        #include <tonemapping_fragment>
        float angleToCamera = abs(dot(normal, normalize(vViewPosition)));
        float fidelity = vPhotoWeight * photoColorMix * photoColorMix * smoothstep(0.08, 0.93, angleToCamera);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, photoColor, 0.69 * fidelity);
      `)
  }
}
