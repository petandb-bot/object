import { Color, FrontSide, type MeshPhysicalMaterial } from 'three'
import { profiles } from '../morphology/behavior'
import type { PartData } from '../morphology/types'

export function shadeMatter(
  material: MeshPhysicalMaterial,
  { behavior: role, closed, embedded }: Pick<PartData, 'behavior' | 'closed' | 'embedded'>,
  original: boolean,
) {
  const profile = profiles[role]
  const { roughness, metalness, coat, micro, frequency } = profile.surface
  const { opacity, absorption, tint } = profile.optical
  const anisotropy = role === 'fiber' ? 0.82 : role === 'alloy' ? 0.42 : 0
  const patina = role === 'alloy' ? 0.25 : 0
  if (original) {
    material.roughness = roughness
    material.metalness = metalness
    material.clearcoat = role === 'wax' ? coat * 0.62 : coat
    material.clearcoatRoughness = role === 'inclusion' ? roughness + 0.13 : roughness
  }
  if (!embedded) material.opacity *= opacity
  material.transparent = material.opacity < 1
  material.depthWrite = !material.transparent
  const shell = closed && (role === 'inclusion' || role === 'wax')
  if (shell && material.transparent) material.side = FrontSide
  if (role === 'skin' && !closed) material.forceSinglePass = true
  // Alpha compositing keeps the shell compatible with transparent PNG capture.
  const applyPhoto = material.onBeforeCompile
  const photoKey = material.map ? 'photo' : 'pigment'
  material.customProgramCacheKey = () => 'matter-light-surface:' + photoKey
  material.onBeforeCompile = (shader, renderer) => {
    applyPhoto.call(material, shader, renderer)
    shader.uniforms.matterMicro = { value: micro }
    shader.uniforms.matterFrequency = { value: frequency }
    shader.uniforms.matterAnisotropy = { value: anisotropy }
    shader.uniforms.matterPatina = { value: patina }
    shader.uniforms.matterAbsorption = { value: embedded ? 0 : absorption }
    shader.uniforms.matterShell = { value: Number(role === 'inclusion') }
    shader.uniforms.matterTint = { value: new Color(tint[0], tint[1], tint[2]) }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 materialData;
        varying vec3 vMatterData;
        varying vec3 vMatterPosition;
      `,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMatterData = materialData;
        vMatterPosition = position;
      `,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMatterData;
        varying vec3 vMatterPosition;
        uniform float matterMicro;
        uniform float matterFrequency;
        uniform float matterAnisotropy;
        uniform float matterPatina;
        uniform float matterAbsorption;
        uniform float matterShell;
        uniform vec3 matterTint;
      `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec3 grainPosition = vMatterPosition * matterFrequency;
        grainPosition.y *= 1.0 - matterAnisotropy * 0.9;
        float footprint = max(length(dFdx(grainPosition)), length(dFdy(grainPosition)));
        float reliefFade = 1.0 - smoothstep(0.55, 1.65, footprint);
        float grain = 0.28 * sin(dot(grainPosition, vec3(0.81, 1.48, 0.53))
          + 1.7 * sin(dot(grainPosition, vec3(0.57, -0.38, 0.94))))
          + 0.16 * sin(dot(grainPosition, vec3(1.67, -1.16, 0.82)));
        grain *= reliefFade * (0.18 + 1.04 * vMatterData.y);
        float oxidation = matterPatina *
          smoothstep(0.19, 0.77, vMatterData.x + vMatterData.y * 0.6);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.67, 0.76, 0.71), oxidation);
        roughnessFactor = clamp(roughnessFactor + matterMicro * (grain + vMatterData.x * 0.8)
          + (vMatterData.y - 0.5) * matterMicro * 0.93 + oxidation, 0.12, 1.0);
      `,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec3 dpx = dFdx(-vViewPosition);
        vec3 dpy = dFdy(-vViewPosition);
        vec3 rx = cross(dpy, normal);
        vec3 ry = cross(normal, dpx);
        float area = dot(dpx, rx);
        float relief = grain * matterMicro * (0.007 + 0.010 * vMatterData.x);
        normal = normalize(max(0.000001, abs(area)) * normal
          - sign(area) * (dFdx(relief) * rx + dFdy(relief) * ry));
        if (matterAbsorption > 0.0) {
          float angle = abs(dot(nonPerturbedNormal, normalize(vViewPosition)));
          float pathLength = vMatterData.z / (0.48 + angle);
          float absorbed = 1.0 - exp(-matterAbsorption * pathLength);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.6 + 0.55 * matterTint), absorbed);
          float edge = pow(1.0 - angle, 2.0);
          float shellAlpha = 0.57 + 0.26 * absorbed + 0.21 * edge;
          diffuseColor.a *= mix(0.86 + 0.14 * absorbed, shellAlpha, matterShell);
        }
      `,
      )
  }
}
