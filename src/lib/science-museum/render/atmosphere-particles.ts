import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import type { ParticleType } from '@/lib/science-museum/types';

export const MAX_ATMOSPHERE_PARTICLES = 250;
export const DESKTOP_PARTICLE_BUDGET = 240;
export const TABLET_PARTICLE_BUDGET = 160;
export const MOBILE_PARTICLE_BUDGET = 100;
export const REDUCED_MOTION_PARTICLE_CAP = 48;

/**
 * Procedural SDF sprite shape selector passed to `AtmosphereFX` fragment shader:
 * - `0`: soft organic radial bokeh disc (spores, ash with optional Stage 03 smolder sparks, dust)
 * - `1`: soft translucent volumetric underwater bubble with specular glint (bubbles)
 * - `2`: HDR luminous ember core (> 1.35 linear) catching Selective Bloom (embers)
 * - `3`: crisp luminous cyan diamond lattice mote (data)
 * - `4`: depth-softened glacial snowflake with near crystalline core & far bokeh (snow)
 */
export type ParticleShapeMode = 0 | 1 | 2 | 3 | 4;

export interface AtmosphereParticlePreset {
  readonly colorLight: string;
  readonly colorDark: string;
  readonly opacityLight: number;
  readonly opacityDark: number;
  readonly size: number;
  readonly shapeMode: ParticleShapeMode;
}

export const ATMOSPHERE_BOUNDS = {
  minX: -4.2,
  maxX: 4.2,
  minY: -0.25,
  maxY: 3.65,
  minZ: -3.6,
  maxZ: 3.0,
} as const;

export const ATMOSPHERE_PARTICLE_PRESETS: Readonly<Record<ParticleType, AtmosphereParticlePreset>> =
  {
    bubbles: {
      colorLight: '#4B7C82',
      colorDark: '#92ECF2',
      opacityLight: 0.46,
      opacityDark: 0.62,
      size: 18,
      shapeMode: 1,
    },
    spores: {
      colorLight: '#6A8354',
      colorDark: '#B4DF8E',
      opacityLight: 0.42,
      opacityDark: 0.46,
      size: 13,
      shapeMode: 0,
    },
    ash: {
      colorLight: '#635B52',
      colorDark: '#A8A096',
      opacityLight: 0.4,
      opacityDark: 0.42,
      size: 12,
      shapeMode: 0,
    },
    dust: {
      colorLight: '#9C7E4F',
      colorDark: '#E6C68C',
      opacityLight: 0.34,
      opacityDark: 0.36,
      size: 11,
      shapeMode: 0,
    },
    snow: {
      colorLight: '#768EA1',
      colorDark: '#E6F3FF',
      opacityLight: 0.56,
      opacityDark: 0.68,
      size: 15,
      shapeMode: 4,
    },
    embers: {
      colorLight: '#C4642C',
      colorDark: '#FFA84C',
      opacityLight: 0.66,
      opacityDark: 0.85,
      size: 17,
      shapeMode: 2,
    },
    data: {
      colorLight: '#487699',
      colorDark: '#66E2FF',
      opacityLight: 0.48,
      opacityDark: 0.58,
      size: 13,
      shapeMode: 3,
    },
  };

/**
 * Resolves the active particle draw count strictly within MS-06 budgets:
 * - Desktop (`high`): `<= 250`
 * - Tablet / `medium`: `<= 160`
 * - Mobile / `low`: `<= 100` (enforced via `kind === 'mobile'` even when initial tier is `'medium'`)
 * - Automatically halved when `PerformanceMonitor` degrades
 * - Capped to a calm static low-density veil under `prefers-reduced-motion`
 */
export function resolveAtmosphereParticleCount(
  profile: Pick<DeviceProfile, 'kind' | 'tier' | 'reducedMotion'>,
  degraded: boolean,
): number {
  let count = DESKTOP_PARTICLE_BUDGET;

  if (profile.kind === 'mobile' || profile.tier === 'low') {
    count = MOBILE_PARTICLE_BUDGET;
  } else if (profile.kind === 'tablet' || profile.tier === 'medium') {
    count = TABLET_PARTICLE_BUDGET;
  }

  if (degraded) {
    count = Math.max(16, Math.floor(count / 2));
  }

  if (profile.reducedMotion) {
    count = Math.min(count, REDUCED_MOTION_PARTICLE_CAP);
  }

  return Math.min(MAX_ATMOSPHERE_PARTICLES, count);
}

/**
 * Deterministic Mulberry32 PRNG for reproducible initial diorama particle distribution.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SeededAtmosphereBuffers {
  readonly positions: Float32Array;
  readonly seeds: Float32Array;
  readonly scales: Float32Array;
}

/**
 * Pre-allocates deterministic particle attributes up to `count` (defaults to `MAX_ATMOSPHERE_PARTICLES`)
 * so runtime tier/degradation changes adjust `geometry.setDrawRange(...)` with zero reallocations.
 */
export function seedAtmosphereBuffers(count = MAX_ATMOSPHERE_PARTICLES): SeededAtmosphereBuffers {
  const safeCount = Math.max(1, Math.min(MAX_ATMOSPHERE_PARTICLES, Math.floor(count)));
  const positions = new Float32Array(safeCount * 3);
  const seeds = new Float32Array(safeCount);
  const scales = new Float32Array(safeCount);

  const rand = createSeededRandom(20260506);
  const spanX = ATMOSPHERE_BOUNDS.maxX - ATMOSPHERE_BOUNDS.minX;
  const spanY = ATMOSPHERE_BOUNDS.maxY - ATMOSPHERE_BOUNDS.minY;
  const spanZ = ATMOSPHERE_BOUNDS.maxZ - ATMOSPHERE_BOUNDS.minZ;

  for (let i = 0; i < safeCount; i++) {
    const idx = i * 3;
    positions[idx] = ATMOSPHERE_BOUNDS.minX + rand() * spanX;
    positions[idx + 1] = ATMOSPHERE_BOUNDS.minY + rand() * spanY;
    positions[idx + 2] = ATMOSPHERE_BOUNDS.minZ + rand() * spanZ;
    seeds[i] = rand();
    scales[i] = 0.65 + rand() * 0.7;
  }

  return { positions, seeds, scales };
}

function wrapRange(value: number, min: number, max: number): number {
  const span = max - min;
  if (value < min) {
    return max - ((min - value) % span);
  }
  if (value > max) {
    return min + ((value - max) % span);
  }
  return value;
}

/**
 * Updates particle positions in-place with calm, distinct motion curves per `ParticleType`
 * and zero object allocations per frame.
 */
export function stepAtmosphereParticles(
  positions: Float32Array,
  seeds: Float32Array,
  activeCount: number,
  particleType: ParticleType,
  dt: number,
  elapsedTime: number,
): void {
  const safeDt = Math.max(0, Math.min(dt, 0.1));
  if (safeDt === 0) {
    return;
  }

  const maxIndex = Math.min(activeCount, Math.floor(positions.length / 3), seeds.length);

  for (let i = 0; i < maxIndex; i++) {
    const idx = i * 3;
    let x = positions[idx] ?? 0;
    let y = positions[idx + 1] ?? 0;
    let z = positions[idx + 2] ?? 0;
    const seed = seeds[i] ?? 0.5;
    const phase = seed * Math.PI * 2;
    const speedFactor = 0.75 + seed * 0.55;

    switch (particleType) {
      case 'bubbles': {
        // Buoyant upward rise with gentle water-current sway
        x += Math.sin(elapsedTime * 0.65 + phase) * 0.085 * safeDt;
        y += 0.24 * speedFactor * safeDt;
        z += Math.cos(elapsedTime * 0.5 + phase * 1.3) * 0.065 * safeDt;
        break;
      }
      case 'spores': {
        // Lazy wandering harmonic drift
        x += Math.sin(elapsedTime * 0.42 + phase) * 0.13 * safeDt;
        y += Math.cos(elapsedTime * 0.36 + phase * 1.7) * 0.075 * safeDt;
        z += Math.sin(elapsedTime * 0.31 + phase * 2.1) * 0.11 * safeDt;
        break;
      }
      case 'ash': {
        // Slow downward settling with light thermal flutter
        x += Math.sin(elapsedTime * 0.7 + phase) * 0.11 * safeDt;
        y -= 0.17 * speedFactor * safeDt;
        z += Math.cos(elapsedTime * 0.55 + phase) * 0.08 * safeDt;
        break;
      }
      case 'dust': {
        // Calm warm savanna cross-breeze
        x += 0.22 * speedFactor * safeDt;
        y += Math.sin(elapsedTime * 0.48 + phase) * 0.055 * safeDt;
        z += Math.cos(elapsedTime * 0.35 + phase) * 0.045 * safeDt;
        break;
      }
      case 'snow': {
        // Diagonal glacial wind-gust flutter
        const gust = 0.24 + 0.1 * Math.sin(elapsedTime * 0.55 + phase * 0.5);
        x -= (gust + Math.sin(elapsedTime * 0.9 + phase) * 0.08) * safeDt;
        y -= 0.28 * speedFactor * safeDt;
        z += Math.cos(elapsedTime * 0.65 + phase) * 0.075 * safeDt;
        break;
      }
      case 'embers': {
        // Buoyant helical hearth swirl rising gently upward
        const swirlAngle = elapsedTime * (1.35 + seed * 0.45) + phase * 2.0;
        const swirlRadius = 0.16 + 0.06 * Math.sin(elapsedTime * 0.8 + phase);
        x += Math.sin(swirlAngle) * swirlRadius * safeDt;
        y += 0.34 * speedFactor * safeDt;
        z += Math.cos(swirlAngle * 0.92 + 0.6) * swirlRadius * 0.85 * safeDt;
        break;
      }
      case 'data': {
        // Crisp structured vertical/horizontal lattice drift
        const laneDir = seed > 0.5 ? 1 : -1;
        const horizontalPulse =
          Math.sin(elapsedTime * 0.6 + Math.floor(seed * 6) * 1.2) > 0.55 ? 0.14 : 0.0;
        x += laneDir * horizontalPulse * safeDt;
        y += 0.14 * laneDir * speedFactor * safeDt;
        break;
      }
    }

    positions[idx] = wrapRange(x, ATMOSPHERE_BOUNDS.minX, ATMOSPHERE_BOUNDS.maxX);
    positions[idx + 1] = wrapRange(y, ATMOSPHERE_BOUNDS.minY, ATMOSPHERE_BOUNDS.maxY);
    positions[idx + 2] = wrapRange(z, ATMOSPHERE_BOUNDS.minZ, ATMOSPHERE_BOUNDS.maxZ);
  }
}

export const ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
attribute float aSeed;
attribute float aScale;

uniform float uSize;
uniform float uPixelRatio;
uniform float uTime;
uniform float uShapeMode;

varying float vSeed;
varying float vFogDepth;

void main() {
  vSeed = aSeed;
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  vFogDepth = -mvPosition.z;

  float emberPulse = uShapeMode > 1.5 && uShapeMode < 2.5
    ? ( 0.82 + 0.18 * sin( uTime * 3.6 + aSeed * 18.84 ) )
    : 1.0;

  float perspectiveScale = 3.2 / max( -mvPosition.z, 0.65 );
  gl_PointSize = clamp( uSize * aScale * emberPulse * uPixelRatio * perspectiveScale, 2.0, 48.0 );
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uShapeMode;
uniform float uTime;
uniform float uSmolderRatio;
uniform vec3 uFogColor;
uniform float uFogDensity;

varying float vSeed;
varying float vFogDepth;

void main() {
  vec2 uv = gl_PointCoord - vec2( 0.5 );
  float r = length( uv );
  float alpha = 0.0;
  vec3 tint = uColor;

  if ( uShapeMode < 0.5 ) {
    // 0: Soft organic bokeh disc (spores, ash, dust) + optional Stage 03 HDR smoldering sparks
    float softDisc = smoothstep( 0.5, 0.08, r );
    float isSmolderSpark = step( 1.0 - clamp( uSmolderRatio, 0.0, 0.8 ), vSeed ) * step( 0.01, uSmolderRatio );
    if ( isSmolderSpark > 0.5 ) {
      float sparkCore = smoothstep( 0.28, 0.0, r );
      float sparkPulse = 0.78 + 0.22 * sin( uTime * 4.6 + vSeed * 31.4 );
      tint = mix( vec3( 1.15, 0.44, 0.16 ), vec3( 1.85, 1.12, 0.45 ), sparkCore ) * sparkPulse;
      alpha = clamp( ( sparkCore * 0.88 + softDisc * 0.45 ) * sparkPulse, 0.0, 1.0 );
    } else {
      alpha = softDisc * 0.92;
    }
  } else if ( uShapeMode < 1.5 ) {
    // 1: Translucent volumetric Abzu-style underwater bubble with soft Fresnel shell & specular glint
    float outerMask = smoothstep( 0.5, 0.34, r );
    float fresnelRim = pow( clamp( r * 2.05, 0.0, 1.0 ), 2.2 ) * outerMask;
    float innerFill = smoothstep( 0.46, 0.0, r ) * 0.24;
    float mainGlint = smoothstep( 0.15, 0.015, length( uv - vec2( -0.15, -0.16 ) ) );
    float causticBounce = smoothstep( 0.16, 0.02, length( uv - vec2( 0.16, 0.18 ) ) ) * 0.36;
    float depthSoft = smoothstep( 8.5, 2.0, vFogDepth );
    tint = mix( uColor * 0.88, vec3( 0.92, 1.15, 1.22 ), clamp( mainGlint * 0.85 + fresnelRim * 0.35, 0.0, 1.0 ) );
    alpha = clamp( fresnelRim * 0.58 + innerFill + mainGlint * ( 0.65 + 0.25 * depthSoft ) + causticBounce, 0.0, 0.95 );
  } else if ( uShapeMode < 2.5 ) {
    // 2: Luminous HDR hearth ember core (> 1.35 linear -> catches Selective HDR Bloom!)
    float core = smoothstep( 0.26, 0.0, r );
    float halo = smoothstep( 0.5, 0.06, r ) * 0.56;
    float shimmer = 0.78 + 0.22 * sin( uTime * 4.8 + vSeed * 25.13 );
    vec3 hdrCore = vec3( 2.05, 1.48, 0.62 );
    tint = mix( uColor * 1.18, hdrCore, core * 0.82 ) * shimmer;
    alpha = clamp( ( core * 0.95 + halo ) * shimmer, 0.0, 1.0 );
  } else if ( uShapeMode < 3.5 ) {
    // 3: Crisp luminous cyan-emerald micro-diamond mote (data)
    float diamond = abs( uv.x ) + abs( uv.y );
    float outerDiamond = smoothstep( 0.48, 0.3, diamond );
    float coreDot = smoothstep( 0.17, 0.03, diamond );
    tint = mix( uColor, uColor * 1.35 + vec3( 0.15, 0.35, 0.3 ), coreDot );
    alpha = clamp( outerDiamond * 0.46 + coreDot * 0.62, 0.0, 1.0 );
  } else {
    // 4: Depth-softened glacial snowflake (subtle star crystal near camera, soft bokeh in distance)
    float nearFactor = smoothstep( 7.2, 2.2, vFogDepth );
    float softFlake = smoothstep( 0.5, mix( 0.06, 0.18, nearFactor ), r );
    float crossArms = max(
      smoothstep( 0.09, 0.015, abs( uv.x ) ) * smoothstep( 0.36, 0.06, abs( uv.y ) ),
      smoothstep( 0.09, 0.015, abs( uv.y ) ) * smoothstep( 0.36, 0.06, abs( uv.x ) )
    );
    float crystal = crossArms * 0.38 * nearFactor;
    tint = mix( uColor * 0.9, vec3( 1.05, 1.12, 1.18 ), crystal + ( 1.0 - r * 2.0 ) * 0.25 );
    alpha = clamp( softFlake * ( 0.68 + 0.22 * nearFactor ) + crystal, 0.0, 0.95 );
  }

  if ( alpha < 0.015 ) {
    discard;
  }

  float fogFactor = 1.0 - exp( -uFogDensity * uFogDensity * vFogDepth * vFogDepth );
  vec3 finalColor = mix( tint, uFogColor, clamp( fogFactor * 0.82, 0.0, 1.0 ) );
  float finalAlpha = alpha * uOpacity * ( 1.0 - fogFactor * 0.52 );

  gl_FragColor = vec4( finalColor, finalAlpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
