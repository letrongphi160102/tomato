# TOMATO — Engineering Handover Report (`summary_report_0`)

- **Session Window:** `2026-12-02` – `2026-12-03` (`Asia/Ho_Chi_Minh`)
- **Repository / Branch:** `c:\tomato` (`origin/main`)
- **Platform Stack:** Next.js `16.4.6` (App Router + Turbopack), React `19.3.1`, TypeScript `6.0.2` (`strict: true`), Node.js `24.x`, PixiJS `^8.23.0` (WebGL2 + GLSL ES 3.0 + `pixi.js/unsafe-eval`), Web Audio API, PostgreSQL 16 + Drizzle ORM + RLS (`NOBYPASSRLS`), Redis (Upstash REST / `ioredis`), Zod `4.6.7` (`jitless`), Tailwind CSS `4.3.5`, Vitest `5.1.1`
- **Session Deliverables:** `1` squashed feature commit (`800e534`) pushed to `origin/main` (**76 files changed, +17,819 / -253 lines**) delivering the complete **Flappy Orbs** WebGL2 arcade game (`/games/flappy-orbs`) with 11 custom biomes, 10 procedural SDF orb skins, deterministic 120Hz anti-cheat replay, PostgreSQL 16 RLS migration `0014`, and global leaderboard; followed by a **9-part polish & UX upgrade** (Login viewport fit, Games Hub card alignment & title centering, Flappy Orbs start-screen freeze & copy cleanup, Flappy Orbs + Sudoku leaderboard cleanup, Ocean & Flower Field visual overhaul + 44-archetype grounding audit, 11 custom-sculpted dynamic obstacles, orb shader square-frame removal, procedural 11-map preview thumbnails, and a reusable **6-digit split OTP / Message PIN** input with hide-until-sent gating across auth, security settings, `/messages`, and the floating messages window).

---

## 1. Executive Summary & Commit Ledger

All changes delivered in this session passed full automated quality gates (`prettier`, `typecheck`, `eslint`, `62/62` unit & security suites / `336` tests, live PostgreSQL 16 `NOBYPASSRLS` integration suites for Flappy Orbs and Sudoku, `drizzle-kit check`, Next.js 16 Turbopack `npm run build`, and `npm audit --audit-level=high`) plus live **production-mode** (`npm run start`, strict CSP without `'unsafe-eval'`) Chrome DevTools + WebGL2 verification across desktop and mobile viewports before pushing cleanly to `origin/main`.

| Commit    | Date       | Scope              | Summary                                                                                                                                                                                                                                                                                                                                                                                   |
| :-------- | :--------- | :----------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `800e534` | 2026-12-03 | `feat(games,auth)` | Built **Flappy Orbs** (`/games/flappy-orbs`) end-to-end (PixiJS v8 WebGL2 engine, 11 biomes, 10 SDF orb skins, 120Hz deterministic replay anti-cheat, migration `0014` + RLS, leaderboard, Web Audio synth, Games Hub artwork updates) plus all 9 follow-up UI/graphics/leaderboard/6-digit OTP & Message PIN upgrades and centered Games Hub card titles. (`76` files, `+17,819 / -253`) |

> **Repository Evolution Note:** Immediately after `800e534`, subsequent commits on `origin/main` built on this baseline:
>
> - `ee4aaec` added a commit-scoped `.gitleaksignore` entry for the verified `generic-api-key` false positive on line `36` of `src/lib/flappy-orbs/catalog.ts` (see Pitfall 3.9 and `summary_report_1.md`).
> - `4c5f506` excluded `.agents/**` globally in `eslint.config.mjs`, `.prettierignore`, and `tsconfig.json`.
> - `9c45942` later layered additional Flappy Orbs mobile polish alongside the Cinema feature.
>   All core Flappy Orbs engine/backend architecture, migration `0014`, Games Hub layout, leaderboard rules, and 6-digit OTP/PIN components introduced in `800e534` remain foundational on `main`.

### Chronological Delivery Phases

1. **Phase A — Flappy Orbs Greenfield Build & Peer-Review Hardening:**
   - Designed from `public/references/flappy-orbs.txt` and `AGENTS.md` invariants, reviewed via `/plan`, `/grill-me`, `/brainstorming`, and a dedicated peer review that added 5 architectural hardenings prior to coding:
     1. Final `mapId`/`skinId` attribution accepted on `/finish` (for pre-minted `nextRun` seeds when the player swaps map/skin between runs), `128 KB` `/finish` payload cap, explicit `flapDeltas: []` support with strict `endedByCollision && crashTick === finalTick`, and 2-hour stale run rejection.
     2. Single centralized PixiJS entrypoint (`pixi-runtime.ts`, line 1 `import 'pixi.js/unsafe-eval';`) and verified PixiJS v8 GPU `TextureSource` disposal (`texture.destroy(true)`).
     3. Ultrawide fullscreen safety (`OBSTACLE_SPAWN_TRIGGER_X = 2000`, `OBSTACLE_POOL_SIZE = 12`) with zero-allocation single-source `stepSimulationTick`.
     4. Hardened leaderboard filtering (excluding unverified, suspended, deleted, and bidirectionally blocked users; zero internal `UUIDv7` exposure) and 100% jargon-free `vi`/`en` copy.
     5. Closed-loop production strict-CSP WebGL2 verification (`< 20` draw calls, 20+ map/skin switches with stable heap, `16:9` desktop + `9:16` mobile visual checks).
   - Updated Games Hub assets: added `src/assets/images/games/flappyorbs.png` and moved/renamed `src/assets/images/sodoku.png` → `src/assets/images/games/sudoku.png`.
2. **Phase B — 9-Part Polish, Graphics Overhaul & 6-Digit OTP/Message PIN Upgrade + Card Title Centering:**
   - Delivered all 9 requested UX/visual/auth upgrades cleanly with full unit, security, integration, and live strict-CSP browser QA, plus final horizontal centering of `Sudoku` and `Flappy Orbs` card headings on `/games`.

---

## 2. Features & Architectural Deep Dive

### 2.1 Flappy Orbs (`/games/flappy-orbs`) — Rules, 120Hz Deterministic Physics & Anti-Cheat Replay

#### End-to-End Runtime & Verification Flow

```mermaid
flowchart LR
    Enter["Open /games/flappy-orbs"] --> StartAPI["POST /api/v1/games/flappy-orbs/runs\n(CSRF + Auth + Redis 60/5m)"]
    StartAPI -->|"Seed + runPublicId"| Ready["Ready Phase\n(Background 100% Frozen;\nOrb Gently Hovering)"]
    Ready -->|"First Flap (Click / Tap / Space / ArrowUp)"| Loop["120Hz Fixed-Step Simulation\n(simulation.ts) + PixiJS v8 WebGL2"]
    Loop -->|"Records tick deltas"| Crash["Collision Detected\n(finalTick + flapDeltas[])"]
    Crash --> FinishAPI["POST /api/v1/games/flappy-orbs/runs/[id]/finish\n(128 KB stream cap + Redis 120/5m)"]
    FinishAPI --> Replay["Server Replay: replayFlappyOrbsRun()\n(Exact same stepSimulationTick)"]
    Replay -->|"Valid + Wall-Clock OK + Not Stale (<=2h)"| DB["PostgreSQL 16 RLS Tx\nUpdate run + upsert flappy_orbs_records\n+ atomic pre-mint nextRun"]
    DB -->|"Authoritative score, PB, rank, nextRun"| GameOver["Game Over Overlay\n(Instant zero-latency Play Again)"]
```

#### Gameplay & Physics Constants (`src/lib/flappy-orbs/simulation.ts`)

- **Identical Physics Across All 11 Maps & 10 Skins:** Visual theme and orb shader never alter hitboxes, gravity, gap sizing, or PRNG streams, keeping leaderboard competition 100% fair and enabling map/skin switching on pre-minted `nextRun` seeds without invalidating anti-cheat verification.
- **Scoring Rules:**
  - `+1` point for each obstacle pair whose trailing edge passes `ORB_X` (`obstaclesPassed`).
  - `+1` bonus point when the orb touches a spawning bonus star (`starsCollected`, circle-circle check `(ORB_RADIUS + STAR_RADIUS)^2`).
  - Total `score = obstaclesPassed + starsCollected` (enforced both in simulation and PostgreSQL `CHECK` constraints).
- **Single-Source Deterministic 120Hz Engine (`stepSimulationTick`):**
  - Pure IEEE-754 elementary arithmetic (`+`, `-`, `*`, `/`) with **zero** `Math.sin`/`Math.cos` calls and **zero** heap allocations inside the tick loop so V8 on Chrome and Node.js 24 produce bit-for-bit identical trajectories.
  - Seeded Mulberry32 PRNG (`seed` in `[1, 2_147_483_647]`).
  - Core parameters:
    - World coordinates: `WORLD_HEIGHT = 640`, `GROUND_HEIGHT = 76`, `PLAYABLE_TOP_Y = 0`, `PLAYABLE_BOTTOM_Y = 564`, `ORB_X = 160`, `ORB_START_Y = 282`, `ORB_RADIUS = 16`, `STAR_RADIUS = 16`.
    - Kinematics: `SIM_TICK_HZ = 120` (`FIXED_DT = 1/120`), `GRAVITY = 1320`, `FLAP_VELOCITY = -395`, `MAX_FALL_VELOCITY = 540`.
    - Obstacles & Ultrawide Safety: `OBSTACLE_WIDTH = 66`, `OBSTACLE_SPACING = 268`, `FIRST_OBSTACLE_X = 540`, `OBSTACLE_SPAWN_TRIGGER_X = 2000` (prevents pop-in on 21:9/32:9 fullscreen displays), `OBSTACLE_DESPAWN_X = -120`, pre-allocated `OBSTACLE_POOL_SIZE = 12`.
    - Progressive Difficulty Ramp (caps smoothly at `DIFFICULTY_RAMP_OBSTACLES = 50`): horizontal scroll speed `175 → 245 px/s`, gap height `164 → 132 px`, bounded vertical step `MAX_GAP_DELTA_Y = 165`, safe vertical margin `GAP_MARGIN_Y = 92`.
    - Bonus Stars: `STAR_SPAWN_CHANCE = 0.35` (`60%` inside gap offset by `±24%`, `40%` mid-span between obstacles within safe vertical bounds).
    - Input Hygiene: `MIN_FLAP_INTERVAL_TICKS = 6` (`50 ms` min between flaps), `INPUT_BUFFER_TICKS = 8` (forgiving early-flap buffering), `MAX_FLAP_DELTAS = 15_000`, `MAX_SIM_TICKS = 360_000` (`50 minutes` max run).
- **Anti-Cheat Validation (`src/modules/games/flappy-orbs.service.ts`):**
  - Client sends `{ mapId, skinId, flapDeltas, finalTick }` — **never** a trusted score.
  - Explicitly permits `flapDeltas: []` (immediate crash after the initial tick-0 flap) and requires `replay.valid && replay.endedByCollision && replay.crashTick === finalTick`.
  - Rejects runs older than `FLAPPY_ORBS_MAX_RUN_AGE_MS` (`2 hours`) so the client refreshes a fresh ranked seed cleanly.
  - Enforces server wall-clock sanity (`elapsedMs + 2_000 >= durationMs * 0.9`) to defeat time-dilation / speed-hack replays.
  - Atomically completes the run, upserts `flappy_orbs_records`, and pre-mints `nextRun` inside the same flow so clicking **Play Again** has zero network wait.

---

### 2.2 Database Schema, PostgreSQL 16 RLS Migration `0014`, Domain & REST APIs

#### Migration `0014_add_flappy_orbs_runs_and_records_rls.sql`

| Database Object                   | Purpose, Constraints & Security Policies                                                                                                                                                                                                                                                                                                                                                                   |
| :-------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flappy_orbs_map` enum            | 11 maps: `'city'`, `'ocean'`, `'beach'`, `'forest'`, `'mountain'`, `'desert'`, `'snowy_valley'`, `'countryside'`, `'meadow'`, `'flower_field'`, `'christmas'`.                                                                                                                                                                                                                                             |
| `flappy_orbs_skin` enum           | 10 skins: `'rainbow_prism'`, `'magma_core'`, `'aqua_droplet'`, `'cosmic_void'`, `'neon_pulse'`, `'frost_crystal'`, `'solar_flare'`, `'emerald_spirit'`, `'sakura_pearl'`, `'holiday_ornament'`.                                                                                                                                                                                                            |
| `flappy_orbs_run_status` enum     | `'in_progress' \| 'completed' \| 'abandoned'`.                                                                                                                                                                                                                                                                                                                                                             |
| `flappy_orbs_runs`                | `id` (UUIDv7 internal PK), `public_id` (unique UUIDv4 external), `user_id` (FK `users.id` cascade), `map_id`, `skin_id`, `seed` (`1..2147483647`), `status`, `score`, `obstacles_passed`, `stars_collected`, `duration_ms`, `started_at`, `completed_at`. Enforces `score = obstacles_passed + stars_collected` when non-null. Index `idx_flappy_orbs_runs_user_started`.                                  |
| `flappy_orbs_records`             | 1 row per user (`uq_flappy_orbs_records_user`), `best_score`, `best_obstacles`, `best_stars`, `best_map_id`, `best_skin_id`, `games_played` (`>= 1`), `total_stars_collected` (`>= 0`), `best_run_id` (FK `SET NULL`), `achieved_at`, `updated_at`. Enforces `best_score = best_obstacles + best_stars`. Leaderboard index `idx_flappy_orbs_records_leaderboard(best_score DESC NULLS LAST, achieved_at)`. |
| Row-Level Security (`8` policies) | `ENABLE ROW LEVEL SECURITY` on both tables: `flappy_orbs_runs` is strictly owner-only (`user_id = app_current_user_id()`) on `SELECT`/`INSERT`/`UPDATE`/`DELETE`; `flappy_orbs_records` allows authenticated `SELECT` (`app_current_user_id() IS NOT NULL`) for leaderboard ranking and strictly owner-only `INSERT`/`UPDATE`/`DELETE`.                                                                    |

#### REST Endpoints, Rate Limits & Policy (`src/app/api/v1/games/flappy-orbs/`, `src/modules/games/`)

| Endpoint                                                   | Auth / CSRF / Limit                                          | Behavior                                                                                                                                                                             |
| :--------------------------------------------------------- | :----------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/games/flappy-orbs/runs`                      | Active verified user, 3-layer CSRF, `4 KB` cap, `60 / 5m`    | Abandons stale in-progress runs if needed and mints a fresh `{ runPublicId, seed, mapId, skinId, startedAt }`.                                                                       |
| `POST /api/v1/games/flappy-orbs/runs/[runPublicId]/finish` | Active verified user, 3-layer CSRF, `128 KB` cap, `120 / 5m` | Verifies ownership (`404 NOT_FOUND` on BOLA), replays `flapDeltas`, persists final `mapId`/`skinId` & score, updates personal best, computes rank, and returns pre-minted `nextRun`. |
| `GET /api/v1/games/flappy-orbs/records`                    | Active verified user, `60 / 1m`                              | Returns the actor's personal best record DTO (`bestScore`, `bestObstacles`, `bestStars`, `bestMapId`, `bestSkinId`, `rank`, etc.) or `null`.                                         |
| `GET /api/v1/games/flappy-orbs/leaderboard?limit=50`       | Active verified user, `60 / 1m`                              | Returns up to 50 ranked entries (`public_id`, `handle`, `fullName`, `avatarUrl`, `bestScore`, `bestObstacles`, `bestStars`, `bestMapId`, `bestSkinId`, `achievedAt`) + `myRank`.     |

- **Deny-by-Default & Leaderboard Safety:**
  - `flappy-orbs.policy.ts` enforces `isActiveSocialActor(actor)` and run ownership, returning uniform `404 NOT_FOUND` on unauthorized or cross-user run IDs.
  - `listLeaderboard` and `computeUserRank` join `users` and strictly exclude unverified (`emailVerifiedAt IS NULL`), suspended (`status !== 'active'`), soft-deleted (`deletedAt IS NOT NULL`), and bidirectionally blocked (`blocks` table) accounts. Internal `UUIDv7` `user_id` is never serialized into any DTO.
  - `src/proxy.ts` enforces `Cache-Control: no-store, private, max-age=0` on `/api/v1/games/flappy-orbs*` and redirects unauthenticated visitors away from `/games/flappy-orbs`.
  - Streaming byte-cap reader in `_utils.ts` rejects oversized bodies early with `413 PAYLOAD_TOO_LARGE` even if `Content-Length` is omitted or forged.

---

### 2.3 PixiJS v8 WebGL2 Engine, Custom Shaders, 11 Biomes, 10 Orb Skins & Procedural Audio

#### Rendering Architecture & Strict-CSP Safety

| File (`src/lib/flappy-orbs/`) | Role & Engineering Techniques                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :---------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `render/pixi-runtime.ts`      | **Sole `pixi.js` import boundary in the entire repo.** Line 1 executes `import 'pixi.js/unsafe-eval';` before any PixiJS module evaluates so Turbopack/ESM bundles run cleanly under strict production CSP (`0` `'unsafe-eval'`). Guarded by `tests/security/pixi-csp-runtime-guard.test.ts`.                                                                                                                                                                         |
| `catalog.ts`                  | Canonical 11 map IDs, 10 skin IDs, type guards, and safe `localStorage` preference persistence (`mapId`, `skinId`, `muted`).                                                                                                                                                                                                                                                                                                                                          |
| `biomes.ts`                   | Complete visual & audio manifests for all 11 biomes (4-phase day/sunset/night/dawn sky palettes, water config, ambient weather mode, 44 scenic archetype placements, obstacle palettes, musical scales) and all 10 orb skins.                                                                                                                                                                                                                                         |
| `render/biome-art.ts`         | **Zero `pixi.js` dependency.** Pure HTML 2D Canvas procedural artwork for all 44 grounded scenic archetypes (far/mid parallax), 11 ground strips, 11 sculpted obstacle shafts, separate directional top/bottom caps, and additive obstacle accents. Shared by both WebGL baking and map preview thumbnails.                                                                                                                                                           |
| `render/scenery-baker.ts`     | Bakes biome artwork onto supersampled Offscreen/2D canvases into PixiJS `Texture` objects (`farPieces`, `midPieces`, `obstacleBody`, `obstacleTopCap`, `obstacleBottomCap`, `obstacleAccent`, `groundTile`, `starTexture`, `haloTexture`, `godRayTexture`, `particleDotTexture`), with explicit `disposeBakedBiomeTextures()` calling `texture.destroy(true)` to release GPU `TextureSource` buffers cleanly.                                                         |
| `render/map-preview.ts`       | **Zero `pixi.js` dependency.** Lazily renders and caches `520×240` (`260×120 @ 2x`) `data:image/png` miniature panoramas for all 11 maps in `FlappyOrbsMapSheet`, matching iconic biome lighting, sky/sun/moon/stars/aurora, layered scenery, ground strip, and themed obstacle pair.                                                                                                                                                                                 |
| `render/sky-shader.ts`        | GLSL ES 3.0 full-screen mesh shader rendering continuous 4-phase day/sunset/night/dawn atmospheric gradients, sun/moon disc, procedural twinkling starfield, volumetric cloud layers, and polar aurora curtains (`snowy_valley`, `christmas`).                                                                                                                                                                                                                        |
| `render/water-shader.ts`      | GLSL ES 3.0 animated reflective water strip shader (`ocean`, `beach`, `meadow`, `city` harbor shimmer) with layered swells, specular glints, and foam crests.                                                                                                                                                                                                                                                                                                         |
| `render/orb-shader.ts`        | GLSL ES 3.0 signed-distance-field (SDF) shader driving all 10 procedural orb skins with squash-and-stretch (`uSquash`), velocity tilt, near-miss pulse (`uNearMiss`), Voronoi caustics, FBM magma/nebula, Fresnel highlights, and exact circular radial envelope + single-pass premultiplied alpha compositing.                                                                                                                                                       |
| `render/particles.ts`         | `ZeroGcParticlePool` (`MAX_PARTICLES = 500`, stride-11 flat `Float32Array`, pre-allocated additive `Sprite` pool rendered in **1 batched draw call**, zero allocations in `update()`) + `OrbRibbonTrail` (24-segment / 48-vertex GLSL ES 3.0 triangle-strip mesh).                                                                                                                                                                                                    |
| `parallax-deck.ts`            | Weighted non-repeating shuffle deck preventing consecutive duplicate scenic silhouettes while maintaining smooth horizontal parallax wrapping.                                                                                                                                                                                                                                                                                                                        |
| `render/engine.ts`            | Orchestrates PixiJS `Application` (`antialias`, DPR capped for perf, `webglcontextlost`/`webglcontextrestored` handling), fixed-timestep accumulator (`120Hz` + render interpolation), separate batched containers (`starHaloContainer`, `starContainer`, `obstacleAccentContainer` keeping total scene draw calls `8.6–9.5 avg / 11 peak`, well below `< 20` budget), Ready-state world freeze (`orbIdleTimeSec` vs `elapsedSec`), and full GPU teardown on unmount. |
| `audio.ts`                    | Zero-asset procedural Web Audio API synthesizer generating per-biome ambient soundscapes, pentatonic flap/score chimes, crystalline star-collect arpeggios, and impact thuds (unlocked cleanly on first user gesture; obeys mute toggle).                                                                                                                                                                                                                             |
| `run-lifecycle.ts`            | Pure state-transition helpers guarding Game Over `Play Again` (`GAME_OVER_RESTART_GUARD_MS = 400`, `submittingScore` lock, monotonic `requestSeq` counter) and preventing global keyboard hijack when interactive UI controls have focus.                                                                                                                                                                                                                             |

#### Catalog of All 11 Biomes & Sculpted Obstacle Themes

| #   | Map ID (`FLAPPY_ORBS_MAPS`) | Biome Scenery Highlights                                                                                                            | Custom Sculpted Obstacle & Dynamic Accent Theme                                                 |
| :-- | :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| 1   | `city`                      | Art-deco skyline, suspension towers, glowing downtown windows, harbor reflection                                                    | `neon_glass` — Steel-and-glass towers with pulsing neon beacons                                 |
| 2   | `ocean`                     | Upgraded layered swells, horizon mist, volcanic coves, basalt sea arches, masonry lighthouse + beam, waterline sailboats            | `coral` — Sculpted marine reef columns with luminous bioluminescent coral caps                  |
| 3   | `beach`                     | Golden shore, palm groves, surf rollers, grounded cabanas & lifeguard huts                                                          | `bamboo` — Tied coastal bamboo piers with warm tropical lantern crowns                          |
| 4   | `forest`                    | Layered conifers, fern clearings, sunbeams, woodland cabins                                                                         | `moss_bark` — Ancient mossy timber trunks with firefly spore accents                            |
| 5   | `mountain`                  | Jagged alpine peaks, misty ridges, pine foothills, timber lodges                                                                    | `granite` — Carved cliff granite monoliths with wind-swept quartz glints                        |
| 6   | `desert`                    | Terraced red dunes, mesas, oases, desert arches under warm sunset sky                                                               | `sandstone` — Fluted sandstone temple pillars with flickering brazier flames                    |
| 7   | `snowy_valley`              | Glacial valleys, snow-laden firs, aurora sky, warm alpine chalets                                                                   | `icicle` — Faceted glacial ice columns with shimmering frost crystal caps                       |
| 8   | `countryside`               | Rolling pastures, red barns, wooden windmills, picket fences                                                                        | `brick_silo` — Red-brick farm silos with lantern-lit timber roofs                               |
| 9   | `meadow`                    | Soft hills, meandering streams, wildflowers, sunlit groves                                                                          | `oak_hedge` — Living trimmed hedgerow pillars with sunlit golden pollen motes                   |
| 10  | `flower_field`              | Upgraded botanical meadow greens, terraced flower hills, smooth sakura trees, Victorian garden pavilion, grounded rose pergola arch | `floral_trellis` — White garden lattice trellises with glowing blossom crowns                   |
| 11  | `christmas`                 | Starlit aurora winter village, decorated pines, cozy cabins, grounded sleighs                                                       | `candy_cane` — Peppermint candy-cane pillars with evergreen holly caps & twinkling fairy lights |

#### Catalog of All 10 Procedural GLSL SDF Orb Skins

| Index | Skin ID (`FLAPPY_ORBS_SKINS`) | Procedural Shader Effect                                                       |
| :---- | :---------------------------- | :----------------------------------------------------------------------------- |
| `0`   | `rainbow_prism`               | Iridescent cosine spectrum dispersion + glossy glass specular refraction       |
| `1`   | `magma_core`                  | FBM cracked volcanic crust revealing incandescent molten core veins            |
| `2`   | `aqua_droplet`                | Translucent water sphere with internal Voronoi caustics and crisp meniscus rim |
| `3`   | `cosmic_void`                 | Deep singularity core with rotating accretion disk ring and starlight lensing  |
| `4`   | `neon_pulse`                  | Cybernetic concentric energy rings + horizontal scanline glitch on near-miss   |
| `5`   | `frost_crystal`               | Faceted crystalline ice core with hexagonal shimmer and cool Fresnel aura      |
| `6`   | `solar_flare`                 | Turbulent plasma corona with boiling granulation and bright golden rim         |
| `7`   | `emerald_spirit`              | Luminous jade orb with swirling botanical aura and soft emerald core           |
| `8`   | `sakura_pearl`                | Lustrous pearlescent shell with delicate rose-blossom internal sheen           |
| `9`   | `holiday_ornament`            | Glossy festive bauble with decorative gold band, star motif, and warm sheen    |

---

### 2.4 Nine Follow-Up UI, Graphics, Leaderboard & 6-Digit OTP/PIN Upgrades + Title Centering

1. **Login Page Right-Side Vertical Scrollbar Fix (`src/components/auth/login-split-layout.tsx`, `login-form.tsx`):**
   - Switched layout height handling to `min-h-dvh`, constrained the `homeland.png` hero artwork fluidly with `max-h-[min(46dvh,380px)]`, and balanced vertical container padding so standard desktop viewports (`1283×643`) render with `scrollHeight === innerHeight` (`0px` overflow, zero scrollbar).
2. **Games Hub Asset Updates, Aligned Play Buttons & Centered Card Titles (`src/components/games/games-hub-view.tsx`):**
   - Wired `src/assets/images/games/flappyorbs.png` and relocated/renamed `src/assets/images/games/sudoku.png`.
   - Removed the multi-line per-card subtitle descriptions from both **Sudoku** and **Flappy Orbs** cards, anchored both **Play** buttons with `mt-auto pt-4` (`top: 460px`, `bottom: 500px`, `0px` vertical drift), and centered both game titles (`text-center`).
3. **Flappy Orbs Ready Screen Copy Cleanup & Background Freeze (`flappy-orbs-game-view.tsx`, `engine.ts`, `vi/games.ts`, `en/games.ts`):**
   - Removed the yellow `+1 per obstacle cleared +1 per bonus star touched` (`readySubHint`) line and stripped `"and catch glowing stars"` / `"và chạm sao thưởng"` from `readyHint`.
   - Separated `orbIdleTimeSec` from world `elapsedSec` in `engine.ts` and hid `ribbonTrail.mesh.visible` while `phase === 'ready'`, completely freezing parallax, ground, sky/clouds, water ripples, god rays, ambient motes, and trail until the player's first flap while keeping only gentle idle orb hovering/shimmer.
4. **Flappy Orbs & Sudoku Leaderboard + Personal Record Cleanup:**
   - Removed `"Global"` / `"toàn cầu"` from Flappy Orbs leaderboard heading (`Bảng xếp hạng` / `Leaderboard`) and rank prefix (`Hạng hiện tại:` / `Current rank:`).
   - Removed play counts (`gamesPlayed`, `myGamesPlayed`) from Flappy Orbs leaderboard DTOs/UI (`flappy-orbs.repository.ts`, `flappy-orbs.service.ts`, `flappy-orbs-sheets.tsx`) and win counts (`gamesWon`, `myGamesWon`) from Sudoku leaderboard DTOs/UI and personal "Your records" cards (`sudoku.repository.ts`, `sudoku.service.ts`, `sudoku-game-view.tsx`).
   - **Zero Destructive DB Migration:** Underlying PostgreSQL columns (`flappy_orbs_records.games_played`, `sudoku_records.games_won`) remain intact for schema backwards compatibility.
5. **Ocean & Flower Field Visual Overhaul + 44-Archetype Grounding Audit (`biome-art.ts`, `water-shader.ts`, `biomes.ts`):**
   - Upgraded **Ocean** with layered swells, horizon mist, volcanic islets with coves/surf, arched basalt sea stacks, masonry lighthouse with keeper's cottage & light beam, and rigged yachts anchored cleanly at the waterline.
   - Upgraded **Flower Field** with sunlit botanical meadow greens, terraced wildflower hills, smooth multi-toned cherry blossom trees with separate circular subpaths (eliminating chord cutouts), Victorian garden pavilion on a stone terrace, and grounded rose pergola arches anchored into stone plinths & bushes.
   - Audited all 44 scenic archetypes so every grounded silhouette extends cleanly to `y = h + 2` (eliminating hovering `flower_arch`, `ocean_sailboat`, `beach_cabana`, and `christmas_sleigh`).
6. **11 Custom-Sculpted & Dynamic Themed Obstacles (`biome-art.ts`, `scenery-baker.ts`, `engine.ts`):**
   - Added bespoke themed shafts, separate directional `obstacleTopCap` & `obstacleBottomCap` textures, and a single batched additive `obstacleAccentContainer` (`+1` draw call total) animating pulsing beacons, blossoms, frost glints, flames, and fairy lights while keeping physics hitboxes 100% unchanged.
7. **Removed Semi-Transparent Square Frame Around Orbs (`orb-shader.ts`, `scenery-baker.ts`):**
   - Widened the normalized orb quad (`half = visualRadius * 1.85`, `p = (vUV - 0.5) * 3.04`) and added a strict circular falloff `radialEnvelope = smoothstep(1.42, 0.90, r)` hitting exact `0.0` well inside the inscribed circle before quad boundaries.
   - Fixed double-premultiplied alpha blending by computing exact single-pass Porter-Duff `source-over` premultiplied compositing; tightened `bakeRadialGlowTexture` fade to `0.92 * c`.
8. **Procedural 11-Map Preview Thumbnails (`map-preview.ts`, `flappy-orbs-sheets.tsx`):**
   - Replaced flat color swatches in `FlappyOrbsMapSheet` with `520×240` lazily rendered, cached `data:image/png` miniature panoramas drawn directly from `BIOME_MANIFESTS` + `biome-art.ts`.
9. **6-Digit Split OTP & Message PIN Input + Hide-Until-Sent Gating (`six-digit-code-utils.ts`, `six-digit-code-input.tsx`):**
   - Pure state reducer (`applyDigitAtSlot`, `applyBackspaceAtSlot`, `applyPasteAtSlot`, `toSixDigitSlots`) verified by `tests/unit/six-digit-code-input.test.ts`:
     - Renders 6 evenly spaced single-digit boxes (`inputMode="numeric"`, `0–9` only, rejects non-digits).
     - Auto-advances focus to the next slot on digit entry; Backspace on an empty slot moves focus backward and clears the previous slot; supports 6-digit clipboard paste and Left/Right/Home/End navigation.
     - Plain digits (`autoComplete="one-time-code"`) for Email OTP; masked bullet display (`masked`, `autoComplete="off"`) for Message E2EE PIN; `compact` sizing for the narrow floating messages window (`0px` horizontal overflow at `335px`).
   - **Integrated Across All 4 Surfaces (UI-Only, Zero Backend Auth/Crypto Changes):**
     - **Change Password (`/settings/security`, `change-password-card.tsx`):** Hides the 6-digit OTP boxes and Verify button until clicking `"Gửi mã xác nhận"` succeeds (`200`), then reveals the 6 boxes and enables verification once all 6 digits are entered.
     - **Verify Email (`/verify-email`, `verify-email-form.tsx`):** When arriving unverified without an active sent code (`sentAt === 0`), hides the 6-digit OTP boxes until `"Gửi mã xác minh"` succeeds (`200`); deduplicates the confirmation banner (`initialNotice && status === 'idle' && !resendNotice`).
     - **Messages Page (`/messages`), Floating Messages Window, and Settings Message PIN (`pin-backup-modal.tsx`, `chat-store-context.ts`):** Upgrades both `MandatoryPinSetupPanel` (`compact`) and `PinBackupModal` across Create PIN, Restore PIN, Change PIN, and Forgot-PIN Email OTP flows (with Forgot-PIN OTP also hidden until the email code is requested and sent).

---

### 2.5 Review & Live QA Catches Fixed Prior to Push

- **Whole-Branch Code Review (3 Important Fixes):**
  1. Eliminated race condition between rapid `Play Again` clicks and in-flight `POST /finish` responses via `src/lib/flappy-orbs/run-lifecycle.ts` (`submittingScoreRef`, monotonic `runSessionSeqRef`, `GAME_OVER_RESTART_GUARD_MS = 400`).
  2. Separated star halo sprites into a sibling `starHaloContainer` ahead of `starContainer` to stop normal/additive blend-state interleaving from multiplying draw calls.
  3. Added `shouldIgnoreGameKeyboardTarget()` and `.blur()` on HUD toolbar buttons so pressing `Space`/`Enter` to flap never accidentally clicks the last focused Map/Skin/Sound button.
- **Live Strict-CSP Production Browser QA (4 Catches Fixed):**
  1. `390px` mobile HUD pill wrapping overlapped the Ready card → tightened responsive HUD pill sizing for a clean single top row with `32px` vertical clearance.
  2. `biome-art.ts` TypeScript `noUncheckedIndexedAccess` tuple inference on `bandPalettes` → explicitly typed `readonly (readonly [string, string])[]`.
  3. Sakura canopy multi-`arc` chord cutouts inside one `ctx.beginPath()` → replaced with separate-subpath `fillCircle` / `fillTopSemiCircle` helpers.
  4. Duplicate green confirmation banners on `/verify-email` after clicking resend → gated initial banner on `initialNotice && status === 'idle' && !resendNotice`.

---

### 2.6 Complete File Inventory (`800e534` — 76 Files)

| Layer                     | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dependencies & Assets** | `package.json`, `package-lock.json` (`pixi.js@^8.23.0`), `src/assets/images/games/flappyorbs.png` _(new)_, `src/assets/images/games/sudoku.png` _(renamed from `src/assets/images/sodoku.png`)_                                                                                                                                                                                                                                                                                                 |
| **DB Schema & Migration** | `src/core/db/schema/enums.ts`, `src/core/db/schema/flappy-orbs-runs.ts`, `src/core/db/schema/flappy-orbs-records.ts`, `src/core/db/schema/index.ts`, `src/core/db/migrations/0014_add_flappy_orbs_runs_and_records_rls.sql`, `meta/0014_snapshot.json`, `meta/_journal.json`                                                                                                                                                                                                                    |
| **Backend & APIs**        | `src/core/redis/rate-limiter.ts`, `src/proxy.ts`, `src/modules/games/flappy-orbs.{errors,messages,policy,repository,schemas,service}.ts`, `src/modules/games/index.ts`, `src/modules/games/sudoku.{repository,service}.ts`, `src/app/api/v1/games/flappy-orbs/{_utils.ts,runs/route.ts,runs/[runPublicId]/finish/route.ts,records/route.ts,leaderboard/route.ts}`                                                                                                                               |
| **Flappy Orbs Engine**    | `src/lib/flappy-orbs/{catalog,simulation,parallax-deck,biomes,audio,run-lifecycle}.ts`, `src/lib/flappy-orbs/render/{pixi-runtime,biome-art,scenery-baker,map-preview,sky-shader,water-shader,orb-shader,particles,engine}.ts`                                                                                                                                                                                                                                                                  |
| **UI Components & Pages** | `src/app/(dashboard)/games/flappy-orbs/page.tsx`, `src/components/games/flappy-orbs/{flappy-orbs-canvas,flappy-orbs-game-view,flappy-orbs-sheets}.tsx`, `src/components/games/{games-hub-view,sudoku-game-view}.tsx`, `src/components/ui/{six-digit-code-input,six-digit-code-utils}.tsx`, `src/components/auth/{login-form,login-split-layout,verify-email-form}.tsx`, `src/components/settings/change-password-card.tsx`, `src/components/messages/{chat-store-context,pin-backup-modal}.tsx` |
| **i18n (`vi` & `en`)**    | `src/lib/i18n/{error-translator,formatters}.ts`, `src/lib/i18n/messages/{vi,en}/{auth,common,errors,games}.ts`                                                                                                                                                                                                                                                                                                                                                                                  |
| **Automated Tests**       | `tests/unit/{flappy-orbs-simulation,flappy-orbs-biomes-and-audio,flappy-orbs-lifecycle-and-batching,six-digit-code-input,i18n,e2ee-bootstrap-and-message-grouping}.test.ts`, `tests/security/{flappy-orbs-security,pixi-csp-runtime-guard,sudoku-security}.test.ts`, `tests/integration/flappy-orbs-rls.integration.test.ts`                                                                                                                                                                    |

---

## 3. Potential Pitfalls, Invariants & Deferred Items

1. **Production DB Migration `0014` Must Run Before Traffic Hits Flappy Orbs:**
   - **Pitfall:** Deploying `800e534` before executing `npm run db:migrate` against production PostgreSQL causes `/api/v1/games/flappy-orbs/*` routes to fail on missing enums (`flappy_orbs_map`, `flappy_orbs_skin`, `flappy_orbs_run_status`) and tables (`flappy_orbs_runs`, `flappy_orbs_records`).
   - **Rule:** Always run `npm run db:migrate` against the target Neon/PostgreSQL database as part of release rollout. Never mutate committed migration `0014_add_flappy_orbs_runs_and_records_rls.sql`.

2. **Strict Production CSP & Centralized PixiJS v8 Import Order:**
   - **Pitfall:** Production CSP (`src/core/security/headers.ts`) strictly forbids `'unsafe-eval'`. Importing anything directly from `'pixi.js'` in any file other than `src/lib/flappy-orbs/render/pixi-runtime.ts` allows Turbopack/ESM evaluation ordering to initialize Pixi's shader compiler before `import 'pixi.js/unsafe-eval';`, throwing `EvalError` in production builds (`next start`) even though `next dev` appears fine.
   - **Rule:** Every PixiJS symbol MUST be imported from `@/lib/flappy-orbs/render/pixi-runtime`. Keep `biome-art.ts` and `map-preview.ts` 100% free of `pixi.js` imports. `tests/security/pixi-csp-runtime-guard.test.ts` enforces this automatically.

3. **CSP-Safe Zod v4 Ordering:**
   - **Pitfall:** Importing `{ z } from 'zod'` without `import '@/core/validation/zod-config';` on an earlier line violates CSP `jitless: true` mode and fails `tests/security/zod-jitless-csp-guard.test.ts`.
   - **Rule:** Place `import '@/core/validation/zod-config';` on line 1 (or before `zod`) in every schema or route helper under `src/`.

4. **WebGL2 Premultiplied Alpha & Quad-Edge Halo Clipping:**
   - **Pitfall:** PixiJS v8 expects premultiplied alpha shader outputs. Multiplying `rgb` by `alpha` twice darkens glows into visible translucent bands, and any non-zero radial halo reaching the edge of a square quad renders a faint translucent square frame around the orb.
   - **Rule:** In `orb-shader.ts` and `water-shader.ts`, apply single-pass Porter-Duff `source-over` premultiplied alpha compositing, and keep `radialEnvelope` tapering to exact `0.0` strictly inside the inscribed circle (`r < 1.52`).

5. **HTML 2D Canvas Multi-Arc Subpath Artifacts:**
   - **Pitfall:** Calling multiple disjoint `ctx.arc(...)` circles inside a single `ctx.beginPath()` produces connecting chord lines and cutout wedges across overlapping foliage canopies (discovered during live QA on Flower Field sakura trees).
   - **Rule:** Always call `ctx.beginPath()` per circle/semicircle (`fillCircle` / `fillTopSemiCircle` helpers in `biome-art.ts`).

6. **WebGL GPU Memory Disposal & Draw-Call Batching Budget (`< 20`):**
   - **Pitfall:** Recreating offscreen-baked biome textures on map switches without `texture.destroy(true)` leaks underlying GPU `TextureSource` buffers. Interleaving `blendMode = 'add'` sprites inside a `blendMode = 'normal'` container breaks PixiJS batching and doubles/triples draw calls.
   - **Rule:** Always dispose prior biome textures via `disposeBakedBiomeTextures()` on map change and unmount, and keep additive layers (`starHaloContainer`, `obstacleAccentContainer`, `ZeroGcParticlePool`) in dedicated sibling containers.

7. **Single-Source Physics Determinism:**
   - **Pitfall:** Diverging client and server physics (or using `Math.sin`/`Math.cos`, `Date.now()`, viewport width, or `mapId`/`skinId` inside physics) causes legitimate players' `/finish` replays to fail server validation with `400`.
   - **Rule:** Both browser and server must call the exact same `stepSimulationTick` in `src/lib/flappy-orbs/simulation.ts` using pure IEEE-754 arithmetic and fixed `120Hz` ticks.

8. **Game Over `Play Again` Race & Global Keyboard Focus Hijacking:**
   - **Pitfall:** Allowing `Space`/`Enter` or `Play Again` to start a new run before the prior `/finish` response resolves (or allowing `Space` to re-click a focused HUD button like Map/Sound) corrupts active `runPublicId` attribution or opens sheets mid-flight.
   - **Rule:** Preserve `src/lib/flappy-orbs/run-lifecycle.ts` (`GAME_OVER_RESTART_GUARD_MS`, `submittingScore`, `requestSeq`, `shouldIgnoreGameKeyboardTarget`) and `.blur()` on HUD buttons.

9. **Gitleaks Heuristic on `localStorage` Key Constants (`catalog.ts:36`):**
   - **Pitfall:** Naming non-secret constants with `_KEY`, `_SECRET`, or `_TOKEN` paired with `20+`-character snake_case strings (Shannon entropy `> 3.5`) triggers Gitleaks `generic-api-key` in full-history CI scans (commit `800e534` triggered this on `FLAPPY_ORBS_PREFS_STORAGE_KEY` and was remediated cleanly via commit-scoped `.gitleaksignore` in `ee4aaec`).
   - **Rule:** For new browser storage identifiers, use neutral names such as `*_STORAGE_NAME` or `*_PREFS_ID`, and never paste raw high-entropy key assignment literals into documentation.

10. **Hide-Until-Sent UI Gating & Non-Destructive DB Column Retention:**
    - **Pitfall:** Removing `flappy_orbs_records.games_played` or `sudoku_records.games_won` columns would cause destructive migration risk; conversely, bypassing the `otpRequested` / `sentAt === 0` UI gate on `/verify-email`, Change Password, or Forgot-PIN modals would regress the requested UX behavior.
    - **Rule:** Keep the database columns intact, keep leaderboard DTOs/UI free of play/win counts and `"Global"` wording, and keep the 6-digit OTP inputs hidden until the send-code request returns `200`.

11. **Zero Technical Jargon (`vi` & `en`) & Bilingual Parity:**
    - **Pitfall:** Introducing terms like `WebGL`, `Shader`, `FPS`, `GPU`, `Seed`, `Replay`, `DPR`, `E2EE`, or `RLS` in any user-facing `vi` or `en` game/auth string immediately fails `tests/unit/i18n.test.ts`; adding a key to only one language fails `npm run typecheck`.
    - **Rule:** Always update `vi/*.ts` and `en/*.ts` in lockstep with natural, jargon-free copy.

12. **`public/` Static Exposure & Windows Local Environment Quirks:**
    - **Pitfall:** Next.js statically serves files inside `public/` if deployed (including `public/summaryreports/` and `public/references/`). Never place secrets, tokens, `.env.local` values, or real PII inside `public/`. On Windows, Turbopack `next build` requires NTFS directory junction permissions (`serverExternalPackages`), and testing `NODE_ENV=production` locally (`next start`) triggers fail-fast env validation (`src/core/config/env.ts`) unless ephemeral production-shaped env vars are supplied to the process without modifying `.env.local`.

#### Deferred Minor Technical Debt Logged from Whole-Branch Review

1. **Root `.agents/**` exclusion in ESLint/Prettier/TSConfig** — _Resolved subsequently on `main` in commit `4c5f506`._
2. **Pause-resume grace hold:** Unpausing currently resumes physics immediately rather than waiting for a tap/brief grace beat.
3. **32:9 super-ultrawide far/mid parallax pool count:** Obstacle pool (`12` slots, trigger `2000`) already covers 32:9 cleanly; far/mid decorative scenic pools (`10` slots) could be raised to `16–18` for ultra-wide density.
4. **Foreground idle 60m timer refresh:** Stale `>2h` pre-minted runs are cleanly rejected and refreshed on finish; an optional foreground timer could proactively refresh after 60m idle on the Ready screen.
5. **Explicit `shader.destroy(true)` & seeded decorative parallax scale variation:** Current unmount destroys meshes/textures with verified stable heap (`-1.82 MB` over 21 switches); adding explicit shader disposal and seeded cosmetic parallax scale variance is a low-priority refinement.
6. **Skin card `group` hover Polish & out-of-top-50 3rd `publicId` tie-breaker:** Minor visual/tie-break polish deferred as non-blocking.

---

## 4. Operational Workflows & Runbooks

### 4.1 Database Migration & Live `NOBYPASSRLS` Integration Verification

1. Start local Docker PostgreSQL 16 (`127.0.0.1:5433`) and Redis.
2. Verify schema parity and apply migration `0014` (and any newer migrations):
   ```bash
   npm run db:check
   npm run db:migrate
   ```
3. Run the live `NOBYPASSRLS` integration suites verifying RLS owner isolation, score-sum `CHECK` constraints, leaderboard ranking, and bidirectional block exclusion:
   ```bash
   npx vitest run tests/integration/flappy-orbs-rls.integration.test.ts tests/integration/sudoku-rls.integration.test.ts
   ```

### 4.2 Adding a New Flappy Orbs Map or Orb Skin Safely

1. **Map:** Add the enum value via a new incremental Drizzle migration (never edit `0014`), append to `FLAPPY_ORBS_MAPS` in `src/lib/flappy-orbs/catalog.ts`, define its manifest in `BIOME_MANIFESTS` (`src/lib/flappy-orbs/biomes.ts`), add its 2D Canvas scenic/obstacle/ground artwork in `src/lib/flappy-orbs/render/biome-art.ts` (keeping grounded objects extending to `y = h + 2` and using separate `beginPath()` per circle), and add jargon-free `vi`/`en` names in `src/lib/i18n/messages/{vi,en}/games.ts`. Procedural map previews (`map-preview.ts`) and WebGL baking (`scenery-baker.ts`) automatically pick up the new manifest.
2. **Skin:** Add the enum value via incremental Drizzle migration, append to `FLAPPY_ORBS_SKINS`, define its palette/trail manifest in `ORB_SKIN_MANIFESTS` (`biomes.ts`), add its SDF branch in `src/lib/flappy-orbs/render/orb-shader.ts` (preserving the circular `radialEnvelope` and single-pass premultiplied alpha), and add `vi`/`en` labels.
3. Run `npx vitest run tests/unit/flappy-orbs-biomes-and-audio.test.ts tests/unit/i18n.test.ts tests/security/pixi-csp-runtime-guard.test.ts`.

### 4.3 Reusing `SixDigitCodeInput` on New Auth or Security Flows

1. Import `SixDigitCodeInput` from `@/components/ui/six-digit-code-input`.
2. Pass `masked={false}` + `autoComplete="one-time-code"` for Email OTP flows, or `masked={true}` + `autoComplete="off"` for secret PIN flows; add `compact` inside narrow embedded panels (`<= 360px` wide).
3. Gate submission buttons with `value.length === 6` (matching `SIX_DIGIT_LENGTH`).
4. For Email OTP flows, keep the 6-digit input group unmounted/hidden until the code-sending endpoint returns `200`, and keep backend hashing, TTL, CSRF, and rate limiting unchanged.

### 4.4 Local Strict-CSP Production Verification (`next build` + `next start`)

Because `next dev` relaxes CSP (`'unsafe-eval'` for dev tooling), always verify WebGL2 / PixiJS changes against a real production build:

1. Build: `npm run build`
2. Start `npm run start` with ephemeral local production-shaped environment variables (do **not** commit or edit `.env.local` with fake secrets).
3. Open `/games/flappy-orbs` in Chrome DevTools and verify:
   - `0` CSP violations, `0` `EvalError`, `0` WebGL errors.
   - Ready screen stays frozen; active flight stays `< 20` WebGL draw calls/frame.
   - Switching through all 11 maps and 10 skins exhibits zero visual frame artifacts and stable JS/GPU memory.

### 4.5 Mandatory Pre-Push Verification Sequence

```bash
npm run format:check
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run build
npm audit --audit-level=high
```

### 4.6 Manual QA Checklist (`http://localhost:3000`)

- **Login (`/login`):** Confirm zero vertical scrollbar on desktop (`1280×643`+) and clean mobile stacking.
- **Games Hub (`/games`):** Confirm both `Sudoku` and `Flappy Orbs` cards show custom artwork, centered titles, zero subtitle text, and pixel-aligned **Play** buttons.
- **Flappy Orbs (`/games/flappy-orbs`):**
  - Confirm single-line Ready prompt (no yellow scoring text, no `"sao thưởng"` / `"catch glowing stars"`), 100% frozen background until first flap, zero outer scrollbars, and hidden floating messages launcher.
  - Open **Maps (11)** → verify 11 distinct miniature panorama previews; test **Ocean**, **Flower Field**, and **Christmas** for grounded scenery, themed obstacles, and clean orb glow without any square border.
  - Complete a run → confirm authoritative score submission, instant **Play Again** with zero latency, and clean **Leaderboard** (no `"Global"` / `"toàn cầu"`, no play counts).
- **Sudoku (`/games/sudoku`):** Confirm personal records and leaderboard show zero win counts.
- **6-Digit OTP & Message PIN:**
  - `/settings/security` Change Password & `/verify-email` (`sentAt === 0`): confirm 6-digit inputs are hidden until sending a code succeeds (`200`), then accept digits `0–9` with auto-advance, Backspace-on-empty reverse focus, 6-digit paste, and submit enabled only at 6 digits.
  - `/messages`, floating messages window, and `/settings/security` Message PIN: confirm 6 masked (`•`) boxes fit cleanly with zero horizontal overflow across Create, Restore, Change, and Forgot-PIN flows.

---

## 5. Verification & Telemetry Ledger (Measured at Commit `800e534`)

### Automated Quality Gate

| Check                                                                                                                   | Measured Result                                          |
| :---------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------- |
| `npm test` (unit + security suites)                                                                                     | **PASS** — `62/62` test files, `336/336` tests passed    |
| `npx vitest run tests/integration/flappy-orbs-rls.integration.test.ts tests/integration/sudoku-rls.integration.test.ts` | **PASS** — `2/2` live PostgreSQL 16 `NOBYPASSRLS` suites |
| `npx eslint src tests` & `npx prettier --check src tests`                                                               | **PASS** — `0` errors, clean formatting                  |
| `npm run typecheck` (`tsc --noEmit`)                                                                                    | **PASS** — exit `0`                                      |
| `npm run db:check` (`drizzle-kit check`)                                                                                | **PASS** — schema in sync with `0014`                    |
| `npm run build` (Next.js 16 Turbopack production build)                                                                 | **PASS** — exit `0`                                      |
| `npm audit --audit-level=high`                                                                                          | **PASS** — exit `0`                                      |

### Live Production (`npm run start`, Strict CSP without `'unsafe-eval'`) Browser & WebGL2 Telemetry

| Area / Metric                                       | Measured Result                                                                                                                                                                         |
| :-------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Strict CSP, Console & WebGL Errors                  | **`0` CSP violations, `0` `EvalError`, `0` WebGL errors, `0` hydration/console errors**                                                                                                 |
| WebGL2 Draw Calls per Frame (budget `< 20`)         | **`5` draw calls/frame** in Ready; **`8.6–9.5` avg / `11` peak** in active flight across all biome accents                                                                              |
| Memory Stability (21 Consecutive Map/Skin Switches) | `18.46 MB → 16.65 MB` (**`-1.82 MB` heap delta**, zero GPU texture/buffer leak)                                                                                                         |
| Procedural Map Previews (`FlappyOrbsMapSheet`)      | **`11/11` `<img>` previews loaded** (`520×240`, 11 distinct `data:image/png` panoramas)                                                                                                 |
| Desktop & Mobile Viewports                          | `/login` `scrollHeight === innerHeight === 643`; `/games` Play buttons `0px` diff; `390px` mobile HUD single row (`32px` clearance above Ready card)                                    |
| 6-Digit Split OTP & Message PIN                     | Hidden before send (`0 → 6` boxes on `200`); `0px` horizontal overflow in floating messages (`335 <= 335`) and full modal (`399 <= 399`); synthetic QA DB accounts cleaned up afterward |
