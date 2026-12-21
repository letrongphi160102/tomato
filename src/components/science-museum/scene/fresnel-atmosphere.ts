import * as THREE from 'three';

export const DEFAULT_FRESNEL_GLOW_COLOR = '#5FA8FF';
export const DEFAULT_FRESNEL_POWER = 3.2;
export const DEFAULT_FRESNEL_INTENSITY = 1.15;
export const DEFAULT_FRESNEL_NIGHT_FLOOR = 0.24;

export interface FresnelAtmosphereOptions {
  readonly glowColor?: string;
  readonly power?: number;
  readonly intensity?: number;
  readonly opacity?: number;
  readonly sunDirection?: readonly [number, number, number];
  readonly nightFloor?: number;
}

export const FRESNEL_ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
varying vec3 vViewNormal;
varying vec3 vViewDirection;
varying vec3 vWorldNormal;

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDirection = normalize(-mvPosition.xyz);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const FRESNEL_ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uGlowColor;
uniform float uPower;
uniform float uIntensity;
uniform float uOpacity;
uniform vec3 uSunDirection;
uniform float uNightFloor;

varying vec3 vViewNormal;
varying vec3 vViewDirection;
varying vec3 vWorldNormal;

void main() {
  vec3 viewNormal = normalize(vViewNormal);
  vec3 viewDir = normalize(vViewDirection);
  vec3 worldNormal = normalize(vWorldNormal);
  vec3 sunDir = normalize(uSunDirection);

  float ndotv = clamp(dot(viewNormal, viewDir), 0.0, 1.0);
  float rim = pow(1.0 - ndotv, uPower);
  // Soft inner feather prevents any hard blue ring band near the outer silhouette.
  float edgeSoft = smoothstep(0.0, 0.28, ndotv) * 0.32 + 0.68;

  // Rayleigh daylight scattering stronger on sunlit limb, twilight cobalt on night limb.
  float sunFactor = smoothstep(-0.28, 0.62, dot(worldNormal, sunDir));
  float lightingWeight = mix(uNightFloor, 1.08, sunFactor);
  vec3 scatterTint = mix(uGlowColor * vec3(0.58, 0.72, 1.05), uGlowColor * vec3(0.95, 1.06, 1.14), sunFactor);

  float energy = rim * edgeSoft * uIntensity * lightingWeight;
  float alpha = clamp(energy * uOpacity, 0.0, 1.0);
  vec3 color = scatterTint * energy * uOpacity;
  gl_FragColor = vec4(color, alpha);
}
`;

function clampPositive(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * Creates a lightweight additive Rayleigh-inspired Fresnel rim-glow `THREE.ShaderMaterial`
 * for the planetary atmosphere shell around Earth in the Cosmic Intro and Orbital Outro.
 * Pure TypeScript helper (no `'use client'`) complying with the React #441 boundary guard.
 */
export function createFresnelAtmosphereMaterial(
  options: FresnelAtmosphereOptions = {},
): THREE.ShaderMaterial {
  const glowColor = new THREE.Color(options.glowColor ?? DEFAULT_FRESNEL_GLOW_COLOR);
  const power = clampPositive(options.power, DEFAULT_FRESNEL_POWER, 0.5, 10);
  const intensity = clampPositive(options.intensity, DEFAULT_FRESNEL_INTENSITY, 0, 4);
  const opacity = clampPositive(options.opacity, 1, 0, 1);
  const nightFloor = clampPositive(options.nightFloor, DEFAULT_FRESNEL_NIGHT_FLOOR, 0.05, 1);
  const sunDir = options.sunDirection ?? [-0.42, 0.16, 0.89];
  const sunVec = new THREE.Vector3(sunDir[0], sunDir[1], sunDir[2]).normalize();

  return new THREE.ShaderMaterial({
    vertexShader: FRESNEL_ATMOSPHERE_VERTEX_SHADER,
    fragmentShader: FRESNEL_ATMOSPHERE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uGlowColor: { value: glowColor },
      uPower: { value: power },
      uIntensity: { value: intensity },
      uOpacity: { value: opacity },
      uSunDirection: { value: sunVec },
      uNightFloor: { value: nightFloor },
    },
  });
}

/**
 * Imperatively updates Fresnel atmosphere uniforms on a `ShaderMaterial` inside R3F's frame loop
 * without reallocating shader programs or triggering React re-renders.
 */
export function syncFresnelAtmosphereUniforms(
  material: THREE.Material | THREE.Material[] | null | undefined,
  params: {
    readonly glowColorHex: string;
    readonly intensity: number;
    readonly opacity: number;
    readonly sunDirection?: readonly [number, number, number];
    readonly nightFloor?: number;
  },
): void {
  if (!(material instanceof THREE.ShaderMaterial)) {
    return;
  }
  const colorUniform = material.uniforms.uGlowColor?.value as THREE.Color | undefined;
  const intensityUniform = material.uniforms.uIntensity as { value: number } | undefined;
  const opacityUniform = material.uniforms.uOpacity as { value: number } | undefined;
  const sunDirUniform = material.uniforms.uSunDirection?.value as THREE.Vector3 | undefined;
  const nightFloorUniform = material.uniforms.uNightFloor as { value: number } | undefined;

  if (colorUniform) {
    colorUniform.set(params.glowColorHex);
  }
  if (intensityUniform) {
    intensityUniform.value = params.intensity;
  }
  if (opacityUniform) {
    opacityUniform.value = params.opacity;
  }
  if (sunDirUniform && params.sunDirection) {
    sunDirUniform.set(params.sunDirection[0], params.sunDirection[1], params.sunDirection[2]);
    if (sunDirUniform.lengthSq() > 1e-6) {
      sunDirUniform.normalize();
    }
  }
  if (nightFloorUniform && params.nightFloor !== undefined) {
    nightFloorUniform.value = params.nightFloor;
  }
}
