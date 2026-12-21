import * as THREE from 'three';

import type { StageCinematicTheme } from '@/lib/science-museum/types';

export const SKY_DOME_RADIUS = 85;
export const SKY_DOME_WIDTH_SEGMENTS = 32;
export const SKY_DOME_HEIGHT_SEGMENTS = 24;

export interface SkyDomeUniforms {
  readonly [uniform: string]: THREE.IUniform<THREE.Color>;
  readonly uZenithColor: { value: THREE.Color };
  readonly uHorizonColor: { value: THREE.Color };
  readonly uNadirColor: { value: THREE.Color };
  readonly uHorizonGlow: { value: THREE.Color };
}

export const SKY_DOME_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldDir;

void main() {
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const SKY_DOME_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uNadirColor;
uniform vec3 uHorizonGlow;

varying vec3 vWorldDir;

// Interleaved gradient noise dither to eliminate 8-bit sky gradient banding.
float skyDitherNoise(vec2 fragCoord) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(fragCoord, magic.xy))) - 0.5;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float elevation = clamp(dir.y, -1.0, 1.0);

  // Smooth 3-tier vertical atmospheric gradient: nadir -> horizon -> zenith
  float upperBlend = pow(smoothstep(0.0, 0.85, max(elevation, 0.0)), 0.78);
  float lowerBlend = pow(smoothstep(0.0, 0.65, max(-elevation, 0.0)), 0.88);

  vec3 baseSky = mix(uHorizonColor, uZenithColor, upperBlend);
  baseSky = mix(baseSky, uNadirColor, lowerBlend);

  // Subtle atmospheric scattering halo hugging the horizon band (kept < 1.0 HDR so Selective Bloom stays clean)
  float horizonBand = pow(1.0 - min(abs(elevation + 0.02), 1.0), 4.6);
  vec3 color = baseSky + uHorizonGlow * (horizonBand * 0.24);

  // Micro-dither (~0.75 / 255) to prevent visible banding on dark gradients
  color += vec3(skyDitherNoise(gl_FragCoord.xy) / 340.0);
  color = max(color, vec3(0.0));

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export type SkyDomeColorTheme = Pick<
  StageCinematicTheme,
  'skyZenith' | 'skyHorizon' | 'skyNadir' | 'horizonGlow'
>;

/**
 * Creates a self-contained inverted-sphere `ShaderMaterial` rendering a 3-tier cinematic
 * era sky dome with subtle horizon scattering glow and anti-banding dither.
 */
export function createSkyDomeMaterial(theme: SkyDomeColorTheme): THREE.ShaderMaterial {
  const uniforms: SkyDomeUniforms = {
    uZenithColor: { value: new THREE.Color(theme.skyZenith) },
    uHorizonColor: { value: new THREE.Color(theme.skyHorizon) },
    uNadirColor: { value: new THREE.Color(theme.skyNadir) },
    uHorizonGlow: { value: new THREE.Color(theme.horizonGlow) },
  };

  return new THREE.ShaderMaterial({
    vertexShader: SKY_DOME_VERTEX_SHADER,
    fragmentShader: SKY_DOME_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: true,
    uniforms,
  });
}
