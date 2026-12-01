import { CanvasTexture, Mesh, MeshPhysicalMaterial, SRGBColorSpace, type Texture } from 'three'
import { fitSize } from '../analysis/images'
import { baseExposure } from './lighting'

export type TextureStyle = 'photo' | 'grain'

export function photograph(image: HTMLImageElement, maxEdge: number, anisotropy: number) {
  const canvas = document.createElement('canvas')
  const [width, height] = fitSize(
    image.naturalWidth / image.naturalHeight,
    Math.min(maxEdge, Math.max(image.naturalWidth, image.naturalHeight)),
  )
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

export function applyPhotograph(
  mesh: Mesh,
  texture: Texture,
  tint: number,
  colorMix: number,
  regional = false,
) {
  const { material, geometry } = mesh
  if (!(material instanceof MeshPhysicalMaterial) || !geometry.hasAttribute('photoWeight')) return
  material.map = texture
  material.customProgramCacheKey = () => (regional ? 'sculpture-region-photo' : 'sculpture-photo')
  material.onBeforeCompile = (shader) => {
    shader.uniforms.photoColorMix = { value: colorMix }
    shader.uniforms.photoTint = { value: material.color.clone().setHex(tint) }
    shader.uniforms.regionalPhoto = { value: Number(regional) }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float photoWeight;\nvarying float vPhotoWeight;\nvarying vec3 vPhotoLocal;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPhotoWeight = photoWeight;\nvPhotoLocal = position;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vPhotoWeight;
        varying vec3 vPhotoLocal;
        uniform float regionalPhoto;
        uniform float photoColorMix;
        uniform vec3 photoTint;
      `,
      )
      .replace(
        '#include <map_fragment>',
        `
        vec3 photoColor = texture2D(map, vMapUv).rgb;
        float photoLight = dot(photoColor, vec3(0.2126, 0.7152, 0.0722));
        vec3 glaze = mix(photoTint * (0.53 + 0.47 * photoLight), photoColor, photoColorMix);
        vec3 localFacing = cross(dFdx(vPhotoLocal), dFdy(vPhotoLocal));
        float projection = abs(localFacing.z) / max(length(localFacing), 0.0000000001);
        float photoCoverage = clamp(vPhotoWeight, 0.0, 1.0) * mix(1.0, smoothstep(0.13, 0.61, projection), regionalPhoto);
        if (regionalPhoto < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, glaze, photoCoverage);
      `,
      )
      .replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        if (regionalPhoto > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, glaze, photoCoverage);
      `,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `
        #include <tonemapping_fragment>
        float angleToCamera = abs(dot(normal, normalize(vViewPosition)));
        float fidelity = photoCoverage * photoColorMix * photoColorMix * smoothstep(0.08, 0.93, angleToCamera);
        vec3 sourceColor = photoColor;
        #ifdef TONE_MAPPING
          sourceColor = mix(photoColor, toneMapping(photoColor), clamp(abs(toneMappingExposure - ${baseExposure}), 0.0, 1.0));
        #endif
        gl_FragColor.rgb = mix(gl_FragColor.rgb, sourceColor, 0.69 * fidelity);
      `,
      )
  }
}
