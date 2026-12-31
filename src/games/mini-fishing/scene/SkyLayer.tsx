'use client';

import * as React from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

import { PALETTES } from '@/games/mini-fishing/config/palettes';
import {
  setSingleFloatUniform,
  syncSkyAtmosphereUniforms,
} from '@/games/mini-fishing/scene/procedural/sceneHelpers';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uNightFactor;
  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);
    vec3 lowToMid = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.22, h));
    vec3 sky = mix(lowToMid, uTopColor, smoothstep(0.16, 0.72, h));

    // Gentle sunlit atmospheric glow near the horizon (softens cleanly into deep twilight at night)
    float horizonBand = exp(-abs(dir.y) * 9.5);
    vec3 horizonLift = mix(vec3(1.0, 0.99, 0.96), vec3(0.45, 0.58, 0.85), uNightFactor);
    sky = mix(sky, mix(uHorizonColor, horizonLift, 0.35), horizonBand * mix(0.32, 0.16, uNightFactor));

    // Daytime / dawn / dusk sun disc + layered atmospheric scattering bloom
    float dayWeight = clamp(1.0 - uNightFactor * 1.15, 0.0, 1.0);
    if (dayWeight > 0.005) {
      float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
      float wideHalo = pow(sunDot, 7.0) * 0.16;
      float tightHalo = pow(sunDot, 42.0) * 0.36;
      float disc = smoothstep(0.9984, 0.99935, sunDot);
      sky += uSunColor * (wideHalo + tightHalo) * dayWeight;
      sky = mix(sky, vec3(1.0, 0.995, 0.95), disc * 0.95 * dayWeight);
    }

    // Serene night full moon framed cleanly on both portrait mobile and 16:10 desktop
    if (uNightFactor > 0.01) {
      vec3 moonDir = normalize(vec3(-0.16, 0.25, -0.955));
      float moonDot = max(dot(dir, moonDir), 0.0);
      float moonWideHalo = pow(moonDot, 11.0) * 0.18;
      float moonTightHalo = pow(moonDot, 78.0) * 0.42;
      float moonDisc = smoothstep(0.99885, 0.99948, moonDot);
      vec3 moonCol = vec3(0.84, 0.9, 1.0);
      sky += moonCol * (moonWideHalo + moonTightHalo) * uNightFactor;
      sky = mix(sky, vec3(0.97, 0.985, 1.0), moonDisc * 0.96 * uNightFactor);
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

const CLOUD_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  void main() {
    #ifdef USE_INSTANCING
      mat4 worldMat = modelMatrix * instanceMatrix;
    #else
      mat4 worldMat = modelMatrix;
    #endif
    vec4 wp = worldMat * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(worldMat) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * Painterly anime cloud shading rendered via 1 single InstancedMesh (25 puffs = 1 draw call).
 */
const CLOUD_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTopLit;
  uniform vec3 uMidBody;
  uniform vec3 uUnderShade;
  uniform vec3 uSunDir;
  uniform float uNightFactor;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float sunAlign = dot(N, normalize(uSunDir)) * 0.5 + 0.5;
    float vertical = clamp(N.y * 0.5 + 0.55, 0.0, 1.0);
    float lightMix = clamp(vertical * 0.68 + sunAlign * 0.32, 0.0, 1.0);

    vec3 col = mix(uUnderShade, uMidBody, smoothstep(0.18, 0.58, lightMix));
    col = mix(col, uTopLit, smoothstep(0.55, 0.92, lightMix));

    // Soft backlit silver/warm lining along cloud rim
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4) * smoothstep(0.35, 0.9, sunAlign);
    vec3 rimCol = mix(vec3(0.08, 0.07, 0.04), vec3(0.11, 0.14, 0.22), uNightFactor);
    col += rimCol * rim;

    gl_FragColor = vec4(col, 1.0);
  }
`;

const STAR_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;
  attribute float aSize;
  uniform float uTime;
  uniform float uNightFactor;
  uniform float uDpr;
  varying float vAlpha;

  void main() {
    float twinkle = 0.55 + 0.45 * sin(uTime * 1.8 + aPhase);
    vAlpha = twinkle * uNightFactor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uDpr * (0.85 + 0.3 * twinkle);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float r = length(c);
    float core = smoothstep(0.28, 0.0, r);
    float halo = smoothstep(0.5, 0.08, r) * 0.55;
    float alpha = (core + halo) * vAlpha;
    if (alpha < 0.015) discard;
    vec3 starCol = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.99, 0.95), core);
    gl_FragColor = vec4(starCol, clamp(alpha, 0.0, 1.0));
  }
`;

interface CloudClusterSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly speed: number;
  readonly puffs: readonly (readonly [number, number, number, number, number])[];
}

const CLOUD_CLUSTERS: readonly CloudClusterSpec[] = [
  {
    x: -18,
    y: 22,
    z: -74,
    scale: 1.32,
    speed: 0.14,
    puffs: [
      [0, 0.4, 0, 3.6, 0.62],
      [-2.9, -0.25, 0.3, 2.5, 0.56],
      [3.1, -0.2, 0.2, 2.7, 0.58],
      [-1.1, 1.15, 0.15, 2.35, 0.64],
      [1.4, 0.95, 0.25, 2.45, 0.62],
      [-4.9, -0.55, 0.1, 1.65, 0.48],
      [5.2, -0.5, 0.1, 1.75, 0.48],
    ],
  },
  {
    x: 15,
    y: 24,
    z: -82,
    scale: 1.52,
    speed: 0.1,
    puffs: [
      [0, 0.5, 0, 3.9, 0.6],
      [-3.2, -0.2, 0.25, 2.75, 0.54],
      [3.4, -0.28, 0.2, 2.8, 0.55],
      [0.9, 1.35, 0.2, 2.6, 0.65],
      [-1.6, 1.0, 0.15, 2.25, 0.6],
      [5.5, -0.55, 0.1, 1.85, 0.48],
    ],
  },
  {
    x: -36,
    y: 18,
    z: -68,
    scale: 1.15,
    speed: 0.12,
    puffs: [
      [0, 0.2, 0, 3.1, 0.56],
      [-2.5, -0.35, 0.2, 2.2, 0.5],
      [2.6, -0.3, 0.2, 2.3, 0.52],
      [0.6, 0.9, 0.15, 2.0, 0.6],
    ],
  },
  {
    x: 34,
    y: 19,
    z: -70,
    scale: 1.22,
    speed: 0.11,
    puffs: [
      [0, 0.25, 0, 3.3, 0.58],
      [-2.6, -0.3, 0.2, 2.3, 0.52],
      [2.7, -0.35, 0.15, 2.25, 0.5],
      [-0.7, 0.95, 0.15, 2.15, 0.62],
    ],
  },
  {
    x: 2,
    y: 28,
    z: -88,
    scale: 1.36,
    speed: 0.08,
    puffs: [
      [0, 0.35, 0, 3.4, 0.54],
      [-2.8, -0.25, 0.2, 2.4, 0.5],
      [2.9, -0.25, 0.2, 2.5, 0.5],
      [0.5, 1.05, 0.15, 2.2, 0.6],
    ],
  },
];

const TOTAL_CLOUD_PUFFS = CLOUD_CLUSTERS.reduce((sum, c) => sum + c.puffs.length, 0);
const _cloudDummy = new THREE.Object3D();

function createStarfieldGeometry(count: number): THREE.BufferGeometry {
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);

  let s = 42071;
  const rand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  for (let i = 0; i < count; i += 1) {
    // Distribute across visible forward upper sky dome (including low sky band above hills for 16:10 desktop)
    const azimuth = -Math.PI * 0.55 + rand() * Math.PI * 1.1;
    const elevation = 0.09 + Math.pow(rand(), 0.78) * 0.85;
    const radius = 128;
    const cosEl = Math.cos(elevation);
    positions[i * 3] = Math.sin(azimuth) * cosEl * radius;
    positions[i * 3 + 1] = Math.sin(elevation) * radius;
    positions[i * 3 + 2] = -Math.cos(azimuth) * cosEl * radius;
    phases[i] = rand() * Math.PI * 2;
    sizes[i] = 2.8 + rand() * 3.6;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  return geom;
}

/**
 * Layer 6 (Stage 4): Full 4-period sky dome with smooth 10-minute transitions (`B7`, `AV-11`),
 * rising/setting sun, full moon + lunar halo, 160 twinkling night stars, and 1-draw-call instanced clouds.
 */
export function SkyLayer() {
  const cloudsRef = React.useRef<THREE.InstancedMesh | null>(null);
  const starsRef = React.useRef<THREE.Points | null>(null);
  const clusterXRef = React.useRef<number[]>(CLOUD_CLUSTERS.map((c) => c.x));
  const dpr = useThree((state) => state.viewport.dpr);

  const assets = React.useMemo(() => {
    const day = PALETTES.day;
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(day.skyTop) },
        uMidColor: { value: new THREE.Color(day.skyMid) },
        uHorizonColor: { value: new THREE.Color(day.skyHorizon) },
        uSunDir: { value: new THREE.Vector3(...day.sunDir).normalize() },
        uSunColor: { value: new THREE.Color(day.sunColor) },
        uNightFactor: { value: 0 },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
    });

    const cloudMat = new THREE.ShaderMaterial({
      fog: false,
      uniforms: {
        uTopLit: { value: new THREE.Color(day.cloudTop) },
        uMidBody: { value: new THREE.Color(day.cloudMid) },
        uUnderShade: { value: new THREE.Color(day.cloudUnder) },
        uSunDir: { value: new THREE.Vector3(...day.sunDir).normalize() },
        uNightFactor: { value: 0 },
      },
      vertexShader: CLOUD_VERTEX_SHADER,
      fragmentShader: CLOUD_FRAGMENT_SHADER,
    });

    const starGeom = createStarfieldGeometry(160);
    const starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uNightFactor: { value: 0 },
        uDpr: { value: 1 },
      },
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
    });

    const puffGeom = new THREE.SphereGeometry(1, 14, 10);
    return { skyMat, cloudMat, starGeom, starMat, puffGeom };
  }, []);

  React.useEffect(() => {
    return () => {
      assets.skyMat.dispose();
      assets.cloudMat.dispose();
      assets.starGeom.dispose();
      assets.starMat.dispose();
      assets.puffGeom.dispose();
    };
  }, [assets]);

  useFrame((_, delta) => {
    const runtime = useFishingStore.getState().runtime;
    const atm = runtime.atmosphere;
    syncSkyAtmosphereUniforms(
      assets.skyMat,
      assets.cloudMat,
      assets.starMat,
      atm,
      runtime.totalElapsedS,
    );
    setSingleFloatUniform(assets.starMat, 'uDpr', dpr);

    if (starsRef.current) {
      starsRef.current.visible = atm.nightFactor > 0.02;
    }

    const cloudMesh = cloudsRef.current;
    if (!cloudMesh) {
      return;
    }
    const dt = Math.min(delta, 0.25);
    const xs = clusterXRef.current;
    let instanceIdx = 0;
    for (let c = 0; c < CLOUD_CLUSTERS.length; c += 1) {
      const spec = CLOUD_CLUSTERS[c];
      if (!spec) {
        continue;
      }
      let cx = (xs[c] ?? spec.x) + spec.speed * dt;
      if (cx > 54) {
        cx = -54;
      }
      xs[c] = cx;

      for (let p = 0; p < spec.puffs.length; p += 1) {
        const puff = spec.puffs[p];
        if (!puff) {
          continue;
        }
        const [px, py, pz, r, flatY] = puff;
        _cloudDummy.position.set(
          cx + px * spec.scale,
          spec.y + py * spec.scale,
          spec.z + pz * spec.scale,
        );
        _cloudDummy.rotation.set(0, 0, 0);
        _cloudDummy.scale.set(r * spec.scale, r * flatY * spec.scale, r * 0.72 * spec.scale);
        _cloudDummy.updateMatrix();
        cloudMesh.setMatrixAt(instanceIdx, _cloudDummy.matrix);
        instanceIdx += 1;
      }
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group name="layer-6-sky">
      <mesh material={assets.skyMat} renderOrder={-10}>
        <sphereGeometry args={[140, 32, 20]} />
      </mesh>

      <points
        ref={starsRef}
        geometry={assets.starGeom}
        material={assets.starMat}
        visible={false}
        renderOrder={-9}
        frustumCulled={false}
      />

      <instancedMesh
        ref={cloudsRef}
        args={[assets.puffGeom, assets.cloudMat, TOTAL_CLOUD_PUFFS]}
        frustumCulled={false}
      />
    </group>
  );
}
