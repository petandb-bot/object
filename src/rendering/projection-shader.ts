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

  uniform vec3 skinCenter;
  uniform vec3 skinScale;
  const float SKIN = 3.0;

  vec4 skinLayer() {
    vec3 p = (vReceiver - skinCenter) * skinScale;
    // 軸を奥へ寄せ、写真の両端が合う線を背面の片側へ逃がす。
    float sweep = (0.48 + 0.18 * p.y) * smoothstep(0.0, 0.95, -p.z);
    vec2 radial = vec2(p.x + sweep, p.z + 0.28);
    float r = length(radial);
    float angle = r > 0.0001 ? atan(radial.x, radial.y) : 0.0;
    // 正面に広めの画幅を割り当て、奥行きと軸からの距離で縦方向も変形させる。
    vec2 dir = radial / max(r, 0.0001);
    float u = 0.5 + angle * 0.15915494 + dir.x * (0.075 + 0.05 * dir.y);
    float v = 0.5 + p.y * (0.46 - 0.06 * min(r, 1.0))
              - 0.06 * p.z * (1.0 - 0.6 * abs(p.y));
    // 背面の角度の折り返しを縮小率に含めない。写真の両端は混ぜずに素地へ戻す。
    vec2 uv = vec2(u, v);
    vec2 dx = dFdx(uv);
    vec2 dy = dFdy(uv);
    dx.x -= floor(dx.x + 0.5);
    dy.x -= floor(dy.x + 0.5);
    float seamWidth = mix(0.022, 0.009, smoothstep(0.13, 0.65, r));
    float edge = smoothstep(0.0, seamWidth, min(u, 1.0 - u));
    vec3 ink = textureGrad(map, uv, dx, dy).rgb;
    return vec4(ink, photoPresence * edge * smoothstep(0.02, 0.13, r));
  }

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
    if (photoMode == SKIN) return skinLayer();
    vec4 clip = photoLens * vec4(vReceiver, 1.0);
    vec2 uv = 0.5 + 0.5 * clip.xy / clip.w;
    vec2 texel = 1.0 / vec2(textureSize(photoDepth, 0));
    vec2 edge = min(uv, 1.0 - uv);
    float feather = 0.115 - 0.065 * facing;
    if (photoMode == 1.0) {
      // 奥に退く面ほど緩やかに素地へ移す。四隅では両軸を独立に減衰する。
      float recess = smoothstep(photoRange.x, photoRange.y, clip.w);
      feather *= 1.0 + 0.85 * recess;
    }
    vec2 border = smoothstep(vec2(0.0), vec2(feather), edge);
    float coverage = photoMode == 1.0 ? border.x * border.y : min(border.x, border.y);
    float mask = coverage * smoothstep(0.045, 0.38, facing);
    float z = clip.w;
    float pixel = z / photoRange.z;
    float tolerance = min(0.024, pixel * (0.55 + 1.25 * sqrt(max(0.0,1.0-facing*facing)) / max(0.15,facing)));
    vec2 offset = texel * 0.28;
    mask *= 0.25 * (visibleSample(uv + offset, z, tolerance) + visibleSample(uv - offset, z, tolerance)
          + visibleSample(uv + vec2(offset.x,-offset.y), z, tolerance)
          + visibleSample(uv + vec2(-offset.x,offset.y), z, tolerance));

    vec3 detail = texture2D(map, uv).rgb;
    if (photoMode == 2.0) {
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
      // 連続した面では、顔料の残る境界を維持しつつ細部の回復を早める。
      detail = mix(pigment, detail, smoothstep(0.0, 0.105 - 0.045 * support, adhesion));
      mask *= 0.24 * smoothstep(-0.1, 0.03, adhesion) + 0.76 * smoothstep(0.005, 0.12 - 0.04 * support, adhesion);
    }
    return vec4(detail, mask * photoPresence);
  }
`
