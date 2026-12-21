import * as THREE from 'three';

/**
 * Exact Three.js `ShaderLib.standard` / `ShaderLib.physical` `#include` anchors patched
 * by `onBeforeCompile`. Exported so unit tests verify compatibility directly against the
 * installed version of `three`.
 */
export const STRATA_WEAVE_SHADER_ANCHORS = {
  vertexPars: '#include <common>',
  vertexWorldPos: '#include <worldpos_vertex>',
  fragmentPars: '#include <common>',
  fragmentOutput: '#include <opaque_fragment>',
} as const;

export const MATERIALIZE_DURATION_SECONDS = 3.2;
export const OUTGOING_DISSOLVE_SECONDS = 0.45;
export const REDUCED_MOTION_FADE_SECONDS = 0.35;
export const HANDOFF_OVERLAP_DELAY_SECONDS = 0.2;
export const STRATA_ACT3_WAKE_THRESHOLD = 0.39;
export const STRATA_EDGE_THRESHOLD_ANGLE = 26;
export const DEFAULT_STRATA_SECONDARY_COLOR = '#F2E5C9';

export const STRATA_EDGE_NODE_NAME = '__strata_weave_edges';
export const STRATA_CONTOUR_NODE_NAME = '__strata_weave_contours';

const HABITAT_GROUND_NODE_NAME = 'habitat_ground';
const SPECIMEN_MAIN_NODE_NAME = 'specimen_main';
const HOTSPOT_NODE_PREFIX = 'hotspot_';

const MIN_REVEAL_RADIUS = 1.45;
const REVEAL_RADIUS_PADDING = 0.1;
const MIN_SPAN_EPSILON = 0.25;
const CONTOUR_RING_COUNT = 4;
const CONTOUR_RING_SEGMENTS = 64;

const DEFAULT_SWEEP_AXIS_RAW = new THREE.Vector3(0.35, 0.85, 0.25).normalize();

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

export type StrataShaderMode = 'specimen' | 'ground' | 'dissolve';

export interface DioramaRevealBounds {
  readonly minY: number;
  readonly maxY: number;
  readonly maxRadius: number;
  readonly minDiag: number;
  readonly maxDiag: number;
}

export interface StrataWeaveOptions {
  readonly accentColor: string;
  readonly secondaryColor?: string;
  readonly initialReveal?: number;
}

export interface StrataWeaveHandle {
  readonly setReveal: (progress01: number) => void;
  readonly getBiomeWakeWeight: (progress01: number) => number;
  readonly setAccentColor: (hex: string) => void;
  readonly materialCount: number;
  readonly edgeLineCount: number;
  readonly contourLineCount: number;
  readonly dispose: () => void;
}

export interface OutgoingDissolveOptions {
  readonly accentColor: string;
  readonly secondaryColor?: string;
  readonly initialDissolve?: number;
}

export interface OutgoingDissolveHandle {
  readonly setDissolve: (progress01: number) => void;
  readonly setAccentColor: (hex: string) => void;
  readonly materialCount: number;
  readonly dispose: () => void;
}

export interface StrataRevealPlan {
  readonly mode: 'shader' | 'reduced-fade';
  readonly durationSeconds: number;
  readonly usesShaderClones: boolean;
  readonly usesOutgoingDissolve: boolean;
}

/**
 * Pure transition planner selecting between full 3-act Strata-Weave (`3.2s` + `0.45s` dissolve)
 * and the zero-shader `prefers-reduced-motion` calm fade (`0.35s`, zero material clones or edges).
 */
export function resolveStrataRevealPlan(reducedMotion: boolean): StrataRevealPlan {
  if (reducedMotion) {
    return {
      mode: 'reduced-fade',
      durationSeconds: REDUCED_MOTION_FADE_SECONDS,
      usesShaderClones: false,
      usesOutgoingDissolve: false,
    };
  }
  return {
    mode: 'shader',
    durationSeconds: MATERIALIZE_DURATION_SECONDS,
    usesShaderClones: true,
    usesOutgoingDissolve: true,
  };
}

interface SpecimenStrataUniforms {
  readonly uReveal: { value: number };
  readonly uAccentColor: { value: THREE.Color };
  readonly uSecondaryColor: { value: THREE.Color };
  readonly uSweepAxis: { value: THREE.Vector3 };
  readonly uMinDiag: { value: number };
  readonly uMaxDiag: { value: number };
}

interface GroundStrataUniforms {
  readonly uReveal: { value: number };
  readonly uAccentColor: { value: THREE.Color };
  readonly uSecondaryColor: { value: THREE.Color };
  readonly uMaxRadius: { value: number };
}

interface OutgoingDissolveUniforms {
  readonly uDissolve: { value: number };
  readonly uAccentColor: { value: THREE.Color };
  readonly uSecondaryColor: { value: THREE.Color };
  readonly uMinY: { value: number };
  readonly uMaxY: { value: number };
}

interface WrappedStandardMaterialEntry {
  readonly material: THREE.MeshStandardMaterial;
  readonly setProgress: (value: number) => void;
  readonly setAccent: (hex: string) => void;
  readonly dispose: () => void;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) {
    return x >= edge1 ? 1 : 0;
  }
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Monotonic Act 3 awakening curve (`0 -> 1`) driving live biome environments,
 * accent lighting, particles, contact shadows, and future `DioramaAnimator` idle motion.
 * Remains strictly `0` through Act 1 (`p <= 0.35`), rises smoothly over `[0.42, 0.96]`,
 * and reaches `1.0` cleanly at `p = 1.0`.
 */
export function getBiomeWakeWeight(progress01: number): number {
  return smoothstep(0.42, 0.96, clamp01(progress01));
}

/**
 * Act 1 true-edge wireframe opacity curve: rises cleanly `0 -> 0.65` during the opening
 * archaeological sketch (`0.00 -> 0.16`), glides across Act 1, then dissolves gently `0.65 -> 0`
 * as Act 2 PBR crystallization sweeps past (`0.30 -> 0.68`).
 */
export function getAct1EdgeOpacity(progress01: number): number {
  const p = clamp01(progress01);
  const fadeIn = smoothstep(0.0, 0.16, p);
  const fadeOut = 1.0 - smoothstep(0.3, 0.68, p);
  return 0.65 * fadeIn * fadeOut;
}

/**
 * Act 1 concentric geological elevation contour opacity curve (`0 -> 0.42 -> 0`).
 */
export function getAct1ContourOpacity(progress01: number): number {
  const p = clamp01(progress01);
  const fadeIn = smoothstep(0.02, 0.14, p);
  const fadeOut = 1.0 - smoothstep(0.28, 0.54, p);
  return 0.42 * fadeIn * fadeOut;
}

const VERTEX_PARS_INJECTION = /* glsl */ `
#include <common>
varying vec3 vMuseumWorldPos;
`;

const VERTEX_WORLD_POS_INJECTION = /* glsl */ `
#include <worldpos_vertex>
vec4 museumWorldPos = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  museumWorldPos = batchingMatrix * museumWorldPos;
#endif
#ifdef USE_INSTANCING
  museumWorldPos = instanceMatrix * museumWorldPos;
#endif
museumWorldPos = modelMatrix * museumWorldPos;
vMuseumWorldPos = museumWorldPos.xyz;
`;

/**
 * Pure WebGL-compatible 3D Simplex Noise (Ashima / Gustavson) prefixed cleanly to avoid
 * symbol collisions with Three.js built-in shader chunks.
 */
const GLSL_SIMPLEX_NOISE_3D = /* glsl */ `
vec3 museumStrataMod289( vec3 x ) {
  return x - floor( x * ( 1.0 / 289.0 ) ) * 289.0;
}

vec4 museumStrataMod289( vec4 x ) {
  return x - floor( x * ( 1.0 / 289.0 ) ) * 289.0;
}

vec4 museumStrataPermute( vec4 x ) {
  return museumStrataMod289( ( ( x * 34.0 ) + 1.0 ) * x );
}

vec4 museumStrataTaylorInvSqrt( vec4 r ) {
  return 1.79284291400159 - 0.85373472095314 * r;
}

float museumStrataSnoise( vec3 v ) {
  const vec2 C = vec2( 1.0 / 6.0, 1.0 / 3.0 );
  const vec4 D = vec4( 0.0, 0.5, 1.0, 2.0 );

  vec3 i = floor( v + dot( v, C.yyy ) );
  vec3 x0 = v - i + dot( i, C.xxx );

  vec3 g = step( x0.yzx, x0.xyz );
  vec3 l = 1.0 - g;
  vec3 i1 = min( g.xyz, l.zxy );
  vec3 i2 = max( g.xyz, l.zxy );

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = museumStrataMod289( i );
  vec4 p = museumStrataPermute(
    museumStrataPermute(
      museumStrataPermute( i.z + vec4( 0.0, i1.z, i2.z, 1.0 ) )
      + i.y + vec4( 0.0, i1.y, i2.y, 1.0 )
    )
    + i.x + vec4( 0.0, i1.x, i2.x, 1.0 )
  );

  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor( p * ns.z * ns.z );
  vec4 x_ = floor( j * ns.z );
  vec4 y_ = floor( j - 7.0 * x_ );

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs( x ) - abs( y );

  vec4 b0 = vec4( x.xy, y.xy );
  vec4 b1 = vec4( x.zw, y.zw );

  vec4 s0 = floor( b0 ) * 2.0 + 1.0;
  vec4 s1 = floor( b1 ) * 2.0 + 1.0;
  vec4 sh = -step( h, vec4( 0.0 ) );

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3( a0.xy, h.x );
  vec3 p1 = vec3( a0.zw, h.y );
  vec3 p2 = vec3( a1.xy, h.z );
  vec3 p3 = vec3( a1.zw, h.w );

  vec4 norm = museumStrataTaylorInvSqrt(
    vec4( dot( p0, p0 ), dot( p1, p1 ), dot( p2, p2 ), dot( p3, p3 ) )
  );
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max( 0.6 - vec4( dot( x0, x0 ), dot( x1, x1 ), dot( x2, x2 ), dot( x3, x3 ) ), 0.0 );
  m = m * m;
  return 42.0 * dot( m * m, vec4( dot( p0, x0 ), dot( p1, x1 ), dot( p2, x2 ), dot( p3, x3 ) ) );
}
`;

const SPECIMEN_FRAGMENT_PARS_INJECTION = /* glsl */ `
#include <common>
varying vec3 vMuseumWorldPos;
uniform float uReveal;
uniform vec3 uAccentColor;
uniform vec3 uSecondaryColor;
uniform vec3 uSweepAxis;
uniform float uMinDiag;
uniform float uMaxDiag;
${GLSL_SIMPLEX_NOISE_3D}
`;

const SPECIMEN_FRAGMENT_OUTPUT_INJECTION = /* glsl */ `
{
  float swReveal = clamp( uReveal, 0.0, 1.0 );
  float swSpecProgress = smoothstep( 0.20, 0.82, swReveal );
  float swSpan = max( uMaxDiag - uMinDiag, 0.001 );
  float swDiagNorm = clamp( ( dot( vMuseumWorldPos, uSweepAxis ) - uMinDiag ) / swSpan, 0.0, 1.0 );

  float swNoisePrimary = museumStrataSnoise( vMuseumWorldPos * 2.35 + vec3( 0.0, -swReveal * 0.35, 0.0 ) );
  float swNoiseFine = museumStrataSnoise( vMuseumWorldPos * 5.40 + vec3( 1.7, 0.8, -1.1 ) );
  float swOrganic = swNoisePrimary * 0.68 + swNoiseFine * 0.32;

  float swField = swDiagNorm + swOrganic * 0.145;
  float swFront = mix( -0.24, 1.26, swSpecProgress );
  float swDelta = swField - swFront;

  if ( swDelta > 0.055 ) {
    discard;
  }

  float swFrontierGate =
    smoothstep( 0.0, 0.06, swSpecProgress ) * ( 1.0 - smoothstep( 0.90, 1.0, swSpecProgress ) );
  float swFrontierBand = ( 1.0 - smoothstep( 0.0, 0.095, abs( swDelta ) ) ) * swFrontierGate;
  float swFrontierCore = ( 1.0 - smoothstep( 0.0, 0.032, abs( swDelta ) ) ) * swFrontierGate;

  vec3 swViewDir = normalize( vViewPosition );
  float swFresnel = pow( 1.0 - clamp( abs( dot( normalize( normal ), swViewDir ) ), 0.0, 1.0 ), 2.2 );
  float swShimmer = 0.5 + 0.5 * swNoiseFine;
  vec3 swSeamTint = mix(
    uAccentColor,
    uSecondaryColor,
    clamp( 0.32 + 0.38 * swFresnel + 0.18 * swShimmer, 0.0, 1.0 )
  );

  // HDR luminous crystallization frontier (> 1.4 intensity) catches Selective HDR Bloom softly
  outgoingLight += swSeamTint * ( swFrontierBand * 1.48 + swFrontierCore * 0.72 );
}
#include <opaque_fragment>
`;

const GROUND_FRAGMENT_PARS_INJECTION = /* glsl */ `
#include <common>
varying vec3 vMuseumWorldPos;
uniform float uReveal;
uniform vec3 uAccentColor;
uniform vec3 uSecondaryColor;
uniform float uMaxRadius;
${GLSL_SIMPLEX_NOISE_3D}
`;

const GROUND_FRAGMENT_OUTPUT_INJECTION = /* glsl */ `
{
  float swReveal = clamp( uReveal, 0.0, 1.0 );
  float swGroundProgress = smoothstep( 0.39, 0.96, swReveal );
  float swRadialDist = length( vMuseumWorldPos.xz );
  float swWarp = museumStrataSnoise( vec3( vMuseumWorldPos.xz * 2.1, swReveal * 0.75 ) ) * 0.11;

  float swRippleRadius = mix( -0.20, max( uMaxRadius, 0.5 ) + 0.24, swGroundProgress );
  float swDelta = ( swRadialDist + swWarp ) - swRippleRadius;

  if ( swDelta > 0.07 ) {
    discard;
  }

  float swWaveFade =
    smoothstep( 0.0, 0.08, swGroundProgress ) * ( 1.0 - smoothstep( 0.84, 1.0, swGroundProgress ) );
  float swPrimaryWave = ( 1.0 - smoothstep( 0.0, 0.135, abs( swDelta ) ) ) * swWaveFade;
  float swEchoWave = ( 1.0 - smoothstep( 0.0, 0.085, abs( swDelta + 0.25 ) ) ) * swWaveFade;

  vec3 swRippleTint = mix( uAccentColor, uSecondaryColor, 0.30 );
  outgoingLight += swRippleTint * ( swPrimaryWave * 1.15 + swEchoWave * 0.38 );
}
#include <opaque_fragment>
`;

const DISSOLVE_FRAGMENT_PARS_INJECTION = /* glsl */ `
#include <common>
varying vec3 vMuseumWorldPos;
uniform float uDissolve;
uniform vec3 uAccentColor;
uniform vec3 uSecondaryColor;
uniform float uMinY;
uniform float uMaxY;
${GLSL_SIMPLEX_NOISE_3D}
`;

const DISSOLVE_FRAGMENT_OUTPUT_INJECTION = /* glsl */ `
{
  float swDissolve = clamp( uDissolve, 0.0, 1.0 );
  float swHeightSpan = max( uMaxY - uMinY, 0.001 );
  float swHeightNorm = clamp( ( vMuseumWorldPos.y - uMinY ) / swHeightSpan, 0.0, 1.0 );

  float swDustNoise =
    museumStrataSnoise( vMuseumWorldPos * 3.8 + vec3( 0.0, -swDissolve * 1.8, 0.0 ) ) * 0.22;
  float swFront = mix( -0.26, 1.28, swDissolve );
  float swDelta = ( swHeightNorm + swDustNoise ) - swFront;

  if ( swDelta < -0.02 ) {
    discard;
  }

  float swEdgeGate =
    smoothstep( 0.0, 0.08, swDissolve ) * ( 1.0 - smoothstep( 0.90, 1.0, swDissolve ) );
  float swDustRim = ( 1.0 - smoothstep( 0.0, 0.12, abs( swDelta ) ) ) * swEdgeGate;
  vec3 swDustColor = mix( uSecondaryColor, uAccentColor, 0.45 );
  outgoingLight += swDustColor * swDustRim * 1.28;
}
#include <opaque_fragment>
`;

const EDGE_LINE_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldPos;

void main() {
  vec4 worldPosition = modelMatrix * vec4( position, 1.0 );
  vWorldPos = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const EDGE_LINE_FRAGMENT_SHADER = /* glsl */ `
uniform float uReveal;
uniform float uEdgeOpacity;
uniform float uMinY;
uniform float uMaxY;
uniform vec3 uSweepAxis;
uniform float uMinDiag;
uniform float uMaxDiag;
uniform vec3 uAccentColor;
uniform vec3 uSecondaryColor;

varying vec3 vWorldPos;

void main() {
  if ( uEdgeOpacity <= 0.002 ) {
    discard;
  }

  float heightSpan = max( uMaxY - uMinY, 0.001 );
  float yNorm = clamp( ( vWorldPos.y - uMinY ) / heightSpan, 0.0, 1.0 );

  // Smooth upward archaeological contour trace over Act 1 (p: 0.0 -> 0.36)
  float sweepFront = smoothstep( 0.0, 0.36, uReveal ) * 1.18;
  float traceMask = 1.0 - smoothstep( sweepFront - 0.16, sweepFront + 0.02, yNorm );
  float sweepPulse = 1.0 - smoothstep( 0.0, 0.14, abs( yNorm - sweepFront * 0.9 ) );

  // Fade anatomical lines gently behind the Act 2 solid PBR crystallization front
  float diagSpan = max( uMaxDiag - uMinDiag, 0.001 );
  float diagNorm = clamp( ( dot( vWorldPos, uSweepAxis ) - uMinDiag ) / diagSpan, 0.0, 1.0 );
  float specProgress = smoothstep( 0.20, 0.82, uReveal );
  float solidFront = mix( -0.24, 1.26, specProgress );
  float unsolidMask = smoothstep( solidFront - 0.06, solidFront + 0.14, diagNorm );

  float alpha = uEdgeOpacity * traceMask * mix( 0.16, 1.0, unsolidMask );
  if ( alpha <= 0.004 ) {
    discard;
  }

  vec3 lineColor = mix( uSecondaryColor, uAccentColor, 0.28 + 0.42 * sweepPulse );
  gl_FragColor = vec4( lineColor * ( 1.0 + 0.35 * sweepPulse ), clamp( alpha, 0.0, 0.72 ) );
}
`;

const CONTOUR_RING_VERTEX_SHADER = /* glsl */ `
attribute float aRingIndex;

uniform float uReveal;
uniform float uMinY;
uniform float uMaxY;

varying float vRingAlpha;
varying float vRingIndex;

void main() {
  float act1T = smoothstep( 0.0, 0.48, uReveal );
  float spanY = max( uMaxY - uMinY, 0.4 );
  float staggered = clamp( act1T * 1.28 - aRingIndex * 0.14, 0.0, 1.0 );

  // Gently lift and subtly expand each archaeological contour ring across the specimen height
  float liftY = uMinY + spanY * ( 0.08 + 0.88 * staggered );
  float radialBreath = 0.94 + 0.08 * sin( staggered * 3.14159265 );

  vec3 displaced = vec3( position.x * radialBreath, liftY, position.z * radialBreath );
  vRingAlpha = smoothstep( 0.0, 0.14, staggered ) * ( 1.0 - smoothstep( 0.78, 1.0, staggered ) );
  vRingIndex = aRingIndex;

  gl_Position = projectionMatrix * modelViewMatrix * vec4( displaced, 1.0 );
}
`;

const CONTOUR_RING_FRAGMENT_SHADER = /* glsl */ `
uniform float uContourOpacity;
uniform vec3 uAccentColor;
uniform vec3 uSecondaryColor;

varying float vRingAlpha;
varying float vRingIndex;

void main() {
  float alpha = uContourOpacity * vRingAlpha;
  if ( alpha <= 0.004 ) {
    discard;
  }
  vec3 tint = mix( uSecondaryColor, uAccentColor, 0.32 + 0.12 * vRingIndex );
  gl_FragColor = vec4( tint, clamp( alpha, 0.0, 0.5 ) );
}
`;

/**
 * Pure, testable GLSL source patcher for `MeshStandardMaterial` / `MeshPhysicalMaterial`
 * `onBeforeCompile`. Throws explicitly if any required Three.js `#include` anchor is missing
 * so Three.js upgrades never silently break shader compilation.
 */
export function patchStrataWeaveShaderSource(
  vertexShader: string,
  fragmentShader: string,
  mode: StrataShaderMode,
): { readonly vertexShader: string; readonly fragmentShader: string } {
  if (!vertexShader.includes(STRATA_WEAVE_SHADER_ANCHORS.vertexPars)) {
    throw new Error(
      `Strata-Weave vertex shader missing anchor: ${STRATA_WEAVE_SHADER_ANCHORS.vertexPars}`,
    );
  }
  if (!vertexShader.includes(STRATA_WEAVE_SHADER_ANCHORS.vertexWorldPos)) {
    throw new Error(
      `Strata-Weave vertex shader missing anchor: ${STRATA_WEAVE_SHADER_ANCHORS.vertexWorldPos}`,
    );
  }
  if (!fragmentShader.includes(STRATA_WEAVE_SHADER_ANCHORS.fragmentPars)) {
    throw new Error(
      `Strata-Weave fragment shader missing anchor: ${STRATA_WEAVE_SHADER_ANCHORS.fragmentPars}`,
    );
  }
  if (!fragmentShader.includes(STRATA_WEAVE_SHADER_ANCHORS.fragmentOutput)) {
    throw new Error(
      `Strata-Weave fragment shader missing anchor: ${STRATA_WEAVE_SHADER_ANCHORS.fragmentOutput}`,
    );
  }

  const patchedVertex = vertexShader
    .replace(STRATA_WEAVE_SHADER_ANCHORS.vertexPars, VERTEX_PARS_INJECTION)
    .replace(STRATA_WEAVE_SHADER_ANCHORS.vertexWorldPos, VERTEX_WORLD_POS_INJECTION);

  let fragmentParsInjection = SPECIMEN_FRAGMENT_PARS_INJECTION;
  let fragmentOutputInjection = SPECIMEN_FRAGMENT_OUTPUT_INJECTION;

  if (mode === 'ground') {
    fragmentParsInjection = GROUND_FRAGMENT_PARS_INJECTION;
    fragmentOutputInjection = GROUND_FRAGMENT_OUTPUT_INJECTION;
  } else if (mode === 'dissolve') {
    fragmentParsInjection = DISSOLVE_FRAGMENT_PARS_INJECTION;
    fragmentOutputInjection = DISSOLVE_FRAGMENT_OUTPUT_INJECTION;
  }

  const patchedFragment = fragmentShader
    .replace(STRATA_WEAVE_SHADER_ANCHORS.fragmentPars, fragmentParsInjection)
    .replace(STRATA_WEAVE_SHADER_ANCHORS.fragmentOutput, fragmentOutputInjection);

  return {
    vertexShader: patchedVertex,
    fragmentShader: patchedFragment,
  };
}

function isUnderNamedNode(
  node: THREE.Object3D,
  stopAt: THREE.Object3D,
  predicate: (name: string) => boolean,
): boolean {
  let cursor: THREE.Object3D | null = node;
  while (cursor !== null) {
    if (predicate(cursor.name)) {
      return true;
    }
    if (cursor === stopAt) {
      break;
    }
    cursor = cursor.parent;
  }
  return false;
}

function isHabitatGroundNode(node: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  return isUnderNamedNode(node, stopAt, (name) => name === HABITAT_GROUND_NODE_NAME);
}

function isSpecimenOrHotspotNode(node: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  return isUnderNamedNode(
    node,
    stopAt,
    (name) => name === SPECIMEN_MAIN_NODE_NAME || name.startsWith(HOTSPOT_NODE_PREFIX),
  );
}

/**
 * Computes world-space height (`minY`, `maxY`), XZ ground radius (`maxRadius`),
 * and diagonal crystallization projection bounds (`minDiag`, `maxDiag`) once per diorama
 * so Strata-Weave sweeps tightly across every specimen regardless of scale.
 */
export function computeDioramaRevealBounds(root: THREE.Object3D): DioramaRevealBounds {
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) {
    return {
      minY: 0,
      maxY: 1.75,
      maxRadius: MIN_REVEAL_RADIUS + REVEAL_RADIUS_PADDING,
      minDiag: -0.4,
      maxDiag: 1.85,
    };
  }

  const corner = new THREE.Vector3();
  let maxRadius = 0;
  let minDiag = Number.POSITIVE_INFINITY;
  let maxDiag = Number.NEGATIVE_INFINITY;

  for (const x of [box.min.x, box.max.x] as const) {
    for (const y of [box.min.y, box.max.y] as const) {
      for (const z of [box.min.z, box.max.z] as const) {
        corner.set(x, y, z);
        const radial = Math.hypot(x, z);
        if (radial > maxRadius) {
          maxRadius = radial;
        }
        const diag = corner.dot(DEFAULT_SWEEP_AXIS_RAW);
        if (diag < minDiag) {
          minDiag = diag;
        }
        if (diag > maxDiag) {
          maxDiag = diag;
        }
      }
    }
  }

  const minY = box.min.y;
  const maxY = Math.max(box.max.y, minY + MIN_SPAN_EPSILON);
  const safeMinDiag = Number.isFinite(minDiag) ? minDiag : -0.4;
  const safeMaxDiag =
    Number.isFinite(maxDiag) && maxDiag > safeMinDiag + MIN_SPAN_EPSILON
      ? maxDiag
      : safeMinDiag + MIN_SPAN_EPSILON;

  return {
    minY,
    maxY,
    maxRadius: Math.max(MIN_REVEAL_RADIUS, maxRadius + REVEAL_RADIUS_PADDING),
    minDiag: safeMinDiag,
    maxDiag: safeMaxDiag,
  };
}

function createStrataContourGeometry(bounds: DioramaRevealBounds): THREE.BufferGeometry {
  const baseRadius = Math.max(0.75, Math.min(bounds.maxRadius * 0.88, 1.75));
  const vertexCount = CONTOUR_RING_COUNT * CONTOUR_RING_SEGMENTS * 2;
  const positions = new Float32Array(vertexCount * 3);
  const ringIndices = new Float32Array(vertexCount);

  let posCursor = 0;
  let idxCursor = 0;

  for (let ring = 0; ring < CONTOUR_RING_COUNT; ring += 1) {
    const ringRadius = baseRadius * (0.58 + ring * 0.14);
    const phase = ring * 1.15;

    for (let seg = 0; seg < CONTOUR_RING_SEGMENTS; seg += 1) {
      const a0 = (seg / CONTOUR_RING_SEGMENTS) * Math.PI * 2;
      const a1 = ((seg + 1) / CONTOUR_RING_SEGMENTS) * Math.PI * 2;

      const r0 = ringRadius * (1 + 0.038 * Math.sin(a0 * 3 + phase) + 0.02 * Math.cos(a0 * 5));
      const r1 = ringRadius * (1 + 0.038 * Math.sin(a1 * 3 + phase) + 0.02 * Math.cos(a1 * 5));

      positions[posCursor] = Math.cos(a0) * r0;
      positions[posCursor + 1] = 0;
      positions[posCursor + 2] = Math.sin(a0) * r0;
      posCursor += 3;

      positions[posCursor] = Math.cos(a1) * r1;
      positions[posCursor + 1] = 0;
      positions[posCursor + 2] = Math.sin(a1) * r1;
      posCursor += 3;

      ringIndices[idxCursor] = ring;
      ringIndices[idxCursor + 1] = ring;
      idxCursor += 2;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aRingIndex', new THREE.BufferAttribute(ringIndices, 1));
  return geometry;
}

function createWrappedStrataMaterial(
  baseMaterial: THREE.MeshStandardMaterial,
  mode: 'specimen' | 'ground',
  bounds: DioramaRevealBounds,
  accentColor: string,
  secondaryColor: string,
  initialReveal: number,
): WrappedStandardMaterialEntry {
  const cloned = baseMaterial.clone();
  const cacheKey =
    mode === 'ground' ? 'museum-strata-weave-v2-ground' : 'museum-strata-weave-v2-specimen';

  let uniforms: SpecimenStrataUniforms | GroundStrataUniforms;

  if (mode === 'ground') {
    uniforms = {
      uReveal: { value: initialReveal },
      uAccentColor: { value: new THREE.Color(accentColor) },
      uSecondaryColor: { value: new THREE.Color(secondaryColor) },
      uMaxRadius: { value: bounds.maxRadius },
    };
  } else {
    uniforms = {
      uReveal: { value: initialReveal },
      uAccentColor: { value: new THREE.Color(accentColor) },
      uSecondaryColor: { value: new THREE.Color(secondaryColor) },
      uSweepAxis: { value: DEFAULT_SWEEP_AXIS_RAW.clone() },
      uMinDiag: { value: bounds.minDiag },
      uMaxDiag: { value: bounds.maxDiag },
    };
  }

  cloned.customProgramCacheKey = () => cacheKey;
  cloned.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const patched = patchStrataWeaveShaderSource(shader.vertexShader, shader.fragmentShader, mode);
    shader.vertexShader = patched.vertexShader;
    shader.fragmentShader = patched.fragmentShader;
  };
  cloned.name = baseMaterial.name ? `strata_${mode}_${baseMaterial.name}` : `strata_${mode}_temp`;
  cloned.needsUpdate = true;

  let disposed = false;

  return {
    material: cloned,
    setProgress: (value: number) => {
      uniforms.uReveal.value = value;
    },
    setAccent: (hex: string) => {
      uniforms.uAccentColor.value.set(hex);
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      cloned.dispose();
    },
  };
}

function createWrappedDissolveMaterial(
  baseMaterial: THREE.MeshStandardMaterial,
  bounds: DioramaRevealBounds,
  accentColor: string,
  secondaryColor: string,
  initialDissolve: number,
): WrappedStandardMaterialEntry {
  const cloned = baseMaterial.clone();
  const uniforms: OutgoingDissolveUniforms = {
    uDissolve: { value: initialDissolve },
    uAccentColor: { value: new THREE.Color(accentColor) },
    uSecondaryColor: { value: new THREE.Color(secondaryColor) },
    uMinY: { value: bounds.minY },
    uMaxY: { value: bounds.maxY },
  };

  cloned.customProgramCacheKey = () => 'museum-strata-dissolve-v2';
  cloned.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const patched = patchStrataWeaveShaderSource(
      shader.vertexShader,
      shader.fragmentShader,
      'dissolve',
    );
    shader.vertexShader = patched.vertexShader;
    shader.fragmentShader = patched.fragmentShader;
  };
  cloned.name = baseMaterial.name ? `strata_dissolve_${baseMaterial.name}` : 'strata_dissolve_temp';
  cloned.needsUpdate = true;

  let disposed = false;

  return {
    material: cloned,
    setProgress: (value: number) => {
      uniforms.uDissolve.value = value;
    },
    setAccent: (hex: string) => {
      uniforms.uAccentColor.value.set(hex);
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      cloned.dispose();
    },
  };
}

/**
 * Applies the 3-act **Strata-Weave** (*Dệt Ký Ức Địa Tầng*, ~3.2s) transition onto `root`:
 * - Act 1 (`0.00 -> 0.36`): Anti-aliased true-edge silhouette `LineSegments` (`EdgesGeometry(26°)`)
 *   on `specimen_main` & `hotspot_*` + 1 single-draw-call rising geological contour ring group.
 * - Act 2 (`0.22 -> 0.80`): Organic 3D simplex-noise PBR crystallization preserving 100% of
 *   authentic PBR maps (`map`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`)
 *   with an HDR iridescent frontier seam (`intensity > 1.4`) catching Selective Bloom.
 * - Act 3 (`0.39 -> 1.00`): Translucent radial ground ripple unfurling `habitat_ground` from
 *   `(0, 0, 0)` while `getBiomeWakeWeight(p)` smoothly wakes lighting, particles, and biome life.
 *
 * Calling `dispose()` immediately restores untouched steady-state PBR material references and
 * removes + disposes 100% of temporary geometries, `LineSegments`, and cloned materials
 * (NEVER disposing shared source textures).
 */
export function applyStrataWeaveReveal(
  root: THREE.Object3D,
  options: StrataWeaveOptions,
): StrataWeaveHandle {
  const bounds = computeDioramaRevealBounds(root);
  const initialReveal = clamp01(options.initialReveal ?? 0);
  const accentColor = options.accentColor;
  const secondaryColor = options.secondaryColor ?? DEFAULT_STRATA_SECONDARY_COLOR;

  const originals: Array<{
    readonly mesh: THREE.Mesh;
    readonly material: THREE.Material | THREE.Material[];
  }> = [];
  const wrappedMaterials: WrappedStandardMaterialEntry[] = [];
  const specimenCache = new Map<THREE.MeshStandardMaterial, WrappedStandardMaterialEntry>();
  const groundCache = new Map<THREE.MeshStandardMaterial, WrappedStandardMaterialEntry>();

  // Act 1 shared true-edge material & contour ring material
  const edgeUniforms = {
    uReveal: { value: initialReveal },
    uEdgeOpacity: { value: getAct1EdgeOpacity(initialReveal) },
    uMinY: { value: bounds.minY },
    uMaxY: { value: bounds.maxY },
    uSweepAxis: { value: DEFAULT_SWEEP_AXIS_RAW.clone() },
    uMinDiag: { value: bounds.minDiag },
    uMaxDiag: { value: bounds.maxDiag },
    uAccentColor: { value: new THREE.Color(accentColor) },
    uSecondaryColor: { value: new THREE.Color(secondaryColor) },
  };

  const edgeMaterial = new THREE.ShaderMaterial({
    vertexShader: EDGE_LINE_VERTEX_SHADER,
    fragmentShader: EDGE_LINE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    uniforms: edgeUniforms,
  });

  const contourUniforms = {
    uReveal: { value: initialReveal },
    uContourOpacity: { value: getAct1ContourOpacity(initialReveal) },
    uMinY: { value: bounds.minY },
    uMaxY: { value: bounds.maxY },
    uAccentColor: { value: new THREE.Color(accentColor) },
    uSecondaryColor: { value: new THREE.Color(secondaryColor) },
  };

  const contourMaterial = new THREE.ShaderMaterial({
    vertexShader: CONTOUR_RING_VERTEX_SHADER,
    fragmentShader: CONTOUR_RING_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    uniforms: contourUniforms,
  });

  const edgeAttachments: Array<{
    readonly parent: THREE.Object3D;
    readonly line: THREE.LineSegments;
    readonly geometry: THREE.BufferGeometry;
  }> = [];

  const wrapStandardMaterial = (
    source: THREE.Material,
    mode: 'specimen' | 'ground',
  ): THREE.Material => {
    if (!(source instanceof THREE.MeshStandardMaterial)) {
      return source;
    }

    const cache = mode === 'ground' ? groundCache : specimenCache;
    const existing = cache.get(source);
    if (existing) {
      return existing.material;
    }

    const entry = createWrappedStrataMaterial(
      source,
      mode,
      bounds,
      accentColor,
      secondaryColor,
      initialReveal,
    );
    cache.set(source, entry);
    wrappedMaterials.push(entry);
    return entry.material;
  };

  // Snapshot meshes before adding temporary child `LineSegments` so traverse never visits new children.
  const meshesToProcess: THREE.Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      meshesToProcess.push(node);
    }
  });

  for (const mesh of meshesToProcess) {
    const isGround = isHabitatGroundNode(mesh, root);
    const mode: 'specimen' | 'ground' = isGround ? 'ground' : 'specimen';
    const currentMaterial = mesh.material;
    originals.push({ mesh, material: currentMaterial });

    if (Array.isArray(currentMaterial)) {
      mesh.material = currentMaterial.map((entry) => wrapStandardMaterial(entry, mode));
    } else {
      mesh.material = wrapStandardMaterial(currentMaterial, mode);
    }

    // Attach crisp true-edge silhouette lines exclusively on `specimen_main` and `hotspot_*`
    if (
      !isGround &&
      isSpecimenOrHotspotNode(mesh, root) &&
      mesh.geometry instanceof THREE.BufferGeometry &&
      mesh.geometry.getAttribute('position') !== undefined
    ) {
      const edgesGeometry = new THREE.EdgesGeometry(mesh.geometry, STRATA_EDGE_THRESHOLD_ANGLE);
      const lineSegments = new THREE.LineSegments(edgesGeometry, edgeMaterial);
      lineSegments.name = STRATA_EDGE_NODE_NAME;
      lineSegments.raycast = NOOP_RAYCAST;
      lineSegments.renderOrder = 3;
      lineSegments.frustumCulled = false;
      mesh.add(lineSegments);
      edgeAttachments.push({
        parent: mesh,
        line: lineSegments,
        geometry: edgesGeometry,
      });
    }
  }

  let contourLine: THREE.LineSegments | null = null;
  let contourGeometry: THREE.BufferGeometry | null = null;

  if (wrappedMaterials.length > 0 || edgeAttachments.length > 0) {
    contourGeometry = createStrataContourGeometry(bounds);
    contourLine = new THREE.LineSegments(contourGeometry, contourMaterial);
    contourLine.name = STRATA_CONTOUR_NODE_NAME;
    contourLine.raycast = NOOP_RAYCAST;
    contourLine.renderOrder = 2;
    contourLine.frustumCulled = false;
    root.add(contourLine);
  }

  let disposed = false;

  return {
    materialCount: wrappedMaterials.length,
    edgeLineCount: edgeAttachments.length,
    contourLineCount: contourLine ? 1 : 0,
    getBiomeWakeWeight,
    setReveal: (progress01: number) => {
      if (disposed) {
        return;
      }
      const p = clamp01(progress01);
      const edgeOpacity = getAct1EdgeOpacity(p);
      const contourOpacity = getAct1ContourOpacity(p);

      edgeUniforms.uReveal.value = p;
      edgeUniforms.uEdgeOpacity.value = edgeOpacity;
      contourUniforms.uReveal.value = p;
      contourUniforms.uContourOpacity.value = contourOpacity;

      const edgesVisible = edgeOpacity > 0.002;
      for (const item of edgeAttachments) {
        item.line.visible = edgesVisible;
      }
      if (contourLine) {
        contourLine.visible = contourOpacity > 0.002;
      }

      for (const entry of wrappedMaterials) {
        entry.setProgress(p);
      }
    },
    setAccentColor: (hex: string) => {
      if (disposed) {
        return;
      }
      edgeUniforms.uAccentColor.value.set(hex);
      contourUniforms.uAccentColor.value.set(hex);
      for (const entry of wrappedMaterials) {
        entry.setAccent(hex);
      }
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;

      for (const item of edgeAttachments) {
        item.parent.remove(item.line);
        item.geometry.dispose();
      }
      edgeAttachments.length = 0;

      if (contourLine) {
        root.remove(contourLine);
        contourLine = null;
      }
      if (contourGeometry) {
        contourGeometry.dispose();
        contourGeometry = null;
      }

      edgeMaterial.dispose();
      contourMaterial.dispose();

      for (const original of originals) {
        original.mesh.material = original.material;
      }
      for (const entry of wrappedMaterials) {
        entry.dispose();
      }
      specimenCache.clear();
      groundCache.clear();
    },
  };
}

/**
 * Applies Act 0 (`0.45s`) upward mineral-dust dissolve onto the outgoing diorama in Slot A
 * before unmounting. Safe to abort mid-flight via idempotent `dispose()`, restoring exact
 * original steady-state materials and disposing ONLY the temporary dissolve clones.
 */
export function applyOutgoingDissolve(
  root: THREE.Object3D,
  options: OutgoingDissolveOptions,
): OutgoingDissolveHandle {
  const bounds = computeDioramaRevealBounds(root);
  const initialDissolve = clamp01(options.initialDissolve ?? 0);
  const accentColor = options.accentColor;
  const secondaryColor = options.secondaryColor ?? DEFAULT_STRATA_SECONDARY_COLOR;

  const originals: Array<{
    readonly mesh: THREE.Mesh;
    readonly material: THREE.Material | THREE.Material[];
  }> = [];
  const wrappedMaterials: WrappedStandardMaterialEntry[] = [];
  const cache = new Map<THREE.MeshStandardMaterial, WrappedStandardMaterialEntry>();

  const wrapMaterial = (source: THREE.Material): THREE.Material => {
    if (!(source instanceof THREE.MeshStandardMaterial)) {
      return source;
    }
    const existing = cache.get(source);
    if (existing) {
      return existing.material;
    }
    const entry = createWrappedDissolveMaterial(
      source,
      bounds,
      accentColor,
      secondaryColor,
      initialDissolve,
    );
    cache.set(source, entry);
    wrappedMaterials.push(entry);
    return entry.material;
  };

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) {
      return;
    }
    const currentMaterial = node.material;
    originals.push({ mesh: node, material: currentMaterial });
    if (Array.isArray(currentMaterial)) {
      node.material = currentMaterial.map(wrapMaterial);
    } else {
      node.material = wrapMaterial(currentMaterial);
    }
  });

  let disposed = false;

  return {
    materialCount: wrappedMaterials.length,
    setDissolve: (progress01: number) => {
      if (disposed) {
        return;
      }
      const p = clamp01(progress01);
      for (const entry of wrappedMaterials) {
        entry.setProgress(p);
      }
    },
    setAccentColor: (hex: string) => {
      if (disposed) {
        return;
      }
      for (const entry of wrappedMaterials) {
        entry.setAccent(hex);
      }
    },
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const original of originals) {
        original.mesh.material = original.material;
      }
      for (const entry of wrappedMaterials) {
        entry.dispose();
      }
      cache.clear();
    },
  };
}
