# TOMATO SCIENCE MUSEUM — ZERO-COST BLENDER 5.3 PBR & ASSET PIPELINE

**Purpose:** Zero-cost (`$0`) production playbook for authoring, baking, optimizing, and validating all **11 full-color PBR dioramas** (`public/science-museum/human/models/stage-XX-*.glb`) and **11 cinematic `AgX` `1600×900` posters** (`public/science-museum/human/posters/stage-XX-*.webp`) using **Blender 5.3 (`bpy`) + Cycles CPU + built-in `NumPy` ORM packing + `MPFB2` + Meshopt**, without any paid 3D generation services.

**Companion Spec:** `docs/museum/TECHNICAL_SPEC_AND_AGENT_RULES.md` (§4, §5, §6)

---

## 1. Three-Tier Zero-Cost Hybrid Asset Strategy (`$0`)

Every diorama across the 11 stages (`11 habitat_ground` + `11 specimen_main` + `34 hotspot_<id>`) combines three zero-cost tiers:

### Tier 1 — Verified CC0 / Public Domain Scans (`.museum-assets-raw/02-downloaded-cc0/`)
Four authentic museum/NASA 3D scans are imported directly with stray geometry cleaned, PBR textures preserved, and exact attribution recorded in `public/science-museum/credits.json`:
1. **Stage 03 `hotspot_dinosaur`:** Smithsonian Nation's *Tyrannosaurus rex* (`USNM PAL 555000`, `CC0-1.0`) — weathered fossil embedded in K-Pg ash bed alongside fern shoots.
2. **Stage 06 `hotspot_acheulean_handaxe`:** Smithsonian Acheulean Handaxe (`CC0-1.0`).
3. **Stage 09 `hotspot_cuneiform_tablet`:** Smithsonian Mesopotamian Cuneiform Tablet (`CC0-1.0`).
4. **Stage 11 `hotspot_rocket_telescope`:** NASA James Webb Space Telescope (`PUBLIC-DOMAIN`) — stray detached artifact cleaned while preserving the 18 gold hexagonal mirrors and layered sunshield.

> **Manual Override Priority:** Dropping any custom `.glb` matching a contract node name (e.g., `specimen_main.glb`, `hotspot_campfire.glb`) into `.museum-assets-raw/pbr-staging/<stageId>/` automatically overrides the procedural/MPFB mesh during assembly while preserving its PBR textures and raycast grounding.

### Tier 2 — Blender 5.3 `bpy` Hard-Surface, Terrain & Environmental Props
All 11 sculpted natural `habitat_ground` islands and all geological, architectural, botanical, tool, fossil, and cultural `hotspot_<id>` nodes (`microbial_mat`, `burgess_shale`, `archaeopteris_forest`, `meteor`, `burrow`, `savanna`, `laetoli_footprints`, `oldowan_tools`, `bone_marrow`, `campfire`, `out_of_africa`, `glacier`, `levallois_spear`, `cave_shelter`, `cave_art`, `bone_flute`, `hide_tent`, `mudbrick_house`, `wheat_field`, `steam_engine`, `smokestack`, `press_and_light`, `microchip`, `green_city` with child rotor node `anim_turbine_blades`) are built procedurally in Blender 5.3 and Cycles-baked to glTF 2.0 PBR maps.

### Tier 3 — Organic Heroes (Hominins & Prehistoric Wildlife, Zero Clay Mannequins)
- **8 Bipedal Hominins (`stage-04-lucy` → `stage-11-digital`, via `mpfb_lib.py`):** Generated with the free open-source **MPFB2** (MakeHuman for Blender 2) extension, morphed per species/era (stature, limb proportions, cranial vault, brow ridge, posture), posed naturally, fitted with period hair/hides/clothing/tools, shaded with multi-layer skin/fabric/fur PBR shaders, and Cycles-baked to glTF 2.0.
- **Prehistoric & Living Fauna (`creature_lib.py`, `wildlife_lib.py`):** *Pikaia*, *Anomalocaris*, *Tiktaalik*, *Dunkleosteus*, *Purgatorius*, *Dinofelis*, *Pachycrocuta* giant hyena, shaggy full-flesh Woolly Mammoth (`stage-07`), and domesticated Neolithic sheep (`stage-09`) crafted with multi-part anatomical Sub-D geometry, sculpted displacement, and Cycles-baked scale/chitin/fur PBR textures.

---

## 2. Five Locked Blender 5.3 Graphics & Baking Standards

1. **Three-Tier Geometry & Zero 90° Razor Edges:** Hard-surface meshes apply `BEVEL` (`2–3` segments, `clamp_overlap=True`) + Blender 5.x `shade_smooth_by_angle` + `WEIGHTED_NORMAL`; all Transforms applied; outward-facing normals; raycast grounding (`z = hit_z - 0.005`) onto `habitat_ground` while preserving local hub pivots on `anim_*` nodes (such as Stage 11 `anim_turbine_blades`).
2. **Blender 5.3 API Safety & Multi-Layer Shaders:** Never use removed APIs (`ShaderNodeTexMusgrave`, `mesh.use_auto_smooth`, Blender 3.x Principled BSDF socket names). Every procedural shader blends `>= 2–3` tonal layers (`Noise` + `Voronoi` + `ColorRamp`) with `Ambient Occlusion` cavity darkening, `Geometry.Pointiness` edge wear, textured `Roughness`, and `Coat Weight` for wet/mineral/glazed surfaces.
3. **Cycles CPU Bake to 3 glTF 2.0 Maps + Built-In `NumPy` ORM Packing (`bake_lib.py`):**
   - Clean non-overlapping `Smart UV Project` (`island_margin >= 0.02`).
   - Cycles CPU + `OPENIMAGEDENOISE` at `1024×1024`, `24–32` samples, `margin = 8px`:
     - `albedo.png` (`sRGB`): Pure unlit Base Color (zero baked directional shadows).
     - `normal.png` (`Non-Color`): Tangent Space OpenGL `+Y` (`POS_X`, `POS_Y`, `POS_Z`).
     - `orm.png` (`Non-Color`): Packed via Blender's built-in `numpy` (`R=AO`, `G=Roughness`, `B=Metallic` — zero `Pillow` dependency).
     - `emissive.png` (`sRGB`, optional): Normalized HDR emissive map paired with `KHR_materials_emissive_strength` for Selective HDR Bloom elements.
   - Rebuilds a pristine glTF 2.0 material (`Principled BSDF` + `glTF Material Output` `Occlusion`) before exporting `.raw.glb`.
4. **Two-Pass Visual QA Gate (`assemble_stage.py`):**
   - `--pass clay`: Neutral grey clay preview (`800×450`, `16` samples + OIDN) to verify silhouette, proportions, and grounding.
   - `--pass lookdev`: Cycles `AgX` (`AgX - Medium High Contrast`) preview (`960×540`, `24` samples) under era-matched lighting matching Three.js `StageCinematicTheme` + `THREE.AgXToneMapping`.
   - `--pass final`: Exports `.raw.glb`, saves `.blend`, writes node Y-up bounding-box `.report.json`, and renders the `1600×900` Cycles `AgX` poster.
5. **CPU Caching & Performance Hygiene:** Baked maps are SHA-256 cached per asset under `.museum-assets-raw/pbr-staging/baked/<stageId>/<assetName>/` so layout/lighting/camera iterations skip re-baking unless `--force-rebake` is passed.

---

## 3. Script Architecture (`scripts/science-museum/`)

```text
scripts/science-museum/
├── optimize-glb.mjs          # Meshopt (level=medium) + WebP (lossless data maps) + glb-contract gate
├── prepare-poster.mjs        # Sharp 1600x900 WebP poster encoder (auto-steps quality <= 220 KB)
├── validate-glb.mjs          # Full repo validator: 11 GLBs, 11 posters, 5 textures, 100% credits.json
├── _ts-loader.mjs            # ESM TypeScript loader for shared src/lib/science-museum contracts
└── blender/
    ├── assemble_stage.py     # Unified CLI orchestrator (--stage / --stages / --all, --pass clay|lookdev|final)
    ├── pbr_lib.py            # Blender 5.3 geometry, bevel/normals, terrain island sculpting, CC0 import, raycast grounding
    ├── bake_lib.py           # Cycles CPU bake, NumPy ORM packer, SHA-256 bake cache, glTF 2.0 material builder
    ├── mpfb_lib.py           # MPFB2 hominin morphing, posing, period hair/clothing & baking
    ├── creature_lib.py       # Prehistoric aquatic & early mammal sculpting (Stages 01–03)
    ├── wildlife_lib.py       # Megafauna & fauna sculpting (Dinofelis, giant hyena, Woolly Mammoth, sheep)
    ├── chapter3_lib.py       # Procedural Lascaux cave-art canvas, architecture & industrial/modern props
    └── stage_01_pikaia.py .. stage_11_digital.py  # 11 modular exhibit builders
```

---

## 4. End-to-End CLI Commands

> **Important:** Run Blender **without** `--factory-startup` so user-installed `MPFB2` stays loaded!

```powershell
# 1. Pass 1 — Fast Clay QA (silhouette, scale & raycast grounding)
blender -b --python scripts/science-museum/blender/assemble_stage.py -- --stage stage-06-erectus --pass clay

# 2. Pass 2 — Cycles AgX Lookdev & PBR Bake QA (reuses cache unless --force-rebake is passed)
blender -b --python scripts/science-museum/blender/assemble_stage.py -- --stage stage-06-erectus --pass lookdev

# 3. Final Export (.raw.glb + 1600x900 Cycles AgX .png poster + .blend + Y-up .report.json)
blender -b --python scripts/science-museum/blender/assemble_stage.py -- --stage stage-06-erectus --pass final

# 4. Optimize GLB (Meshopt + lossless WebP data maps + contract validation)
#    Add `--data-tex-near-lossless` only on heavy stages if needed to fit <= 6 MB
npm run museum:optimize -- --in .museum-assets-raw/pbr-staging/assembled/stage-06-erectus.raw.glb --out public/science-museum/human/models/stage-06-erectus.glb --meshopt --specimen-tex 1024 --other-tex 1024 --stage stage-06-erectus

# 5. Prepare 1600x900 WebP Poster (<= 220 KB)
npm run museum:prepare-poster -- --in .museum-assets-raw/pbr-staging/posters/stage-06-erectus.png --out public/science-museum/human/posters/stage-06-erectus.webp

# 6. Validate All Assets & Credits Manifest (100% offline)
npm run museum:validate
```

### `public/science-museum/credits.json` License Enum (`credits-schema.ts`)
Every `.glb` and `.webp` under `public/science-museum/` must be registered in `public/science-museum/credits.json` with one of the exact Zod enum values:
- `'CC0-1.0'` (Smithsonian scans, Poly Haven textures, CC0 meshes)
- `'CC-BY-4.0'` (requires a valid `https://` `sourceUrl`)
- `'PUBLIC-DOMAIN'` (NASA JWST & NASA Blue/Black Marble textures)
- `'OWN-WORK'` (original Blender 5.3 sculpted & Cycles-baked dioramas/posters)
- `'AI-GENERATED'` (if a manual AI-generated override is supplied)
