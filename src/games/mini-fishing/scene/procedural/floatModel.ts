import * as THREE from 'three';

export interface VietnameseFloatGeometries {
  readonly keel: THREE.BufferGeometry;
  readonly leadWeight: THREE.BufferGeometry;
  readonly belly: THREE.LatheGeometry;
  readonly collar: THREE.LatheGeometry;
  readonly antenna: THREE.LatheGeometry;
  readonly bandLower: THREE.CylinderGeometry;
  readonly bandUpper: THREE.CylinderGeometry;
  readonly accentBand: THREE.CylinderGeometry;
  readonly tipBead: THREE.SphereGeometry;
  readonly dispose: () => void;
}

/**
 * Builds the detailed Vietnamese elongated freshwater bobber (`phao thân dài`) scaled ~1.5x
 * with a bolder high-visibility vermilion-orange `#FF5A36` beacon antenna & tip bead so the
 * bobber is unmistakably the focal point at 4m across all 4 periods (`AV-02`, `AV-44`, Stage 5 #7).
 *
 * Local `y = 0` aligns with the calm waterline so the emerald belly sits naturally mostly
 * submerged while the vibrant striped `#FF5A36` antenna stands cleanly ~25 cm above water.
 */
export function createVietnameseFloatGeometries(): VietnameseFloatGeometries {
  // Slender submerged carbon keel (`y = -0.185 .. -0.045`)
  const keel = new THREE.CylinderGeometry(0.0054, 0.0033, 0.145, 10);

  // Brass lead balance bead & tie eye near keel bottom
  const leadWeight = new THREE.SphereGeometry(0.0094, 10, 8);

  // Smooth ~1.5x spindle-teardrop emerald belly seated nicely at waterline (`y = -0.056 .. +0.056`)
  const bellyProfile = [
    new THREE.Vector2(0.0054, -0.056),
    new THREE.Vector2(0.0185, -0.04),
    new THREE.Vector2(0.0325, -0.016),
    new THREE.Vector2(0.0355, 0.008),
    new THREE.Vector2(0.0295, 0.032),
    new THREE.Vector2(0.0185, 0.049),
    new THREE.Vector2(0.0138, 0.058),
  ];
  const belly = new THREE.LatheGeometry(bellyProfile, 18);

  // Warm cream-gold lacquered transition collar (`y = +0.054 .. +0.084`)
  const collarProfile = [
    new THREE.Vector2(0.0188, 0.052),
    new THREE.Vector2(0.0172, 0.068),
    new THREE.Vector2(0.0142, 0.084),
  ];
  const collar = new THREE.LatheGeometry(collarProfile, 16);

  // Bolder ~1.5x buoyant antenna (`y = +0.082 .. +0.252`) — unmistakable #FF5A36 focal point
  const antennaProfile = [
    new THREE.Vector2(0.0142, 0.082),
    new THREE.Vector2(0.0136, 0.138),
    new THREE.Vector2(0.0126, 0.198),
    new THREE.Vector2(0.0114, 0.252),
  ];
  const antenna = new THREE.LatheGeometry(antennaProfile, 14);

  // Crisp high-contrast ivory readability bands along the vermilion antenna
  const bandLower = new THREE.CylinderGeometry(0.0143, 0.0146, 0.024, 14);
  const bandUpper = new THREE.CylinderGeometry(0.0133, 0.0136, 0.023, 14);
  // Crisp dark-ink micro accent ring separating the vivid orange tip beacon from the upper stripe
  const accentBand = new THREE.CylinderGeometry(0.0127, 0.0129, 0.012, 14);

  // Bold rounded vermilion-orange beacon tip bead (`#FF5A36` day / glowing amber-coral night)
  const tipBead = new THREE.SphereGeometry(0.0155, 14, 10);

  return {
    keel,
    leadWeight,
    belly,
    collar,
    antenna,
    bandLower,
    bandUpper,
    accentBand,
    tipBead,
    dispose: () => {
      keel.dispose();
      leadWeight.dispose();
      belly.dispose();
      collar.dispose();
      antenna.dispose();
      bandLower.dispose();
      bandUpper.dispose();
      accentBand.dispose();
      tipBead.dispose();
    },
  };
}
