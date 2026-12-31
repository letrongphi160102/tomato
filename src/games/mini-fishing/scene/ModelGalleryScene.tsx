'use client';

import * as React from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

import { getSpeciesById, SPECIES_LIST, type Species } from '@/games/mini-fishing/config/species';
import { createVietnameseFloatGeometries } from '@/games/mini-fishing/scene/procedural/floatModel';
import { FishingRodAssembly } from '@/games/mini-fishing/scene/procedural/FishingRodRig';
import { ProceduralFishMesh } from '@/games/mini-fishing/scene/procedural/ProceduralFishMesh';
import { createLilyPadTexture } from '@/games/mini-fishing/scene/procedural/rodTextures';
import { createSoftToonGradientMap } from '@/games/mini-fishing/scene/procedural/toonMaterial';

type GalleryItemId = 'fish' | 'fish_grid' | 'rod' | 'float' | 'lily';

interface GalleryStageProps {
  readonly item: GalleryItemId;
  readonly selectedSpecies: Species;
  readonly yaw: number;
  readonly pitch: number;
  readonly zoom: number;
  readonly autoRotate: boolean;
  readonly bend: number;
  readonly spinReel: boolean;
  readonly swimTail: boolean;
}

function FloatShowcaseModel() {
  const resources = React.useMemo(() => {
    const geoms = createVietnameseFloatGeometries();
    const gradientMap = createSoftToonGradientMap();
    const tipOrangeMat = new THREE.MeshBasicMaterial({ color: '#FF5A36' });
    const stripeCreamMat = new THREE.MeshBasicMaterial({ color: '#FFF8EB' });
    const collarGoldMat = new THREE.MeshToonMaterial({ color: '#E8C57B', gradientMap });
    const bellyMat = new THREE.MeshToonMaterial({ color: '#246A5B', gradientMap });
    const keelMat = new THREE.MeshToonMaterial({ color: '#222F36', gradientMap });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#D9B15E',
      metalness: 0.65,
      roughness: 0.3,
    });
    return {
      geoms,
      gradientMap,
      tipOrangeMat,
      stripeCreamMat,
      collarGoldMat,
      bellyMat,
      keelMat,
      brassMat,
    };
  }, []);

  React.useEffect(() => {
    return () => {
      resources.geoms.dispose();
      resources.gradientMap.dispose();
      resources.tipOrangeMat.dispose();
      resources.stripeCreamMat.dispose();
      resources.collarGoldMat.dispose();
      resources.bellyMat.dispose();
      resources.keelMat.dispose();
      resources.brassMat.dispose();
    };
  }, [resources]);

  return (
    <group scale={[2.05, 2.05, 2.05]} position={[0, -0.06, 0]}>
      <mesh
        position={[0, -0.116, 0]}
        geometry={resources.geoms.keel}
        material={resources.keelMat}
      />
      <mesh
        position={[0, -0.158, 0]}
        geometry={resources.geoms.leadWeight}
        material={resources.brassMat}
      />
      <mesh geometry={resources.geoms.belly} material={resources.bellyMat} />
      <mesh geometry={resources.geoms.collar} material={resources.collarGoldMat} />
      <mesh geometry={resources.geoms.antenna} material={resources.tipOrangeMat} />
      <mesh
        position={[0, 0.128, 0]}
        geometry={resources.geoms.bandLower}
        material={resources.stripeCreamMat}
      />
      <mesh
        position={[0, 0.186, 0]}
        geometry={resources.geoms.bandUpper}
        material={resources.stripeCreamMat}
      />
      <mesh
        position={[0, 0.214, 0]}
        geometry={resources.geoms.accentBand}
        material={resources.keelMat}
      />
      <mesh
        position={[0, 0.256, 0]}
        geometry={resources.geoms.tipBead}
        material={resources.tipOrangeMat}
      />
    </group>
  );
}

function LilyShowcaseModel() {
  const resources = React.useMemo(() => {
    const gradientMap = createSoftToonGradientMap();
    const padTex = createLilyPadTexture();
    const padMat = new THREE.MeshToonMaterial({
      map: padTex,
      color: '#EAF7DE',
      gradientMap,
      side: THREE.DoubleSide,
    });
    const outerPetalMat = new THREE.MeshToonMaterial({ color: '#F39DB5', gradientMap });
    const innerPetalMat = new THREE.MeshToonMaterial({ color: '#FDE0E8', gradientMap });
    const stamenMat = new THREE.MeshToonMaterial({ color: '#F7CE5B', gradientMap });
    return { gradientMap, padTex, padMat, outerPetalMat, innerPetalMat, stamenMat };
  }, []);

  React.useEffect(() => {
    return () => {
      resources.gradientMap.dispose();
      resources.padTex.dispose();
      resources.padMat.dispose();
      resources.outerPetalMat.dispose();
      resources.innerPetalMat.dispose();
      resources.stamenMat.dispose();
    };
  }, [resources]);

  return (
    <group scale={[1.85, 1.85, 1.85]} position={[0, 0.04, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={resources.padMat}>
        <circleGeometry args={[0.24, 26, 0.22, Math.PI * 1.88]} />
      </mesh>
      <group position={[0.02, 0.015, 0]}>
        {Array.from({ length: 8 }, (_, i) => {
          const angle = (i / 8) * Math.PI * 2;
          return (
            <group key={`outer-${i}`} rotation={[0, angle, 0]}>
              <mesh
                position={[0, 0.022, 0.036]}
                rotation={[0.92, 0, 0]}
                scale={[0.55, 1.3, 0.25]}
                material={resources.outerPetalMat}
              >
                <sphereGeometry args={[0.032, 10, 8]} />
              </mesh>
            </group>
          );
        })}
        {Array.from({ length: 6 }, (_, i) => {
          const angle = (i / 6) * Math.PI * 2 + 0.3;
          return (
            <group key={`inner-${i}`} rotation={[0, angle, 0]}>
              <mesh
                position={[0, 0.032, 0.02]}
                rotation={[0.52, 0, 0]}
                scale={[0.48, 1.15, 0.24]}
                material={resources.innerPetalMat}
              >
                <sphereGeometry args={[0.026, 10, 8]} />
              </mesh>
            </group>
          );
        })}
        <mesh position={[0, 0.026, 0]} material={resources.stamenMat}>
          <sphereGeometry args={[0.018, 10, 8]} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Horizontal encyclopedia orientation for individual fish inspection:
 * Snout points right (+X), dorsal fin points UP (+Y), broad lateral flank faces viewer (+Z).
 */
function HorizontalFishMount({
  species,
  tailPivotRef,
  scale = 1.45,
}: {
  readonly species: Species;
  readonly tailPivotRef?: React.RefObject<THREE.Group | null>;
  readonly scale?: number;
}) {
  // Original fish space: snout at (0, 0, 0), tail at (0, -1, 0), dorsal = -X, belly = +X, flank = +Z.
  // Rotating Z by -Math.PI/2 maps:
  //   -Y (toward tail) -> -X (left), +Y (snout) -> +X (right)
  //   -X (dorsal) -> +Y (UP!), +X (belly) -> -Y (DOWN!)
  //   +Z (near flank) -> +Z (facing camera!)
  // Offset x = +0.5 * scale so the fish body [-0.5..+0.5] centers cleanly at origin!
  return (
    <group
      position={[0.48 * scale, 0.02, 0]}
      rotation={[0, 0, -Math.PI / 2]}
      scale={[scale, scale, scale]}
    >
      <ProceduralFishMesh species={species} tailPivotRef={tailPivotRef} />
    </group>
  );
}

function AllTenSpeciesWall() {
  // 2 rows x 5 columns clean studio wall centered symmetrically so all 10 species have balanced margins
  return (
    <group position={[-0.14, 0.06, 0]}>
      {SPECIES_LIST.map((sp, idx) => {
        const row = Math.floor(idx / 5);
        const col = idx % 5;
        const x = (col - 2) * 1.14;
        const y = row === 0 ? 0.45 : -0.45;
        return (
          <group key={sp.id} position={[x, y, 0]} rotation={[0.04, -0.16, 0]}>
            <HorizontalFishMount species={sp} scale={0.9} />
          </group>
        );
      })}
    </group>
  );
}

function GalleryTurntable({
  item,
  selectedSpecies,
  yaw,
  pitch,
  zoom,
  autoRotate,
  bend,
  spinReel,
  swimTail,
}: GalleryStageProps) {
  const stageRef = React.useRef<THREE.Group | null>(null);
  const crankRef = React.useRef<THREE.Group | null>(null);
  const spoolRef = React.useRef<THREE.Mesh | null>(null);
  const fishTailRef = React.useRef<THREE.Group | null>(null);
  const spinRef = React.useRef(0);
  const swimClockRef = React.useRef(0);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.25);
    if (stageRef.current && autoRotate && item !== 'fish_grid') {
      stageRef.current.rotation.y += dt * 0.45;
    }
    if (spinReel && item === 'rod') {
      spinRef.current += dt * 5.2;
      if (crankRef.current) {
        crankRef.current.rotation.x = spinRef.current;
      }
      if (spoolRef.current) {
        spoolRef.current.rotation.x = spinRef.current * 2.1;
      }
    }
    if (item === 'fish' && fishTailRef.current) {
      if (swimTail) {
        swimClockRef.current += dt;
        fishTailRef.current.rotation.x = Math.sin(swimClockRef.current * 6.5) * 0.24;
      } else {
        fishTailRef.current.rotation.x = 0;
      }
    }

    if (item === 'fish_grid') {
      const dist = 4.9 / zoom;
      state.camera.position.set(
        Math.sin(yaw * 0.35) * dist,
        Math.sin(pitch * 0.35) * dist + 0.08,
        Math.cos(yaw * 0.35) * dist,
      );
      state.camera.lookAt(0, 0.05, 0);
      return;
    }

    const baseDist = item === 'fish' ? 1.85 : item === 'rod' ? 1.75 : item === 'float' ? 1.48 : 1.5;
    const dist = baseDist / zoom;
    const cx = Math.sin(yaw) * Math.cos(pitch) * dist;
    const cy = Math.sin(pitch) * dist + 0.1;
    const cz = Math.cos(yaw) * Math.cos(pitch) * dist;
    state.camera.position.set(cx, cy, cz);
    state.camera.lookAt(0, 0.04, 0);
  });

  return (
    <>
      <color attach="background" args={['#214456']} />
      <hemisphereLight args={['#EEF7FF', '#6D8576', 1.2]} />
      <directionalLight position={[4, 6, 5]} intensity={1.6} color="#FFF4DF" />
      <directionalLight position={[-4, 3, -3]} intensity={0.9} color="#B4E4FF" />

      {item !== 'fish_grid' ? (
        <mesh position={[0, -0.48, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.15, 36]} />
          <meshStandardMaterial color="#2C566A" roughness={0.85} metalness={0.05} />
        </mesh>
      ) : null}

      <group ref={stageRef}>
        {item === 'fish' ? (
          <HorizontalFishMount
            key={selectedSpecies.id}
            species={selectedSpecies}
            tailPivotRef={fishTailRef}
            scale={1.38}
          />
        ) : null}

        {item === 'fish_grid' ? <AllTenSpeciesWall /> : null}

        {item === 'rod' ? (
          <group
            position={[-0.44, -0.14, 0]}
            rotation={[0.14, 0.2, -1.16]}
            scale={[0.92, 0.92, 0.92]}
          >
            <FishingRodAssembly
              blankLength={1.25}
              buttLength={0.3}
              galleryBend={bend}
              crankGroupRef={crankRef}
              spoolMeshRef={spoolRef}
            />
          </group>
        ) : null}

        {item === 'float' ? <FloatShowcaseModel /> : null}
        {item === 'lily' ? <LilyShowcaseModel /> : null}
      </group>
    </>
  );
}

export interface ModelGallerySceneProps {
  readonly onReady: () => void;
  readonly backHref: string;
  readonly initialSpeciesId?: string | null;
}

/**
 * Dev/Preview model inspection studio (`mf_gallery=1`, `AV-44`):
 * Inspects all 10 Vietnamese freshwater species (individual turntable + 2×5 comparison wall)
 * alongside the procedural Rod+Reel, Vietnamese Float, and Water Lily.
 */
export function ModelGalleryScene({ onReady, backHref, initialSpeciesId }: ModelGallerySceneProps) {
  const initialMode: GalleryItemId = initialSpeciesId === 'all_fish' ? 'fish_grid' : 'fish';
  const initialSpecies =
    (initialSpeciesId && initialSpeciesId !== 'all_fish'
      ? getSpeciesById(initialSpeciesId)
      : undefined) ?? SPECIES_LIST[0]!;

  const [item, setItem] = React.useState<GalleryItemId>(initialMode);
  const [selectedSpeciesId, setSelectedSpeciesId] = React.useState<string>(initialSpecies.id);
  const [yaw, setYaw] = React.useState(initialMode === 'fish_grid' ? 0 : -0.24);
  const [pitch, setPitch] = React.useState(initialMode === 'fish_grid' ? 0 : 0.12);
  const [zoom, setZoom] = React.useState(1.0);
  const [autoRotate, setAutoRotate] = React.useState(false);
  const [bend, setBend] = React.useState(0.14);
  const [spinReel, setSpinReel] = React.useState(true);
  const [swimTail, setSwimTail] = React.useState(true);
  const dragRef = React.useRef<{ x: number; y: number } | null>(null);

  const selectedSpecies = getSpeciesById(selectedSpeciesId) ?? SPECIES_LIST[0]!;

  React.useEffect(() => {
    onReady();
  }, [onReady]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) {
      return;
    }
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { x: e.clientX, y: e.clientY };
    setYaw((prev) => prev - dx * 0.008);
    setPitch((prev) => Math.max(-0.9, Math.min(1.15, prev + dy * 0.006)));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    setZoom((prev) => Math.max(0.55, Math.min(2.6, prev - e.deltaY * 0.001)));
  };

  const preset =
    selectedSpecies.visual.type === 'procedural' ? selectedSpecies.visual.preset : null;

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#1A3442]"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onWheel={handleWheel}
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ fov: 44, near: 0.03, far: 40, position: [0, 0.2, 2.2] }}
        gl={{
          antialias: true,
          toneMapping: THREE.NeutralToneMapping,
          toneMappingExposure: 1.0,
        }}
      >
        <GalleryTurntable
          item={item}
          selectedSpecies={selectedSpecies}
          yaw={yaw}
          pitch={pitch}
          zoom={zoom}
          autoRotate={autoRotate}
          bend={bend}
          spinReel={spinReel}
          swimTail={swimTail}
        />
      </Canvas>

      {/* Top navigation & category selector */}
      <div className="mf-safe-top mf-safe-x pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2">
        <a
          href={backHref}
          className="pointer-events-auto inline-flex h-9 items-center rounded-full bg-[#0e2430]/85 px-3.5 text-xs font-medium text-[#f3f7f4] backdrop-blur-md"
        >
          ← Quay lại
        </a>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full bg-[#0e2430]/85 p-1 backdrop-blur-md">
          {(
            [
              ['fish', '10 loài cá'],
              ['fish_grid', 'Lưới 10 loài'],
              ['rod', 'Cần & Máy'],
              ['float', 'Phao VN'],
              ['lily', 'Hoa súng'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-mf-gallery-tab={id}
              onClick={() => {
                setItem(id);
                setYaw(id === 'fish_grid' ? 0 : id === 'rod' ? 0.55 : id === 'fish' ? -0.24 : 0.4);
                setPitch(id === 'lily' ? 0.55 : id === 'fish_grid' ? 0 : 0.14);
                setZoom(id === 'rod' ? 1.1 : 1.0);
              }}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                item === id ? 'bg-[#d9b26f] text-[#16394a]' : 'text-[#f3f7f4]/85 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Labels overlay for 2x5 all-species grid */}
      {item === 'fish_grid' ? (
        <div className="pointer-events-none absolute inset-x-4 top-16 z-10 flex justify-center">
          <div className="rounded-full bg-[#0e2430]/80 px-4 py-1 text-xs font-semibold text-[#f3f7f4] backdrop-blur-md">
            Hàng trên: Cá rô phi · Cá rô đồng · Cá diếc · Cá sặc rằn · Cá trê vàng &nbsp;|&nbsp;
            Hàng dưới: Cá chép · Tôm càng xanh · Cá lóc · Cá thát lát · Cá bống tượng
          </div>
        </div>
      ) : null}

      {/* Species info badge when inspecting an individual fish */}
      {item === 'fish' ? (
        <div className="pointer-events-none absolute left-4 top-16 z-10 max-w-xs rounded-2xl border border-white/15 bg-[#0e2430]/82 px-3.5 py-2.5 text-xs text-[#f3f7f4] backdrop-blur-md">
          <div className="text-sm font-bold text-[#f4d898]">
            {selectedSpecies.name.vi}{' '}
            <span className="font-normal text-white/75">/ {selectedSpecies.name.en}</span>
          </div>
          <div className="italic text-white/65">{selectedSpecies.scientificName}</div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-white/85">
            <span>
              {selectedSpecies.lengthCm[0]}–{selectedSpecies.lengthCm[1]} cm
            </span>
            <span>
              {selectedSpecies.weightG[0]}–{selectedSpecies.weightG[1]} g
            </span>
            {preset ? (
              <span>
                {preset.shape} / {preset.tail}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Bottom inspection controls + 10-species pill selector */}
      <div className="mf-safe-bottom mf-safe-x pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2">
        {item === 'fish' ? (
          <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl bg-[#0e2430]/85 p-1.5 backdrop-blur-md">
            {SPECIES_LIST.map((sp) => (
              <button
                key={sp.id}
                type="button"
                data-mf-gallery-species={sp.id}
                onClick={() => {
                  setSelectedSpeciesId(sp.id);
                  setYaw(-0.24);
                  setPitch(0.12);
                }}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  selectedSpecies.id === sp.id
                    ? 'bg-[#d9b26f] text-[#16394a]'
                    : 'text-[#f3f7f4]/85 hover:bg-white/10'
                }`}
              >
                {sp.name.vi}
              </button>
            ))}
          </div>
        ) : null}

        <div className="pointer-events-auto flex flex-wrap items-center gap-4 rounded-2xl bg-[#0e2430]/85 px-4 py-2.5 text-xs text-[#f3f7f4] backdrop-blur-md">
          {item !== 'fish_grid' ? (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={autoRotate}
                onChange={(e) => setAutoRotate(e.target.checked)}
              />
              <span>Xoay tự động</span>
            </label>
          ) : null}

          {item === 'fish' ? (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={swimTail}
                onChange={(e) => setSwimTail(e.target.checked)}
              />
              <span>Vẫy đuôi</span>
            </label>
          ) : null}

          {item === 'rod' ? (
            <>
              <label className="flex items-center gap-2">
                <span>Độ cong cần ({bend.toFixed(2)})</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={bend}
                  onChange={(e) => setBend(Number(e.target.value))}
                />
              </label>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={spinReel}
                  onChange={(e) => setSpinReel(e.target.checked)}
                />
                <span>Quay máy câu</span>
              </label>
            </>
          ) : null}

          <label className="flex items-center gap-2">
            <span>Thu phóng</span>
            <input
              type="range"
              min={0.6}
              max={2.4}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
