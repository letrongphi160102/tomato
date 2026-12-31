export interface Vec3Tuple {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface CameraRigConfig {
  readonly position: Vec3Tuple;
  readonly pitchDownDeg: number;
  readonly fovYDeg: number;
  readonly aspect: number;
  readonly isPortrait: boolean;
}

export interface RodCameraAnchors {
  /** Lower cork butt anchor entering cleanly from the bottom-right corner (camera space). */
  readonly rodButtAnchor: Vec3Tuple;
  /** Reel seat mount position in the bottom-right quadrant, well clear of bottom HUD button. */
  readonly reelMount: Vec3Tuple;
  /** Rest position of the fishing rod tip reaching diagonally toward upper center. */
  readonly rodTipRest: Vec3Tuple;
}

/**
 * First-person camera & lake framing constants tuned to satisfy AV-01..AV-05 on
 * 390x844, 360x800, and 1440x900 simultaneously (`04-hinh-anh-am-thanh.md` Section 2).
 */
export const CAMERA_LAYOUT = Object.freeze({
  eyeHeightM: 1.2,
  pitchDownDeg: 8.5,
  portraitFovDeg: 66,
  desktopFovDeg: 52,
  floatTargetWorld: Object.freeze({ x: 0, y: 0, z: -4.0 }),
  farShoreWorld: Object.freeze({ x: 0, y: 0, z: -40.0 }),
  maxMicroShakeDeg: 0.3,
});

const DEG_TO_RAD = Math.PI / 180;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes fixed first-person camera parameters adapted cleanly to viewport aspect ratio.
 * Portrait mobile (aspect <= 0.65) uses 66 deg vertical FOV; wide desktop (aspect >= 1.25) uses 52 deg.
 */
export function computeCameraRigConfig(width: number, height: number): CameraRigConfig {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;
  const wideFactor = smoothstep(0.62, 1.25, aspect);
  const fovYDeg = lerp(CAMERA_LAYOUT.portraitFovDeg, CAMERA_LAYOUT.desktopFovDeg, wideFactor);

  return {
    position: { x: 0, y: CAMERA_LAYOUT.eyeHeightM, z: 0 },
    pitchDownDeg: CAMERA_LAYOUT.pitchDownDeg,
    fovYDeg,
    aspect,
    isPortrait: aspect < 0.85,
  };
}

/**
 * Maps screen percentages (`screenXPercent` 0..100 left->right, `screenYPercent` 0..100 top->bottom)
 * at positive depth `depthM` in front of the camera into camera-local 3D coordinates (looking along -Z).
 */
export function screenPercentToCameraSpace(
  screenXPercent: number,
  screenYPercent: number,
  depthM: number,
  fovYDeg: number,
  aspect: number,
): Vec3Tuple {
  const ndcX = (screenXPercent / 100) * 2 - 1;
  const ndcY = 1 - (screenYPercent / 100) * 2;
  const halfH = depthM * Math.tan((fovYDeg * DEG_TO_RAD) / 2);
  const halfW = halfH * aspect;

  return {
    x: ndcX * halfW,
    y: ndcY * halfH,
    z: -depthM,
  };
}

/**
 * Projects a world-space point `(x, y, z)` through the fixed first-person camera
 * and returns `{ xPercent, yPercent }` from the top-left of the viewport.
 */
export function projectWorldPointToScreenPercent(
  worldPoint: Vec3Tuple,
  camera: CameraRigConfig,
): { readonly xPercent: number; readonly yPercent: number } {
  const dx = worldPoint.x - camera.position.x;
  const dy = worldPoint.y - camera.position.y;
  const dz = worldPoint.z - camera.position.z;

  // Camera is rotated by `-pitchDownDeg` around X axis; inverse rotation into camera space is `+pitchDownDeg`.
  const pitchRad = camera.pitchDownDeg * DEG_TO_RAD;
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);

  const camX = dx;
  const camY = dy * cosP - dz * sinP;
  const camZ = dy * sinP + dz * cosP;

  const depth = Math.max(0.0001, -camZ);
  const tanHalfFov = Math.tan((camera.fovYDeg * DEG_TO_RAD) / 2);
  const ndcY = camY / (depth * tanHalfFov);
  const ndcX = camX / (depth * tanHalfFov * camera.aspect);

  return {
    xPercent: ((ndcX + 1) / 2) * 100,
    yPercent: ((1 - ndcY) / 2) * 100,
  };
}

/**
 * Computes the screen-Y percentage of the mathematical horizon (`y=0, z -> -infinity`)
 * for AV-01 verification (target: 33%–42%).
 */
export function computeHorizonScreenYPercent(camera: CameraRigConfig): number {
  const pitchRad = camera.pitchDownDeg * DEG_TO_RAD;
  const tanHalfFov = Math.tan((camera.fovYDeg * DEG_TO_RAD) / 2);
  const ndcY = Math.tan(pitchRad) / tanHalfFov;
  return ((1 - ndcY) / 2) * 100;
}

/**
 * Computes camera-space anchor positions for the standalone rod & vintage reel (no hand/arm):
 * - Lower cork butt rises cleanly from the bottom-right corner (well clear of the centered bottom button).
 * - Classic drum reel sits proudly in the lower-right quadrant (~78-82% X, ~74-78% Y).
 * - Tapered blank & line guides extend diagonally up-left toward upper center (~52-55% X, ~39-41% Y).
 */
export function computeRodCameraAnchors(camera: CameraRigConfig): RodCameraAnchors {
  const wideFactor = smoothstep(0.62, 1.25, camera.aspect);

  // Reel seat anchor: framed cleanly in bottom-right so burgundy sideplate, ivory spool & golden knob
  // sit balanced and stay 100% inside 360x800, 390x844, and 1440x900 with clean clearance from bottom button.
  const reelX = lerp(77.5, 78.0, wideFactor);
  const reelY = lerp(72.0, 72.5, wideFactor);
  const reelDepth = lerp(0.77, 0.66, wideFactor);

  // Rod tip rest position: taller upright diagonal stance matching reference pose (zero leftward slump).
  const tipX = lerp(52.5, 53.5, wideFactor);
  const tipY = lerp(28.5, 25.5, wideFactor);
  const tipDepth = lerp(2.1, 2.35, wideFactor);

  const reelMount = screenPercentToCameraSpace(
    reelX,
    reelY,
    reelDepth,
    camera.fovYDeg,
    camera.aspect,
  );
  const rodTipRest = screenPercentToCameraSpace(
    tipX,
    tipY,
    tipDepth,
    camera.fovYDeg,
    camera.aspect,
  );

  // Extend straight backward along the rod axis from reelMount toward the bottom-right corner
  const backDx = reelMount.x - rodTipRest.x;
  const backDy = reelMount.y - rodTipRest.y;
  const backDz = reelMount.z - rodTipRest.z;
  const backLen = Math.hypot(backDx, backDy, backDz) || 1;
  const buttBackDist = lerp(0.26, 0.3, wideFactor);

  const rodButtAnchor: Vec3Tuple = {
    x: reelMount.x + (backDx / backLen) * buttBackDist,
    y: reelMount.y + (backDy / backLen) * buttBackDist,
    z: reelMount.z + (backDz / backLen) * buttBackDist,
  };

  return {
    rodButtAnchor,
    reelMount,
    rodTipRest,
  };
}
