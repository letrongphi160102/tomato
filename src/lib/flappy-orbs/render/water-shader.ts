import type { RgbTuple } from '@/lib/flappy-orbs/biomes';
import {
  GlProgram,
  Mesh,
  MeshGeometry,
  Shader,
  UniformGroup,
} from '@/lib/flappy-orbs/render/pixi-runtime';

const WATER_VERTEX = `#version 300 es
precision highp float;

in vec2 aPosition;
in vec2 aUV;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out vec2 vUV;

void main() {
  vUV = aUV;
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}
`;

const WATER_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUV;
out vec4 finalColor;

uniform float uTime;
uniform float uScroll;
uniform vec3 uHorizonRgb;
uniform vec3 uWaterTint;
uniform vec3 uSunRgb;

void main() {
  vec2 uv = vUV;
  float swellA = sin(uv.x * 16.0 + uScroll * 0.045 + uTime * 1.8 + uv.y * 5.5);
  float swellB = cos(uv.x * 34.0 - uScroll * 0.032 + uTime * 2.4 - uv.y * 10.5);
  float micro = sin(uv.x * 68.0 + uScroll * 0.075 + uTime * 3.2 + uv.y * 18.0);
  float ripple = swellA * 0.48 + swellB * 0.34 + micro * 0.18;

  // Deep realistic sea gradient: sunlit turquoise near horizon fading to rich deep marine water
  vec3 shallowTint = mix(uHorizonRgb * 0.92, uWaterTint * 1.55, 0.55);
  vec3 deepTint = uWaterTint * 0.62;
  vec3 base = mix(shallowTint, deepTint, smoothstep(0.0, 0.95, uv.y));

  // Layered rolling wave crests & specular sun sparkle
  float crestLine = smoothstep(0.55, 0.92, swellA * 0.6 + swellB * 0.4) * (1.0 - uv.y * 0.45);
  float glint = smoothstep(0.68, 0.98, ripple) * (1.0 - uv.y * 0.6);
  float sunTrack = exp(-abs(uv.x - 0.72 + ripple * 0.04) * 6.5) * 0.38 * (1.0 - uv.y * 0.35);
  float horizonMist = smoothstep(0.18, 0.0, uv.y);
  float shorelineFoam =
    smoothstep(0.10, 0.0, uv.y) *
    (0.45 + 0.55 * sin(uv.x * 32.0 + uScroll * 0.08 + uTime * 2.1));

  vec3 color =
    base +
    vec3(0.45, 0.82, 0.96) * crestLine * 0.16 +
    uSunRgb * (glint * 0.36 + sunTrack) +
    uHorizonRgb * horizonMist * 0.24 +
    vec3(0.95, 0.99, 1.0) * shorelineFoam * 0.34;

  // Proper premultiplied alpha output for seamless WebGL blending over the sea floor
  float alpha = mix(0.84, 0.96, smoothstep(0.0, 0.35, uv.y));
  finalColor = vec4(clamp(color, 0.0, 1.0) * alpha, alpha);
}
`;

export interface WaterLayerHandle {
  readonly mesh: Mesh<MeshGeometry, Shader>;
  setVisible(visible: boolean): void;
  resize(width: number, waterHeightPx: number, fullHeightPx: number): void;
  update(
    timeSec: number,
    scrollDistance: number,
    horizonRgb: RgbTuple,
    waterTint: RgbTuple,
    sunRgb: RgbTuple,
  ): void;
  destroy(): void;
}

export function createWaterLayer(
  width: number,
  waterHeightPx: number,
  fullHeightPx: number,
): WaterLayerHandle {
  const topY = fullHeightPx - waterHeightPx;
  const positions = new Float32Array([0, topY, width, topY, width, fullHeightPx, 0, fullHeightPx]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);

  const geometry = new MeshGeometry({ positions, uvs, indices });
  const waterUniforms = new UniformGroup({
    uTime: { value: 0, type: 'f32' },
    uScroll: { value: 0, type: 'f32' },
    uHorizonRgb: { value: new Float32Array([0.4, 0.8, 0.95]), type: 'vec3<f32>' },
    uWaterTint: { value: new Float32Array([0.05, 0.36, 0.58]), type: 'vec3<f32>' },
    uSunRgb: { value: new Float32Array([1.0, 0.96, 0.82]), type: 'vec3<f32>' },
  });

  const glProgram = GlProgram.from({
    name: 'flappy-orbs-water',
    vertex: WATER_VERTEX,
    fragment: WATER_FRAGMENT,
  });

  const shader = new Shader({
    glProgram,
    resources: { waterUniforms },
  });

  const mesh = new Mesh({ geometry, shader });
  mesh.visible = false;

  return {
    mesh,
    setVisible(visible: boolean) {
      mesh.visible = visible;
    },
    resize(nextW: number, nextWaterH: number, nextFullH: number) {
      const nextTop = nextFullH - nextWaterH;
      const pos = geometry.positions;
      pos[0] = 0;
      pos[1] = nextTop;
      pos[2] = nextW;
      pos[3] = nextTop;
      pos[4] = nextW;
      pos[5] = nextFullH;
      pos[6] = 0;
      pos[7] = nextFullH;
      geometry.getBuffer('aPosition').update();
    },
    update(timeSec, scrollDistance, horizonRgb, waterTint, sunRgb) {
      const u = waterUniforms.uniforms;
      u.uTime = timeSec;
      u.uScroll = scrollDistance;
      const h = u.uHorizonRgb as Float32Array;
      const w = u.uWaterTint as Float32Array;
      const s = u.uSunRgb as Float32Array;
      h[0] = horizonRgb[0];
      h[1] = horizonRgb[1];
      h[2] = horizonRgb[2];
      w[0] = waterTint[0];
      w[1] = waterTint[1];
      w[2] = waterTint[2];
      s[0] = sunRgb[0];
      s[1] = sunRgb[1];
      s[2] = sunRgb[2];
    },
    destroy() {
      mesh.destroy();
      geometry.destroy(true);
      shader.destroy();
    },
  };
}
