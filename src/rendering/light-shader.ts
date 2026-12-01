import { Vector3, Vector4, type MeshPhysicalMaterial } from 'three'

export function lightingUniforms() {
  return {
    objectReflection: { value: new Vector3(1, 1, 1) },
    objectRaw: { value: 0 },
    objectExposure: { value: 1 },
    objectPointKey: { value: new Vector4(0, 0, 1, 0) },
    objectPointContrast: { value: 0.52 },
  }
}

export type LightingUniforms = ReturnType<typeof lightingUniforms>

export function shadeLighting(material: MeshPhysicalMaterial, uniforms: LightingUniforms) {
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => 'object-light-surface:' + key
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 objectReflection;
        uniform float objectRaw;
        uniform float objectExposure;
      `,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        // Preserve a diffuse read of the metal when specular light is suppressed.
        metalnessFactor *= mix(0.10, 1.0, max(objectReflection.x, objectReflection.y));
      `,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directSpecular *= objectReflection.x;
        reflectedLight.indirectSpecular *= objectReflection.y;
        #ifdef USE_CLEARCOAT
          material.clearcoat *= objectReflection.z;
        #endif
      `,
      )
      .replace(
        '#include <colorspace_fragment>',
        `
        if (objectRaw > 0.5) gl_FragColor.rgb = diffuseColor.rgb * objectExposure;
        #include <colorspace_fragment>
      `,
      )
  }
}
