import type { WebGLProgramParametersWithUniforms } from 'three'

export const projectionVertex = `
  uniform mat4 photoView;
  varying vec3 vReceiver;
`

export const projectionFragment = `
  uniform float photoMode;
  uniform float photoPresence;
  uniform float transferCoverage;
  uniform sampler2D photoDepth;
  uniform mat4 photoLens;
  uniform vec3 photoRange;
  varying vec3 vReceiver;

  float receiverDepth(vec2 uv) {
    float depth = texture2D(photoDepth, uv).r;
    return photoRange.x * photoRange.y / mix(photoRange.y, photoRange.x, depth);
  }

  float continuity(vec2 uv, vec2 offset, float z, float span) {
    float before = receiverDepth(uv - offset);
    float after = receiverDepth(uv + offset);
    float bend = abs(before + after - 2.0 * z);
    return 1.0 - smoothstep(span * 0.2, span * 1.6, bend);
  }

  // 同じ面の傾斜には余裕を持たせ、離れた層は透過させない。
  float visibleSample(vec2 uv, float z, float tolerance) {
    return smoothstep(-tolerance, -0.1 * tolerance, receiverDepth(uv) - z);
  }

  vec4 photographicLayer(float facing, float memory, vec3 matter) {
    vec4 clip = photoLens * vec4(vReceiver, 1.0);
    vec2 uv = 0.5 + 0.5 * clip.xy / clip.w;
    vec2 texel = 1.0 / vec2(textureSize(photoDepth, 0));
    vec2 edge = min(uv, 1.0 - uv);
    float mask = smoothstep(0.0, 0.115 - 0.065 * facing, min(edge.x, edge.y)) * smoothstep(0.045, 0.38, facing);
    float z = clip.w;
    float pixel = z / photoRange.z;
    float tolerance = min(0.024, pixel * (0.55 + 1.25 * sqrt(max(0.0,1.0-facing*facing)) / max(0.15,facing)));
    vec2 offset = texel * 0.28;
    mask *= 0.25 * (visibleSample(uv + offset, z, tolerance) + visibleSample(uv - offset, z, tolerance)
          + visibleSample(uv + vec2(offset.x,-offset.y), z, tolerance)
          + visibleSample(uv + vec2(-offset.x,offset.y), z, tolerance));

    vec3 detail = texture2D(map, uv).rgb;
    if (photoMode > 1.5) {
      // 固定投影上での面の連続性。傾斜のある平面でも二階差分は小さい。
      float span = 0.12;
      vec2 stepUV = texel * span / pixel;
      float support = 0.25 * (
        continuity(uv, vec2(stepUV.x,0.), z, span) +
        continuity(uv, vec2(0.,stepUV.y), z, span) +
        continuity(uv, stepUV * 1.6, z, span * 2.26) +
        continuity(uv, vec2(stepUV.x,-stepUV.y) * 1.6, z, span * 2.26));
      float relief = 1.0 - smoothstep(photoRange.x, photoRange.y, z);
      float bond = 0.31 * support + 0.22 * facing + 0.28 * relief + 0.095 * memory
                 + 0.12 * matter.z - 0.22 * matter.x - 0.13 * matter.y;
      float lod = max(0.0, log2(float(max(textureSize(map,0).x, textureSize(map,0).y)) / 56.0));
      vec3 pigment = textureLod(map, uv, lod).rgb;
      vec3 field = textureLod(map, uv, lod + 2.0).rgb;
      bond += 0.065 * smoothstep(0.03, 0.36, length(pigment - field));
      float adhesion = bond - mix(0.78, 0.11, pow(transferCoverage, 2.25));
      detail = mix(pigment, detail, smoothstep(0.0, 0.105, adhesion));
      mask *= 0.24 * smoothstep(-0.1, 0.03, adhesion) + 0.76 * smoothstep(0.005, 0.12, adhesion);
    }
    return vec4(detail, mask * photoPresence);
  }
`

export function projectPoints(shader: WebGLProgramParametersWithUniforms) {
  shader.vertexShader =
    'varying float vPointFacing;\n' +
    projectionVertex +
    shader.vertexShader.replace(
      'void main() {',
      `void main() {
        vReceiver = (photoView * vec4(position, 1.0)).xyz;
        vec3 eye = (photoView * inverse(modelViewMatrix))[3].xyz;
        vPointFacing = dot(normalize(eye - vReceiver), normalize(-vReceiver));`,
    )
  shader.fragmentShader =
    'uniform sampler2D map;\nvarying float vPointFacing;\n' +
    projectionFragment +
    shader.fragmentShader.replace(
      'vec3 rgb = pigment',
      `
      if (photoMode > 0.5) {
        vec4 layer = photographicLayer(1.0, vWeight, vec3(0.,uRough,0.5));
        pigment = mix(pigment,layer.rgb,layer.a * smoothstep(0.,0.5,vPointFacing));
      }
      vec3 rgb = pigment`,
    )
}
