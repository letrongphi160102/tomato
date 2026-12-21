# TOMATO SCIENCE MUSEUM — TECHNICAL SPECIFICATION & AI AGENT RULES

**Feature:** Tomato Science Museum — Flagship Gallery: **Interactive 3D Human Evolution Archive**  
**Routes:** Museum Lobby `/science_museum` · Human Evolution Exhibit `/science_museum/human`  
**Host Application:** Existing `tomato` monorepo (Next.js 16 App Router, React 19, TypeScript 6 `strict`, Tailwind CSS v4, bilingual `vi`/`en` i18n, strict nonce-based CSP). **Not a standalone app.**  
**Aesthetic Direction:** **Living Cinematic Natural History Exhibition** — full-color multi-layer PBR dioramas, per-biome volumetric sky domes and lighting rigs, subtle living motion, frameless editorial typography, and poetic transitions.  
**Storytelling Arc:** Unbroken Cosmic Bookend — 5-Act 25-second Deep Space → Milky Way → Solar System → Earth & Moon → Cloud Descent into Cambrian Sea → 11 Living Evolutionary Dioramas (34 interactive hotspots) → Orbital Night-Earth Outro.  
**Platforms:** Desktop & Mobile browsers (100% responsive, adaptive DPR & post-processing tiering, touch gestures, automatic-only 2D Reading Mode fallback when WebGL is unavailable or lost).

**Companion Documents (`docs/museum/`):**

| Document | Language | Role |
| :--- | :--- | :--- |
| `TECHNICAL_SPEC_AND_AGENT_RULES.md` *(this file)* | English | Authoritative technical, rendering, shader, UX, security, and asset contract specification |
| `EVOLUTION_CONTENT_SCRIPT.md` | English framing + Bilingual VI/EN copy | Single source of truth for the 5-beat Cosmic Intro, 11 exhibits, 34 hotspots + `hoverTeaser` previews, Outro, Evolution Map, and UI glossary |
| `BLENDER_PBR_PIPELINE.md` | English | Zero-cost (`$0`) Blender 5.3 `bpy` + Cycles CPU PBR Bake + `NumPy` ORM + `MPFB2` + Meshopt asset production guide |

> **Precedence Rule:** `AGENTS.md` & `.agents/rules/*.md` > this Specification > `EVOLUTION_CONTENT_SCRIPT.md` > `BLENDER_PBR_PIPELINE.md`. The two approved product overrides in §2.4 remain in effect.

---

## 1. PRODUCT VISION & CREATIVE PILLARS

- **Full-Color Tactile PBR Craft:** Every specimen, creature, tool, fossil, glacier, cave painting, microchip, and biophilic city renders with authentic physically-based materials (`baseColor`, `normal`, `roughness`, `metalness`, `ao`, `emissive`) grounded by real soft shadows on sculpted, naturally textured terrain — never flat clay overrides or untextured white discs.
- **Cinematic Per-Biome Stage:** Each of the 11 evolutionary eras owns a distinct atmospheric 3D sky dome, depth-tinted fog, directional + hemisphere + rim lighting rig, and lightweight living environmental shaders (caustics, swaying grass/wheat/kelp, flickering campfire, blowing snow, aurora, torchlight, steam plumes, luminous circuits).
- **Subtle Living Motion:** Specimens breathe, swim, sway, or gently turn via glTF `THREE.AnimationMixer` clips paired with lightweight procedural secondary motion (fin undulation, fire flicker, orbiting telescope, rotating wind turbine). Motion honors `prefers-reduced-motion` immediately.
- **Uncluttered Gallery Chrome:** Keep **>= 85–88% of the viewport completely open** for the 3D artwork. Editorial typography floats directly in space with soft legibility feathering rather than heavy boxed cards.
- **Scientific Honesty & 0% Technical Jargon:** Every specimen represents a turning point on a branching evolutionary tree (never asserting direct linear ancestry). End-user copy stays 100% natural Vietnamese (`vi` default) and natural English (`en`) — zero technical jargon (`WebGL`, `Shader`, `FPS`, `GPU`, `DPR`, `Meshopt`, `DRACO`, `GLB`, `Three.js`, `Milestone`, raw `DOMException` strings).

---

## 2. INTEGRATION, DEPENDENCIES, ROUTING & SCOPED CSP

### 2.1 Zero Extra Runtime Dependencies
All rendering, post-processing, and decompression capabilities use modules shipped in `three@0.187.0` (`package.json` requires no external CDN decoders or extra postprocessing wrappers):
- **Self-Hosted Meshopt Decompression:** `three/examples/jsm/libs/meshopt_decoder.module.js` (embeds its ~18 KB WASM decoder inline; **zero network or CDN fetches**).
- **Selective HDR Post-Processing:** `three/examples/jsm/postprocessing/EffectComposer.js`, `RenderPass.js`, `UnrealBloomPass.js`, and `OutputPass.js`.
- **Build-Time Asset Tools (`devDependencies` only — never imported in `src/`):** `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`, `meshoptimizer`, `sharp`.
- **Dev-Only Camera Tuner:** `leva` (strictly dynamic `import('leva')` guarded by `process.env.NODE_ENV === 'development'`, `0 bytes` in production).

### 2.2 Scoped CSP Policy for Self-Hosted Meshopt & Embedded GLB Textures
Per `AGENTS.md` §3, `'wasm-unsafe-eval'` is permitted **only when strictly justified and narrowly scoped**, and `'unsafe-eval'` remains **strictly forbidden in production**:
- `SecurityHeadersContext` in `src/core/security/headers.ts` exposes `readonly allowWasm?: boolean;`.
- When `context.allowWasm === true`, `buildContentSecurityPolicy` appends `'wasm-unsafe-eval'` to `script-src` and `blob:` to `connect-src` (still enforcing `'self'`, `'nonce-<nonce>'`, `'strict-dynamic'`, zero `'unsafe-eval'` in production, and zero external CDN origins).
- In `src/proxy.ts`, `allowWasm: isScienceMuseumRoute(pathname)` returns `true` **exclusively** for `/science_museum` and `/science_museum/*`. All other routes omit `'wasm-unsafe-eval'` and `connect-src blob:`.
- Cross-boundary navigation entering or leaving `/science_museum/**` (`SeeMoreMenu`, `LoginForm`, `SilentSessionGate`, museum `Back to Tomato` links) MUST use full-document navigation (`<a href>` / `window.location.assign`) so the scoped CSP activates cleanly on entry and strict default CSP restores on exit.
- `tests/security/three-csp-runtime-guard.test.ts` permanently enforces:
  - `MeshoptDecoder` is imported **exclusively** inside `src/lib/science-museum/assets/load-museum-gltf.ts` from `three/examples/jsm/libs/meshopt_decoder.module.js`, and `useGLTF(path, false, false, extendLoader)` is invoked solely there (Draco `false`, external Meshopt CDN `false`).
  - `three/examples/jsm/postprocessing/*` is imported exclusively inside `src/components/science-museum/**`.
  - `DRACOLoader`, `KTX2Loader`, `Text3D`, `<Environment preset=...>`, `drei` `Text`/`Stats`/`Loader`, external CDN URLs, and `@gltf-transform/*`/`meshoptimizer` imports remain forbidden in `src/`.

### 2.3 Route Isolation & Auth Gate
- `src/app/(museum)/layout.tsx`: `export const dynamic = 'force-dynamic'`; mirrors `(dashboard)/layout.tsx` server auth gate (`resolveServerAuthState()`, `SilentSessionGate`, redirect to `/login?next=...`). Wraps children in `<div className="museum-root">`.
- `src/app/(museum)/museum.css`: strictly scoped under `.museum-root`. Never touch `src/app/globals.css`, `html`, or `body`.
- `src/proxy.ts`: `/science_museum` and `/science_museum/*` stay in `isProtectedAppRoute()`; `science-museum/` stays excluded from `config.matcher`.

### 2.4 Approved Product Overrides
1. Authenticated `(museum)` route group renders outside `(dashboard)` / `AppShell` (dropping live Realtime/chat/call state on entry) for an unobstructed full-screen 3D viewport, providing clear "Back to Tomato" navigation.
2. `SeeMoreMenu` ordering remains: Messages → Watch Together → Games → Diary → **Science Museum** → Settings → Sign out.

---

## 3. EXHIBITION UI, LOBBY & UX SPECIFICATION

### 3.1 Clean Exhibition Chrome Invariants
- **Lobby (`/science_museum`):** Fits header, flagship **Human Evolution** hero card (`stage-06-erectus.webp` poster + title + concise subtitle + `Vào phòng trưng bày ↗` CTA), and secondary "Coming soon" card cleanly above the fold at `1280×632`+. No extraneous era/count/discovery strips on the Lobby hero. Theme toggle lives exclusively on the Lobby with aligned target icon, label, `aria-label`, and tooltip.
- **Gallery TopNavBar (`/science_museum/human`):** Minimal left cluster (`← Về Tomato` · `Sảnh bảo tàng` · subtle chapter indicator) and compact right frosted dark-glass pill (`VI | EN` · Audio toggle · Evolution Map). **No** manual Reading Mode button, **no** `X/34` discovery counter pill, and **no** Light/Dark toggle inside the dark cinematic 3D gallery. Every icon-only control renders a localized tooltip + `aria-label`.
- **Automatic-Only 2D Reading Mode Fallback:** `ReadingModeView` (`src/components/science-museum/reading/reading-mode-view.tsx`) is reserved strictly for automatic resilience when WebGL is unavailable (`readingModeReason === 'unsupported'`) or context is lost (`readingModeReason === 'context-lost'`).
- **Cosmic Intro Actions:** Displays only `Bắt đầu hành trình` / `Begin the journey` and `Bỏ qua` / `Skip` (no Resume button).
- **Stage Watermark:** Clamped responsively (`clamp(3.25rem, 9.5vw, 9.5rem)`) so long words (`ANTHROPOCENE`, `NEANDERTHAL`) never clip past the viewport edge.
- **Scrollable Modals:** Containers marked `[data-museum-scrollable='true']` use dark subtle custom scrollbars matching `.museum-cinematic-hud`.

### 3.2 Editorial Frameless `TelemetryHUD`
Anchored at bottom-left (`bottom-7 left-7`, `max-w-[300px]` on desktop; compact single-strip summary on mobile) with zero opaque bounding box — crisp ivory typography over a feather-soft legibility scrim (`.museum-editorial-feather`):
1. Monospace eyebrow (`EVO-04 · 3,2 triệu năm trước`).
2. Display title + italic scientific name.
3. Single-line turning-point highlight (full multi-row telemetry lives inside the Dossier Modal).
4. Compact auto-width pill CTA (`Hồ sơ chi tiết ↗` / `Explore dossier ↗`).
- **Auto-Yield:** Smoothly fades out (`opacity-0 pointer-events-none`) whenever `phase === 'HOTSPOT_INSPECT'` or `phase === 'DOSSIER_INSPECT'`.

### 3.3 Full-Width Hotspot Callouts + Hover Teasers
- Accessible `44×44px` circular pin (`size-11`).
- Expanded hover/focus callout container uses `w-max min-w-[190px] max-w-[288px] whitespace-normal text-left pointer-events-none` (preventing single-word truncation), respects `data-align="left" | "right"` from `HotspotProjectionBridge`, and renders category micro-label + full title + concise 1–2 line bilingual `hoverTeaser`.
- Automatically hides the pin callout while that hotspot is actively open in `HOTSPOT_INSPECT`.

### 3.4 Scoped WCAG 2.1 AA Tokens (`src/app/(museum)/museum.css`)
All four token palettes — Daylight Museum (`.museum-root`), Nocturnal Vault (`.dark .museum-root`), Cosmic HUD (`.museum-cosmic-hud`), and Cinematic HUD (`.museum-cinematic-hud`) — enforce `>= 4.5:1` WCAG 2.1 AA text contrast verified permanently by `tests/unit/science-museum-release-gate.test.ts`.

---

## 4. PBR RENDERING, CINEMATIC BIOME LIGHTING & SELECTIVE BLOOM

### 4.1 Non-Destructive PBR Normalization (`pbr-diorama-material.ts`)
- Preserves all authored PBR textures (`map`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `vertexColors`) across `specimen_main`, `hotspot_*`, `habitat_ground`, and `habitat_props`.
- Enables soft shadow casting/receiving (`habitat_ground`: `castShadow = false, receiveShadow = true`; specimens & props: `castShadow = true, receiveShadow = true`), enforces `SRGBColorSpace` on color/emissive maps, and applies per-stage `envMapIntensity` for offline PMREM reflections.
- Avoids deprecated `new THREE.Clock()` usage; relies on R3F `delta` and `performance.now()`.

### 4.2 WebGL Renderer, `AgX` Tone Mapping & Selective HDR Bloom
- `<Canvas>` (`src/components/science-museum/scene/scene-root.tsx`): `shadows="percentage"` (`2048×2048` desktop / `1024×1024` mobile/degraded), `alpha: false`, `toneMapping: THREE.AgXToneMapping`, `toneMappingExposure: 1.06` (matching Blender 5.3 Cycles `AgX` Lookdev & posters 1:1), adaptive DPR (`[1, 2]` desktop / `[1, 1.5]` mobile), and offline `RoomEnvironment` PMREM IBL (`0` external HDRI requests).
- **Selective HDR Bloom (`cinematic-postprocessing.tsx`):** `EffectComposer` (half-float multisampled WebGL2 render target when supported) → `RenderPass` → `UnrealBloomPass` (per-stage `threshold ~1.00–1.12`, `strength ~0.30–0.55`, `radius ~0.48–0.58`) → `OutputPass`. Standard PBR albedo (`< 1.0`) never washes out; only HDR emissives (Sun corona, city night webs, Cambrian shimmer, Chicxulub meteor, campfire embers, glacial aurora, cavern torchlight, industrial furnace, microchip circuits, Strata-Weave ribbon) bloom softly. Auto-bypasses cleanly to direct native R3F rendering on `degraded`, `low` tier, mobile, or `reducedMotion`.

### 4.3 The 11 Cinematic Per-Biome Sky & Lighting Presets (`stages.ts`)
Each exhibit declares a `StageCinematicTheme` driving the procedural 3D `BiomeSkyDome` + 3-point/hemisphere/optional flickering accent point-light rig smoothly damped via `maath/easing`:

| Stage | Era / Mood | Sky Dome (Zenith → Horizon → Nadir) | Key Light | Rim / Accent Light |
| :--- | :--- | :--- | :--- | :--- |
| **01** | Cambrian Abyssal Shallows | `#041624` → `#0D3B4C` → `#04131C` | `#8BE0E8` (`2.1`) | Bio-teal `#38E8C6` (`1.2`) |
| **02** | Devonian Sunlit Marsh | `#10241A` → `#2F563B` → `#0C1A12` | `#FFE2A8` (`2.2`) | Marsh emerald `#6EE09A` (`0.9`) |
| **03** | Paleocene Impact Twilight | `#140B14` → `#4A2322` → `#120A0C` | `#FF8A54` (`1.9`) | Crimson `#FF5C38` + flickering meteor PointLight `#FF6418` |
| **04** | Pliocene Golden Savanna | `#141D30` → `#8C522B` → `#1F140D` | `#FFC985` (`2.6`) | Warm amber `#FF9E4A` (`1.15`) |
| **05** | Oldowan Rift Noon-Gold | `#1D2C3A` → `#8F6F49` → `#211A12` | `#FFF0CC` (`2.5`) | Warm ochre `#E8A860` (`0.9`) |
| **06** | Erectus Campfire Dusk | `#0A0F1D` → `#2A2029` → `#0E0A0A` | `#8CB4EB` (`1.08`) | Warm rim `#FF8E42` + flickering campfire PointLight `#FF7420` |
| **07** | Neanderthal Glacial Aurora | `#07111F` → `#1F3E58` → `#0C1924` | `#BFE4FF` (`2.0`) | Frost aurora `#6BF0D0` + cave hearth PointLight `#FF7830` |
| **08** | Sapiens Torchlit Cavern | `#0C090C` → `#2D1B14` → `#0A0706` | `#9AB2D4` (`0.92`) | Rim `#FFA052` + flickering cavern torch PointLight `#FF923C` |
| **09** | Fertile Crescent Harvest | `#18293A` → `#8C7847` → `#1E1B12` | `#FFE1A0` (`2.5`) | River gold `#E5BC68` (`0.95`) |
| **10** | Industrial Furnace Dusk | `#121418` → `#3C3530` → `#110E0D` | `#C4CCD4` (`1.55`) | Rim `#FF7430` + flickering firebox PointLight `#FF6E2B` |
| **11** | Anthropocene Nocturne | `#050C18` → `#132B44` → `#060B12` | `#D6EAFF` (`2.05`) | Cyber cyan `#38D8FF` + emerald PointLight `#7EE8C0` |

---

## 5. LIVING BIOME SHADERS, MOTION & COSMIC BOOKENDS

### 5.1 Living Biome Environment (`biome-environment.tsx`, `biome-shaders.ts`)
Lightweight (`<= 6` draw calls per stage), terrain-raycasted environmental effects anchored to `habitat_ground` while avoiding `specimen_main` and `hotspot_*` footprints: underwater caustics/sunbeams/kelp (01), marsh water ripples & reeds (02), Chicxulub plasma wake/embers (03), wind-rippled instanced savanna grass (04), canyon dust shimmer (05), volumetric campfire flames & rising embers (06), undulating Aurora Borealis & drifting snow (07), flickering cavern hearth light (08), swaying golden wheat & irrigated water (09), industrial steam plumes & furnace glow (10), and optical-fiber rim halo & biophilic starlight (11).

### 5.2 Continuous Living Motion (`diorama-animator.ts`)
Plays embedded glTF `THREE.AnimationMixer` clips when present and layers ref-driven procedural idle life (zero React re-renders): aquatic buoyancy/swimming undulation (01–02), subtle grounded breathing/sway with zero foot lift on hominins & mammals (03–11), JWST slow orbital tilt (11), and hub-centered wind turbine blade rotation on `anim_turbine_blades` (11). Immediately freezes cleanly under `prefers-reduced-motion`.

### 5.3 5-Act 25-Second Cosmic Intro & Orbital Night-Earth Outro (`cosmic-bookend.tsx`, `cosmic-scene-math.ts`)
- **Zero Camera Snap:** `INTRO_IDLE` rests at the exact Act-1 starting coordinate in deep intergalactic space, accelerating smoothly along a continuous `CatmullRomCurve3` trajectory when started (`INTRO_FLYTHROUGH_DURATION_SECONDS = 25.0`, `INTRO_BEAT_TIMESTAMPS = [0.0, 4.0, 8.5, 13.0, 17.5]`, `INTRO_OCEAN_SPLASH_TIME_SECONDS = 22.2`).
- **5 Continuous Acts:**
  1. `0.0s – 4.0s`: Deep intergalactic starfield & distant tilted spiral galaxies.
  2. `4.0s – 8.5s`: Gliding through the luminous volumetric 3D Milky Way dust arms.
  3. `8.5s – 13.0s`: Sweeping past the blazing granulated Sun, orbital rings, Saturn, Jupiter, and Mars.
  4. `13.0s – 17.5s`: Arcing past the cratered Moon toward sunlit NASA Blue Marble Earth (with ocean specular sheen, rotating 3D cloud shell, and Rayleigh atmosphere rim).
  5. `17.5s – 25.0s`: Atmospheric descent through layered clouds into the Cambrian ocean (`120` underwater bubbles after `22.2s`), segueing directly into Exhibit 01's Strata-Weave emergence.
- **Orbital Night-Earth Outro (`3.0s`):** Smooth ascent out of Stage 11 into high orbit over glowing NASA Black Marble Earth with selective HDR bloom on golden city webs.

### 5.4 Signature Transition — Strata-Weave (`3.2s` Dual-Slot Handoff)
- **Zero Placeholder Flash:** `StageDiorama` uses a dual-slot ping-pong handoff (`dual-slot-state.ts`) keeping Slot A mounted while Slot B decodes and warms GPU shaders, overlapping Act 0 outgoing mineral-dust dissolve (`0.45s`) with Slot B's 3-act Strata-Weave emergence (`3.2s`):
  1. **Act 1 (`0.00s → 1.15s`):** True-edge `THREE.EdgesGeometry` silhouette contours + rising strata rings.
  2. **Act 2 (`0.70s → 2.55s`):** Smooth 3D simplex-noise crystallization veil with luminous HDR frontier unveiling full authentic PBR surfaces.
  3. **Act 3 (`1.25s → 3.20s`):** Radial translucent ground wave waking the living biome shaders & animations, firing a subtle Web Audio harmonic chime, and restoring untouched steady-state PBR materials with complete disposal of transient transition overlays at `uReveal >= 1.0`.
- **`prefers-reduced-motion`:** Collapses to a calm `0.35s` cross-opacity transition.

---

## 6. GLB ASSET CONTRACT & PROCEDURAL WEB AUDIO

### 6.1 GLB & Static Asset Contract (`src/lib/science-museum/assets/glb-contract.ts`)

| Metric | Production Limit | Notes |
| :--- | :---: | :--- |
| Max `.glb` file size | **`6 MB`** | Meshopt-compressed PBR diorama (`public/science-museum/human/models/stage-XX-*.glb`) |
| Max triangles | **`120,000`** | Across `specimen_main`, `habitat_ground`, and all `hotspot_<id>` nodes |
| Max primitives (draw calls) | **`48`** (`36` mobile warn) | Multi-material PBR textures |
| Bounding box height | **`<= 2.4 m`** (`+0.05`) | Grounded at `\|minY\| <= 0.1 m` |
| Base diameter | **`<= 3.2 m`** (`+0.05`) | Natural sculpted biome terrain island |
| Allowed glTF Extensions | `KHR_mesh_quantization`, `EXT_meshopt_compression`, `EXT_texture_webp`, `KHR_texture_transform`, `KHR_materials_emissive_strength` | Self-hosted `MeshoptDecoder` from `three` (`0` CDN) |
| Forbidden glTF Extensions | `KHR_draco_mesh_compression`, `KHR_texture_basisu` | Enforced by `validateGlbContract` & `science-museum-release-gate.test.ts` |
| Max Poster `.webp` (`1600×900`) | **`220 KB`** | `public/science-museum/human/posters/stage-XX-*.webp` |
| Max Texture `.webp` | **`320 KB`** | `public/science-museum/human/textures/*.webp` |
| Required Node Names | `specimen_main`, `habitat_ground`, every `hotspot_<id>` | Optional `habitat_props`, `anim_*` (e.g., `anim_turbine_blades`), glTF `animations[]` |

### 6.2 100% Procedural Web Audio (`src/lib/science-museum/audio/`)
- Zero static `.mp3`/`.wav`/`.ogg` files in `public/science-museum/` (enforced permanently by `science-museum-release-gate.test.ts`).
- `museum-audio-engine.ts` + `soundscape-presets.ts` synthesize era-specific ambient soundscapes (`ocean-shallow`, `swamp`, `forest-recovery`, `savanna-wind`, `campfire-night`, `blizzard`, `cave-echo`, `river-village`, `industrial-hum`, `city-night`, `cosmic`) and the Strata-Weave crystalline harmonic chime cleanly with full `AudioContext` teardown on unmount.

---

## 7. AI AGENT RULES & FULL CI PARITY

Every agent working on the Science Museum **must** uphold these invariants:
1. **Plan-First Gate:** Inspect live code (`src/components/science-museum/`, `src/lib/science-museum/`, `scripts/science-museum/`) and present a concise plan for explicit user approval before modifying architecture, visuals, or assets.
2. **Next.js 16 & TypeScript 6 Strictness:** Honor `strict: true`, `noUncheckedIndexedAccess: true`, `noFallthroughCasesInSwitch: true`, `noImplicitOverride: true`.
3. **React #441 Client-Boundary Guard (`tests/security/m6-product-upgrade-security.test.ts`):** Never write `export function camelCaseName(...)` inside a `'use client'` file; keep hooks and pure helpers in non-`'use client'` `.ts` modules.
4. **CSP-Safe Zod v4 (`tests/security/zod-jitless-csp-guard.test.ts`):** Every `src/` file importing `{ z } from 'zod'` must place `import '@/core/validation/zod-config';` on an earlier line.
5. **Zero Per-Frame Allocations or React Re-renders:** Never call `setState` or allocate `new THREE.Vector3()` / `Color()` / `Matrix4()` inside `useFrame`.
6. **Complete GPU Disposal:** Dispose every created `BufferGeometry`, `Material`, `Texture`, `RenderTarget`, `EffectComposer`, `Pass`, and `AnimationMixer` cleanly on unmount or stage eviction.
7. **0% Technical Jargon & 100% `credits.json` Coverage:** Every user-facing string in `vi`/`en` must pass `i18n.test.ts` and `science-museum-release-gate.test.ts`, and every file under `public/science-museum/` must be listed in `public/science-museum/credits.json`.
8. **No Unprompted Git Operations:** Never run `git commit`, `git push`, `git tag`, or commit `.env.local` / `.museum-assets-raw/`.
9. **Full Repo-Wide CI Parity:**
   ```powershell
   npm run lint
   npm run format:check
   npm run typecheck
   npm test
   npm run build
   npm run museum:validate
   ```
