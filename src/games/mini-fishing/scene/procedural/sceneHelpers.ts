import * as THREE from 'three';

import type { AtmosphereState, RgbTuple, Vec3Tuple } from '@/games/mini-fishing/core/atmosphere';
import { computeCameraRigConfig } from '@/games/mini-fishing/core/cameraProjection';
import { WATER_RIPPLE_SLOTS } from '@/games/mini-fishing/store/fishingStore';

const DEG_TO_RAD = Math.PI / 180;

/**
 * Applies computed first-person camera parameters onto Three.js camera instance.
 * Kept outside React hook bodies for clean React 19 Compiler immutability compliance.
 */
export function syncPerspectiveCameraRig(
  camera: THREE.Camera,
  width: number,
  height: number,
): void {
  const config = computeCameraRigConfig(width, height);
  camera.position.set(config.position.x, config.position.y, config.position.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(-config.pitchDownDeg * DEG_TO_RAD, 0, 0);

  if (camera instanceof THREE.PerspectiveCamera) {
    camera.fov = config.fovYDeg;
    camera.aspect = config.aspect;
    camera.updateProjectionMatrix();
  }
}

export function setSingleFloatUniform(
  material: THREE.ShaderMaterial | THREE.Material | undefined,
  uniformName: string,
  value: number,
): void {
  if (!(material instanceof THREE.ShaderMaterial)) {
    return;
  }
  const u = material.uniforms[uniformName];
  if (u) {
    u.value = value;
  }
}

export function setColorFromSrgbTuple(target: THREE.Color, rgb: RgbTuple): void {
  target.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
}

export function setColorUniformFromSrgb(
  material: THREE.ShaderMaterial | THREE.Material | undefined,
  uniformName: string,
  rgb: RgbTuple,
): void {
  if (!(material instanceof THREE.ShaderMaterial)) {
    return;
  }
  const u = material.uniforms[uniformName];
  if (u && u.value instanceof THREE.Color) {
    setColorFromSrgbTuple(u.value, rgb);
  }
}

export function setVec3UniformFromTuple(
  material: THREE.ShaderMaterial | THREE.Material | undefined,
  uniformName: string,
  vec: Vec3Tuple,
): void {
  if (!(material instanceof THREE.ShaderMaterial)) {
    return;
  }
  const u = material.uniforms[uniformName];
  if (u && u.value instanceof THREE.Vector3) {
    u.value.set(vec[0], vec[1], vec[2]);
  }
}

/**
 * Syncs scene background, atmospheric fog & 3-point stylized lighting to `AtmosphereState` (0 allocations).
 */
export function syncSceneAtmosphereLights(
  scene: THREE.Scene,
  hemiLight: THREE.HemisphereLight | null,
  keyLight: THREE.DirectionalLight | null,
  fillLight: THREE.DirectionalLight | null,
  atm: AtmosphereState,
): void {
  if (scene.background instanceof THREE.Color) {
    setColorFromSrgbTuple(scene.background, atm.skyHorizon);
  }
  if (scene.fog instanceof THREE.Fog) {
    setColorFromSrgbTuple(scene.fog.color, atm.fogColor);
    scene.fog.near = atm.fogNear;
    scene.fog.far = atm.fogFar;
  }
  if (hemiLight) {
    setColorFromSrgbTuple(hemiLight.color, atm.hemiSky);
    setColorFromSrgbTuple(hemiLight.groundColor, atm.hemiGround);
  }
  if (keyLight) {
    setColorFromSrgbTuple(keyLight.color, atm.sunColor);
    keyLight.intensity = atm.sunIntensity;
    keyLight.position.set(atm.sunDir[0] * 46, Math.max(8, atm.sunDir[1] * 54), atm.sunDir[2] * 46);
  }
  if (fillLight) {
    setColorFromSrgbTuple(fillLight.color, atm.fillColor);
    fillLight.intensity = atm.fillIntensity;
  }
}

/**
 * Updates sky dome, anime clouds & night starfield shader uniforms in-place (0 allocations).
 */
export function syncSkyAtmosphereUniforms(
  skyMat: THREE.ShaderMaterial | undefined,
  cloudMat: THREE.ShaderMaterial | undefined,
  starMat: THREE.ShaderMaterial | undefined,
  atm: AtmosphereState,
  elapsedS: number,
): void {
  if (skyMat) {
    setColorUniformFromSrgb(skyMat, 'uTopColor', atm.skyTop);
    setColorUniformFromSrgb(skyMat, 'uMidColor', atm.skyMid);
    setColorUniformFromSrgb(skyMat, 'uHorizonColor', atm.skyHorizon);
    setColorUniformFromSrgb(skyMat, 'uSunColor', atm.sunColor);
    setVec3UniformFromTuple(skyMat, 'uSunDir', atm.sunDir);
    setSingleFloatUniform(skyMat, 'uNightFactor', atm.nightFactor);
  }
  if (cloudMat) {
    setColorUniformFromSrgb(cloudMat, 'uTopLit', atm.cloudTop);
    setColorUniformFromSrgb(cloudMat, 'uMidBody', atm.cloudMid);
    setColorUniformFromSrgb(cloudMat, 'uUnderShade', atm.cloudUnder);
    setVec3UniformFromTuple(cloudMat, 'uSunDir', atm.sunDir);
    setSingleFloatUniform(cloudMat, 'uNightFactor', atm.nightFactor);
  }
  if (starMat) {
    setSingleFloatUniform(starMat, 'uTime', elapsedS);
    setSingleFloatUniform(starMat, 'uNightFactor', atm.nightFactor);
  }
}

export interface EnvironmentAtmosphereMats {
  readonly mountainFarMat: THREE.ShaderMaterial;
  readonly mountainMidMat: THREE.ShaderMaterial;
  readonly mountainNearMat: THREE.ShaderMaterial;
  readonly farTreelineNearMat: THREE.ShaderMaterial;
  readonly farTreelineFarMat: THREE.ShaderMaterial;
  readonly shoreMat: THREE.ShaderMaterial;
  readonly shoreGrassMat: THREE.ShaderMaterial;
  readonly shoreRockMat: THREE.ShaderMaterial;
  readonly bambooCulmMat: THREE.ShaderMaterial;
  readonly bambooLeafMat: THREE.ShaderMaterial;
  readonly broadleafWoodMat: THREE.ShaderMaterial;
  readonly broadleafLeafMat: THREE.ShaderMaterial;
  readonly lowBillboardBambooMat: THREE.ShaderMaterial;
  readonly lowBillboardTreeMat: THREE.ShaderMaterial;
  readonly reedBladeMat: THREE.ShaderMaterial;
  readonly cattailStalkMat: THREE.ShaderMaterial;
  readonly cattailHeadMat: THREE.ShaderMaterial;
  readonly mistMat: THREE.ShaderMaterial;
  readonly fireflyMat: THREE.ShaderMaterial;
}

/**
 * Updates mountains, distant treelines, shoreline, trees, leaf cards, low billboards,
 * swaying reeds, dawn mist & night fireflies in-place (0 allocations).
 */
export function syncEnvironmentAtmosphereUniforms(
  mats: EnvironmentAtmosphereMats,
  atm: AtmosphereState,
  elapsedS: number,
): void {
  setColorUniformFromSrgb(mats.mountainFarMat, 'uBaseColor', atm.mountainFarBase);
  setColorUniformFromSrgb(mats.mountainFarMat, 'uPeakColor', atm.mountainFarPeak);
  setColorUniformFromSrgb(mats.mountainFarMat, 'uFogColor', atm.fogColor);

  setColorUniformFromSrgb(mats.mountainMidMat, 'uBaseColor', atm.mountainMidBase);
  setColorUniformFromSrgb(mats.mountainMidMat, 'uPeakColor', atm.mountainMidPeak);
  setColorUniformFromSrgb(mats.mountainMidMat, 'uFogColor', atm.fogColor);

  setColorUniformFromSrgb(mats.mountainNearMat, 'uBaseColor', atm.mountainNearBase);
  setColorUniformFromSrgb(mats.mountainNearMat, 'uPeakColor', atm.mountainNearPeak);
  setColorUniformFromSrgb(mats.mountainNearMat, 'uFogColor', atm.fogColor);

  // Far Canvas-painted treelines under the mountains
  setColorUniformFromSrgb(mats.farTreelineNearMat, 'uTreeBaseColor', atm.farTreeNear);
  setColorUniformFromSrgb(mats.farTreelineNearMat, 'uSunHighlight', atm.foliageSunHighlight);
  setColorUniformFromSrgb(mats.farTreelineNearMat, 'uCoolShadow', atm.foliageCoolShadow);
  setColorUniformFromSrgb(mats.farTreelineNearMat, 'uFogColor', atm.fogColor);

  setColorUniformFromSrgb(mats.farTreelineFarMat, 'uTreeBaseColor', atm.farTreeFar);
  setColorUniformFromSrgb(mats.farTreelineFarMat, 'uSunHighlight', atm.foliageSunHighlight);
  setColorUniformFromSrgb(mats.farTreelineFarMat, 'uCoolShadow', atm.mountainNearPeak);
  setColorUniformFromSrgb(mats.farTreelineFarMat, 'uFogColor', atm.fogColor);

  // Undulating low earthen shoreline bank
  setColorUniformFromSrgb(mats.shoreMat, 'uWetBankColor', atm.shoreWet);
  setColorUniformFromSrgb(mats.shoreMat, 'uEarthBankColor', atm.shoreEarth);
  setColorUniformFromSrgb(mats.shoreMat, 'uGrassSunColor', atm.shoreSun);
  setColorUniformFromSrgb(mats.shoreMat, 'uGrassShadeColor', atm.shoreShade);
  setColorUniformFromSrgb(mats.shoreMat, 'uCoolShadow', atm.foliageCoolShadow);
  setColorUniformFromSrgb(mats.shoreMat, 'uFogColor', atm.fogColor);
  setVec3UniformFromTuple(mats.shoreMat, 'uSunDir', atm.sunDir);
  setSingleFloatUniform(mats.shoreMat, 'uFogNear', atm.fogNear);
  setSingleFloatUniform(mats.shoreMat, 'uFogFar', atm.fogFar);

  // Shoreline overhanging grass & mossy river stones
  setSingleFloatUniform(mats.shoreGrassMat, 'uTime', elapsedS);
  setColorUniformFromSrgb(mats.shoreGrassMat, 'uGrassSunColor', atm.foliageSunHighlight);
  setColorUniformFromSrgb(mats.shoreGrassMat, 'uGrassMidColor', atm.shoreSun);
  setColorUniformFromSrgb(mats.shoreGrassMat, 'uCoolShadow', atm.foliageCoolShadow);
  setColorUniformFromSrgb(mats.shoreGrassMat, 'uFogColor', atm.fogColor);
  setSingleFloatUniform(mats.shoreGrassMat, 'uFogNear', atm.fogNear);
  setSingleFloatUniform(mats.shoreGrassMat, 'uFogFar', atm.fogFar);

  setColorUniformFromSrgb(mats.shoreRockMat, 'uRockLit', atm.rockLit);
  setColorUniformFromSrgb(mats.shoreRockMat, 'uRockShade', atm.rockShade);
  setColorUniformFromSrgb(mats.shoreRockMat, 'uMossColor', atm.shoreSun);
  setColorUniformFromSrgb(mats.shoreRockMat, 'uFogColor', atm.fogColor);
  setVec3UniformFromTuple(mats.shoreRockMat, 'uSunDir', atm.sunDir);
  setSingleFloatUniform(mats.shoreRockMat, 'uFogNear', atm.fogNear);
  setSingleFloatUniform(mats.shoreRockMat, 'uFogFar', atm.fogFar);

  // Broadleaf wood & jointed bamboo culms
  setColorUniformFromSrgb(mats.broadleafWoodMat, 'uWoodSun', atm.woodBarkSun);
  setColorUniformFromSrgb(mats.broadleafWoodMat, 'uWoodShade', atm.woodBarkShade);
  setColorUniformFromSrgb(mats.broadleafWoodMat, 'uCoolShadow', atm.foliageCoolShadow);
  setColorUniformFromSrgb(mats.broadleafWoodMat, 'uFogColor', atm.fogColor);
  setVec3UniformFromTuple(mats.broadleafWoodMat, 'uSunDir', atm.sunDir);
  setSingleFloatUniform(mats.broadleafWoodMat, 'uFogNear', atm.fogNear);
  setSingleFloatUniform(mats.broadleafWoodMat, 'uFogFar', atm.fogFar);

  setSingleFloatUniform(mats.bambooCulmMat, 'uTime', elapsedS);
  setColorUniformFromSrgb(mats.bambooCulmMat, 'uWoodSun', atm.foliageSunHighlight);
  setColorUniformFromSrgb(mats.bambooCulmMat, 'uWoodShade', atm.shoreShade);
  setColorUniformFromSrgb(mats.bambooCulmMat, 'uCoolShadow', atm.foliageCoolShadow);
  setColorUniformFromSrgb(mats.bambooCulmMat, 'uFogColor', atm.fogColor);
  setVec3UniformFromTuple(mats.bambooCulmMat, 'uSunDir', atm.sunDir);
  setSingleFloatUniform(mats.bambooCulmMat, 'uFogNear', atm.fogNear);
  setSingleFloatUniform(mats.bambooCulmMat, 'uFogFar', atm.fogFar);

  // Instanced leaf-card canopies (broadleaf & bamboo)
  const leafCardMats = [mats.broadleafLeafMat, mats.bambooLeafMat];
  for (const m of leafCardMats) {
    setSingleFloatUniform(m, 'uTime', elapsedS);
    setColorUniformFromSrgb(m, 'uSunHighlight', atm.foliageSunHighlight);
    setColorUniformFromSrgb(m, 'uMidColor', atm.foliageMid);
    setColorUniformFromSrgb(m, 'uCoolShadow', atm.foliageCoolShadow);
    setColorUniformFromSrgb(m, 'uSunColor', atm.sunColor);
    setColorUniformFromSrgb(m, 'uFogColor', atm.fogColor);
    setVec3UniformFromTuple(m, 'uSunDir', atm.sunDir);
    setSingleFloatUniform(m, 'uFogNear', atm.fogNear);
    setSingleFloatUniform(m, 'uFogFar', atm.fogFar);
  }

  // Low-tier billboard foliage (4-period smooth lighting, zero re-baking)
  const lowMats = [mats.lowBillboardBambooMat, mats.lowBillboardTreeMat];
  for (const m of lowMats) {
    setSingleFloatUniform(m, 'uTime', elapsedS);
    setColorUniformFromSrgb(m, 'uSunHighlight', atm.foliageSunHighlight);
    setColorUniformFromSrgb(m, 'uMidColor', atm.foliageMid);
    setColorUniformFromSrgb(m, 'uCoolShadow', atm.foliageCoolShadow);
    setColorUniformFromSrgb(m, 'uWoodSun', atm.woodBarkSun);
    setColorUniformFromSrgb(m, 'uWoodShade', atm.woodBarkShade);
    setColorUniformFromSrgb(m, 'uFogColor', atm.fogColor);
    setSingleFloatUniform(m, 'uFogNear', atm.fogNear);
    setSingleFloatUniform(m, 'uFogFar', atm.fogFar);
  }

  // Foreground reeds & cattails
  const swayMats = [mats.reedBladeMat, mats.cattailStalkMat, mats.cattailHeadMat];
  for (const m of swayMats) {
    setSingleFloatUniform(m, 'uTime', elapsedS);
    setColorUniformFromSrgb(m, 'uPeriodTint', atm.foliageTint);
    setColorUniformFromSrgb(m, 'uCoolShadow', atm.foliageCoolShadow);
    setColorUniformFromSrgb(m, 'uSunColor', atm.sunColor);
    setColorUniformFromSrgb(m, 'uFogColor', atm.fogColor);
    setSingleFloatUniform(m, 'uFogNear', atm.fogNear);
    setSingleFloatUniform(m, 'uFogFar', atm.fogFar);
  }

  setSingleFloatUniform(mats.mistMat, 'uTime', elapsedS);
  setColorUniformFromSrgb(mats.mistMat, 'uMistColor', atm.fogColor);
  setSingleFloatUniform(mats.mistMat, 'uOpacity', atm.dawnMistOpacity);

  setSingleFloatUniform(mats.fireflyMat, 'uTime', elapsedS);
  setColorUniformFromSrgb(mats.fireflyMat, 'uColor', atm.fireflyColor);
  setSingleFloatUniform(mats.fireflyMat, 'uNightFactor', atm.nightFactor);
}

export interface WaterUniformSyncParams {
  readonly elapsedS: number;
  readonly floatX: number;
  readonly floatY: number;
  readonly floatZ: number;
  readonly floatInWater: number;
  readonly reflectionModeIndex: number;
  readonly ripples: Float32Array;
  readonly reflectionTexture: THREE.Texture | null;
  readonly reflectionMatrix: THREE.Matrix4 | null;
  readonly atmosphere: AtmosphereState;
}

/**
 * Updates all water shader uniforms (including 4-period sky/sun/moon/fog/glow tint) in-place (0 allocations).
 */
export function updateWaterSurfaceUniforms(
  material: THREE.ShaderMaterial,
  params: WaterUniformSyncParams,
): void {
  const uniforms = material.uniforms;
  const atm = params.atmosphere;

  if (uniforms.uTime) {
    uniforms.uTime.value = params.elapsedS;
  }
  setColorUniformFromSrgb(material, 'uShallowColor', atm.waterShallow);
  setColorUniformFromSrgb(material, 'uDeepColor', atm.waterDeep);
  setColorUniformFromSrgb(material, 'uSkyColor', atm.skyMid);
  setColorUniformFromSrgb(material, 'uSkyHorizonColor', atm.skyHorizon);
  setColorUniformFromSrgb(material, 'uSkyTopColor', atm.skyTop);
  setColorUniformFromSrgb(material, 'uShoreTintColor', atm.shoreSun);
  setColorUniformFromSrgb(material, 'uSunColor', atm.sunColor);
  setVec3UniformFromTuple(material, 'uSunDir', atm.sunDir);
  setColorUniformFromSrgb(material, 'uFogColor', atm.fogColor);
  setSingleFloatUniform(material, 'uFogNear', atm.fogNear);
  setSingleFloatUniform(material, 'uFogFar', atm.fogFar);
  setSingleFloatUniform(material, 'uNightFactor', atm.nightFactor);
  setSingleFloatUniform(material, 'uBobberGlow', atm.bobberGlow);

  if (uniforms.uFloatPos && uniforms.uFloatPos.value instanceof THREE.Vector3) {
    uniforms.uFloatPos.value.set(params.floatX, params.floatY, params.floatZ);
  }
  if (uniforms.uFloatInWater) {
    uniforms.uFloatInWater.value = params.floatInWater;
  }
  if (uniforms.uReflectionMode) {
    uniforms.uReflectionMode.value = params.reflectionModeIndex;
  }
  if (uniforms.uPlanarMap && params.reflectionTexture) {
    uniforms.uPlanarMap.value = params.reflectionTexture;
  }
  if (
    uniforms.uReflectionVP &&
    params.reflectionMatrix &&
    uniforms.uReflectionVP.value instanceof THREE.Matrix4
  ) {
    uniforms.uReflectionVP.value.copy(params.reflectionMatrix);
  }
  if (uniforms.uRipples && Array.isArray(uniforms.uRipples.value)) {
    const arr = uniforms.uRipples.value as THREE.Vector4[];
    for (let i = 0; i < WATER_RIPPLE_SLOTS; i += 1) {
      const slot = arr[i];
      if (!slot) {
        continue;
      }
      const base = i * 4;
      slot.set(
        params.ripples[base] ?? 0,
        params.ripples[base + 1] ?? 0,
        params.ripples[base + 2] ?? -100,
        params.ripples[base + 3] ?? 0,
      );
    }
  }
}

/**
 * Syncs night luminescent bobber tip & halo (`B5`, `AV-10`) in-place with zero allocations.
 */
export function syncBobberNightGlow(
  tipBeadMat: THREE.MeshBasicMaterial,
  haloMesh: THREE.Mesh | null,
  haloMat: THREE.ShaderMaterial,
  bobberGlow: number,
  elapsedS: number,
): void {
  const g = Math.max(0, Math.min(1, bobberGlow));
  // Smooth shift from vivid daytime #FF5A36 -> glowing neon coral-amber #FFB15E at night
  const pulse = 0.92 + 0.08 * Math.sin(elapsedS * 3.4);
  tipBeadMat.color.setRGB(
    1.0,
    (0.353 + 0.44 * g) * pulse,
    (0.212 + 0.24 * g) * pulse,
    THREE.SRGBColorSpace,
  );
  setSingleFloatUniform(haloMat, 'uIntensity', g * pulse);
  if (haloMesh) {
    haloMesh.visible = g > 0.03;
    const s = 0.72 + g * 0.45 * pulse;
    haloMesh.scale.set(s, s, s);
  }
}

/**
 * Renders the live half-resolution planar reflection across horizontal water plane `y = 0` (`AV-22`).
 * Mirrors the perspective camera below the water, hides water & first-person rod, clips below `y = -0.01`,
 * and populates `outVPMatrix` for exact projective UV sampling in the water shader.
 */
const WATER_CLIP_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.012);

export function renderPlanarWaterReflection(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  mainCamera: THREE.Camera,
  reflectionCamera: THREE.PerspectiveCamera,
  renderTarget: THREE.WebGLRenderTarget,
  waterMesh: THREE.Object3D,
  outVPMatrix: THREE.Matrix4,
): void {
  if (!(mainCamera instanceof THREE.PerspectiveCamera)) {
    return;
  }

  reflectionCamera.fov = mainCamera.fov;
  reflectionCamera.aspect = mainCamera.aspect;
  reflectionCamera.near = mainCamera.near;
  reflectionCamera.far = mainCamera.far;
  reflectionCamera.position.set(
    mainCamera.position.x,
    -mainCamera.position.y,
    mainCamera.position.z,
  );
  reflectionCamera.rotation.order = 'YXZ';
  reflectionCamera.rotation.set(
    -mainCamera.rotation.x,
    mainCamera.rotation.y,
    -mainCamera.rotation.z,
  );
  reflectionCamera.updateProjectionMatrix();
  reflectionCamera.updateMatrixWorld();

  outVPMatrix.multiplyMatrices(
    reflectionCamera.projectionMatrix,
    reflectionCamera.matrixWorldInverse,
  );

  const rodObj = scene.getObjectByName('layer-1-fishing-rod');
  const lineFloatObj = scene.getObjectByName('layer-2-line-and-float');
  const fishObj = scene.getObjectByName('layer-2b-fish');
  const prevWaterVis = waterMesh.visible;
  const prevRodVis = rodObj ? rodObj.visible : true;
  const prevLineFloatVis = lineFloatObj ? lineFloatObj.visible : true;
  const prevFishVis = fishObj ? fishObj.visible : true;
  const prevClipping = gl.clippingPlanes;
  const prevTarget = gl.getRenderTarget();
  const prevShadows = gl.shadowMap.enabled;

  waterMesh.visible = false;
  if (rodObj) {
    rodObj.visible = false;
  }
  // Hide hanging bobber/line & close-up SHOWING fish from reflection (avoids foreground ghosting near bottom button)
  const hideFloatInRefl = lineFloatObj !== undefined && lineFloatObj.userData?.inWater !== true;
  if (lineFloatObj && hideFloatInRefl) {
    lineFloatObj.visible = false;
  }
  const hideFishInRefl = fishObj !== undefined && fishObj.userData?.inWater !== true;
  if (fishObj && hideFishInRefl) {
    fishObj.visible = false;
  }

  // Disable shadow-map re-render during the secondary reflection pass for speed
  gl.shadowMap.enabled = false;
  gl.clippingPlanes = [WATER_CLIP_PLANE];
  gl.setRenderTarget(renderTarget);
  gl.clear();
  gl.render(scene, reflectionCamera);

  gl.setRenderTarget(prevTarget);
  gl.clippingPlanes = prevClipping;
  gl.shadowMap.enabled = prevShadows;
  waterMesh.visible = prevWaterVis;
  if (rodObj) {
    rodObj.visible = prevRodVis;
  }
  if (lineFloatObj) {
    lineFloatObj.visible = prevLineFloatVis;
  }
  if (fishObj) {
    fishObj.visible = prevFishVis;
  }
}
