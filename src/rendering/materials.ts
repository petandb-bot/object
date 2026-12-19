import { Color, DoubleSide, MeshPhysicalMaterial, ShaderMaterial, Vector3, Vector4 } from 'three'
import { projectionFragment, projectionVertex } from './projection-shader'

export const materials = {
  Original: {swatch:'#ae805f', tint:0xffffff, roughness:.68, metalness:.14, opacity:1, colorMix:1, coat:.13},
  Mineral: {swatch:'#bfb4a0', tint:0xc5b9a4, roughness:.96, metalness:.04, opacity:1, colorMix:.16, coat:0},
  Glass: {swatch:'#94a99f', tint:0xb7d9cc, roughness:.22, metalness:.16, opacity:.37, colorMix:.33, coat:.85},
  Metal: {swatch:'#746e64', tint:0xaa9380, roughness:.31, metalness:.8, opacity:1, colorMix:.24, coat:.32},
  Membrane: {swatch:'#aa7569', tint:0xd39d8b, roughness:.53, metalness:.05, opacity:.59, colorMix:.4, coat:.26},
  Carbon: {swatch:'#3c3c38', tint:0x535351, roughness:.77, metalness:.36, opacity:1, colorMix:.11, coat:.34},
  Pale: {swatch:'#dedbd0', tint:0xece6d6, roughness:.83, metalness:.02, opacity:1, colorMix:.035, coat:.02},
}
export type MaterialName = keyof typeof materials
export const materialNames = Object.keys(materials) as MaterialName[]

export function surfaceMaterial(name: MaterialName, flatShading = false) {
  const p = materials[name]
  return new MeshPhysicalMaterial({
    vertexColors: true,
    side: DoubleSide,
    flatShading,
    roughness: p.roughness,
    metalness: p.metalness,
    clearcoat: p.coat,
    clearcoatRoughness: p.roughness,
    opacity: p.opacity,
    transparent: p.opacity < 1,
    depthWrite: p.opacity === 1,
    forceSinglePass: name !== 'Glass',
  })
}

export function pointMaterial(name: MaterialName, volume = false) {
  const p = materials[name]
  return new ShaderMaterial({
    vertexColors: true,
    transparent: volume || p.opacity < 1,
    depthWrite: !volume && p.opacity === 1,
    uniforms: {
      uPointScale: { value: 380 },
      uMaxPoint: { value: 30 },
      uTint: { value: new Color(p.tint) },
      uColorMix: { value: p.colorMix },
      uOpacity: { value: p.opacity },
      uVolume: { value: Number(volume) },
      uMetal: { value: p.metalness },
      uRough: { value: p.roughness },
      objectRaw: { value: 0 },
      objectExposure: { value: 1 },
      objectReflection: { value: new Vector3(1, 1, 1) },
      objectPointKey: { value: new Vector4(0, 0, 1, 0) },
      objectPointContrast: { value: 0.52 },
    },
    vertexShader: `
      #ifdef OBJECT_PHOTO
        ${projectionVertex}
        varying float vPointFacing;
      #endif
      attribute float aSize;
      attribute float aWeight;
      uniform float uPointScale;
      uniform float uMaxPoint;
      varying vec3 vColor;
      varying float vWeight;
      void main() {
        #ifdef OBJECT_PHOTO
          vReceiver = (photoView * vec4(position, 1.0)).xyz;
          vec3 eye = (photoView * inverse(modelViewMatrix))[3].xyz;
          vPointFacing = dot(normalize(eye - vReceiver), normalize(-vReceiver));
        #endif
        vColor = color;
        vWeight = aWeight;
        vec4 cameraPoint = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * cameraPoint;
        gl_PointSize = clamp(aSize * uPointScale / max(0.2, -cameraPoint.z), 0.8, uMaxPoint);
      }`,
    fragmentShader: `
      #ifdef OBJECT_PHOTO
        uniform sampler2D map;
        varying float vPointFacing;
        ${projectionFragment}
      #endif
      varying vec3 vColor;
      varying float vWeight;
      uniform vec3 uTint;
      uniform float uColorMix;
      uniform float uOpacity;
      uniform float uVolume;
      uniform float uMetal;
      uniform float uRough;
      uniform vec3 objectReflection;
      uniform float objectRaw;
      uniform float objectExposure;
      uniform vec4 objectPointKey;
      uniform float objectPointContrast;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float radius = dot(p, p);
        if (radius > 1.0) discard;
        float normalZ = sqrt(1.0 - radius);
        vec3 key = mix(vec3(-0.38, 0.46, 0.80), normalize(mat3(viewMatrix) * objectPointKey.xyz), objectPointKey.w);
        float diffuse = (0.91 - objectPointContrast * 0.67) +
          objectPointContrast * max(0.0, dot(vec3(p.x, -p.y, normalZ), key));
        float shine = pow(max(0.0, normalZ - 0.37 * p.x - 0.23 * p.y), 5.0 + 20.0 * (1.0 - uRough));
        vec3 pigment = mix(uTint * (0.44 + 0.30 * vWeight), vColor, uColorMix);
        #ifdef OBJECT_PHOTO
          if (photoMode > 0.5) {
            vec4 layer = photographicLayer(1.0, vWeight, vec3(0., uRough, 0.5));
            pigment = mix(pigment, layer.rgb, layer.a * (photoMode == SKIN ? 1.0 : smoothstep(0., 0.5, vPointFacing)));
          }
        #endif
        vec3 rgb = pigment * diffuse + vec3(0.025 * shine * uMetal * objectReflection.x);
        float alpha = mix(1.0, (1.0 - radius) * (0.16 + vWeight * 0.53), uVolume) * uOpacity;
        gl_FragColor = vec4(rgb, alpha);
        #include <tonemapping_fragment>
        if (objectRaw > 0.5) gl_FragColor.rgb = pigment * objectExposure;
        #include <colorspace_fragment>
      }
    `,
  })
}

export function surfaceColor(name: MaterialName, rgb: [number, number, number], light = 1): [number, number, number] {
  const p = materials[name]
  const tint = tintColors[name]
  const brightness = light * (.53 + Math.min(.47, (rgb[0] + rgb[1] + rgb[2]) * .33))
  return [
    tint.r * brightness * (1 - p.colorMix) + rgb[0] * p.colorMix,
    tint.g * brightness * (1 - p.colorMix) + rgb[1] * p.colorMix,
    tint.b * brightness * (1 - p.colorMix) + rgb[2] * p.colorMix,
  ]
}

const tintColors = Object.fromEntries(materialNames.map(name => [name, new Color(materials[name].tint)])) as Record<MaterialName, Color>
