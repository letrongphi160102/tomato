# TOMATO — Engineering Handover Report (`summary_report_3`)

- **Session Window:** `2026-12-08` (`Asia/Ho_Chi_Minh`)
- **Repository / Branch:** `c:\tomato` (`origin/main`)
- **Platform Stack:** Next.js `16.4.6` (App Router + Turbopack), React `19.3.1`, TypeScript `6.0.2` (`strict: true`), Tailwind CSS `4.3.5`, Node.js `24.x`, HTML5 Canvas 2D (Offscreen Sprite Baking), Articulated Vector SVG + GPU CSS Keyframes, Web Audio API (Zero-Asset Procedural Synthesis), Vitest `5.1.1`
- **Session Deliverables:** `2` commits pushed to `origin/main` delivering the full-central-area **2.5D Layered Animated Christmas Train Homepage Scene**, a **Hybrid Offscreen-Baked Canvas 2D + Zero-Repaint Interactive SVG** 60–120 FPS rendering upgrade, a **4-Carol Procedural Web Audio Christmas Music-Box**, a **React 19 1-ULP Hydration Mismatch Fix**, a **1-Switch / 1-Folder Post-Christmas Self-Service Removal Architecture**, and **GitHub Actions CI Parity Remediation** (`.agents/**` exclusion across ESLint, Prettier, and TypeScript, repo formatting sweep, and permanent `AGENTS.md` rule codification).

---

## 1. Executive Summary & Commit Ledger

All changes in this session were designed through structured `/grill-me` alignment, visually verified in Chrome across Desktop (`1440×900`) and Portrait Mobile (`390×844`) in both Light and Dark themes, validated against full repo-wide CI gates (`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` — `67/67` files / `368/368` tests, and `npm run build`), and pushed cleanly to `origin/main`.

| Commit    | Date       | Scope           | Summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :-------- | :--------- | :-------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `00ba71d` | 2026-12-08 | `feat(home,ui)` | Delivered the self-contained **2.5D Layered Christmas Train Homepage Scene** (`src/components/seasonal/`), full-central-area fixed viewport framing, Hybrid Offscreen-Baked Canvas 2D winter panorama + 3-depth snow engine, zero-repaint articulated 4-carriage SVG train, procedural Web Audio 4-carol Christmas music-box, unit & SSR security tests; per explicit user confirmation, also committed pre-existing uncommitted navigation/UI polish (`SeeMoreMenu`, `/profile/edit`, sidebar/top-bar refinements), `public/references/`, and `.agents/skills/`. |
| `4c5f506` | 2026-12-08 | `fix(ci)`       | Resolved GitHub Actions `npm run lint` (`eslint .`) failure caused by third-party scripts inside `.agents/skills/` by excluding `.agents/**` in `eslint.config.mjs`, `.prettierignore`, and `tsconfig.json` (plus `public/references` in `.prettierignore`); Prettier-formatted 7 flagged source/test files; codified the **Full CI Parity & `.agents/**` Exclusion** rule in `AGENTS.md`.                                                                                                                                                                        |

> **Repository Evolution Note:** Subsequent commits on `origin/main` after `4c5f506` (`9c45942`, `a345e99`, `85372fa`) added the synced Watch-Together Cinema feature, Flappy Orbs mobile polish, and `graphify-out` ignores. None of those commits modified `src/components/seasonal/`, `src/components/home/authenticated-home.tsx`, or `tests/unit/christmas-train-scene.test.ts` — the entire seasonal Christmas homepage architecture documented below remains active and intact on `origin/main`.

---

## 2. Features & Architectural Deep Dive

### 2.1 Architectural Trade-Off: Hybrid Canvas 2D + Articulated SVG vs. Rive (`.riv`)

Before implementation, `public/references/UIUX.txt` recommended a 3-layer composite stack using Rive (`@rive-app/react-webgl2`) for the animated train. Reviewing the live TOMATO codebase uncovered two hard constraints:

1. **No `.riv` Asset & Proprietary Binary Format:** No `christmas-train.riv` file existed in the repository, and Rive `.riv` files are proprietary binary graphs authored in the Rive Editor without an official programmatic writer SDK.
2. **Strict Production CSP & Zero-WASM Posture:** `src/core/security/headers.ts` (enforced by `tests/unit/security-http-cookies-headers.test.ts`) locks `script-src` strictly to `'self' 'nonce-<nonce>' 'strict-dynamic' https://challenges.cloudflare.com` with **neither `'unsafe-eval'` nor `'wasm-unsafe-eval'`**. `@rive-app/react-webgl2` requires WebAssembly compilation (`'wasm-unsafe-eval'`) plus self-hosting a `.wasm` runtime binary to preserve TOMATO's 100% offline guarantee.

**Chosen Solution (Approved by User):** Build a **100% code-crafted Hybrid Offscreen-Baked Canvas 2D Panorama + Zero-Repaint Interactive Articulated SVG Train**, achieving:

- **Zero CSP relaxation** (`headers.ts` completely untouched)
- **Zero new npm dependencies** (`package.json` completely untouched)
- **100% offline operation** without `.env.local` or external CDN assets
- **Instant SSR first-paint (`CLS = 0`)** via zero-FOUC CSS sky gradients + SSR train & cloud markup
- **Retina/4K sharpness** on characters with **~1–2 ms/frame** low-GPU rendering on the scrolling winter landscape and 3-depth snowfall

---

### 2.2 Three-Plane 2.5D Layered Architecture & Data Flow

```mermaid
flowchart TB
    subgraph Shell["AppShell Chrome (Untouched)"]
        TopBar["AppTopBar (sticky h-14, z-40)"]
        SideNav["AppLeftSidebar Desktop 72px / Mobile Bottom Nav (z-30)"]
        MsgPill["FloatingMessagesLauncher 'Tin nhan' (fixed bottom-right, z-30)"]
    end

    subgraph Stage["ChristmasTrainScene (fixed top-14 inset-x-0 md:left-72px, z-10, contain: layout style paint)"]
        direction TB
        P1["Plane 1 — bgCanvas (z-10)<br/>WinterPanoramaEngine: Sky + Sun/Moon/Stars/Aurora + Seamless Offscreen-Baked Parallax<br/>Clouds (0.06x) • Mountains (0.1x) • Village + Rotating Ferris Wheel (0.25x) • Pines (0.5x)<br/>+ Far & Mid Snowfall (behind train)"]
        P2["Plane 2 — trainPlaneRef / trainTrackRef (z-20)<br/>MemoChristmasTrainLayer: Filter-Free Articulated 4-Carriage SVG Train (max-w-1180px desktop / 225% mobile)<br/>7 Rigged Waving Characters • 9 Synchronized Spoked Wheels • Steam • Dark-Mode Headlight & Fairy Lights"]
        P3["Plane 3 — cloudPlaneRef (z-30) + fgCanvas (z-32)<br/>MemoForegroundCloudLayer: Puffy Cloud Band overlapping lower ~30-35% of wheels,<br/>melting seamlessly into var(--surface-canvas) behind 'Tin nhan'<br/>+ Sparse Near-Foreground Bokeh Snow (~18 flakes in front of train)"]
        AudioBtn["Corner Sound Toggle (top-right, 44x44px, z-40)<br/>ChristmasMusicBox: 4 Public-Domain Carols (Web Audio API, muted by default)"]
    end

    Engine["Single Unified requestAnimationFrame Loop"] --> P1
    Engine -->|"Direct DOM ref.style.transform (0 React re-renders/sec)"| P2
    Engine -->|"Direct DOM ref.style.transform (0 React re-renders/sec)"| P3
    Guards["IntersectionObserver + visibilitychange + prefers-reduced-motion"] --> Engine
    Guards --> AudioBtn
```

#### Plane 1 — Offscreen-Baked Canvas 2D Winter Panorama (`winter-panorama-engine.ts`)

- **Pre-Baked DPR-Capped Offscreen Vector Tiles (`MAX_DPR = 1.5`):** Baked once per theme (`light` / `dark`) onto offscreen `<canvas>` surfaces and stamped via `ctx.drawImage()`:
  - **Light Mode (Crisp Winter Daylight):** Sky gradient `#c7e5ff → #e0f1ff → #f4faff`, pre-baked warm winter sun halo (`240×240`), seamless `1200×200` fluffy clouds (`10 px/s`), desaturated cool blue-gray alpine mountains (`1200×280`, `13.5 px/s`), alpine Christmas village with snow-draped roofs, clock tower, and village tree (`1200×260`, `29 px/s`), separate pre-baked circular Ferris wheel (`136×136`, rotated cheaply via `ctx.rotate` at `2π / 28 rad/s` over each visible tile hub without re-rasterizing the village), and 17-tree 3-tier snow-dusted pine forest (`1200×240`, `56 px/s`).
  - **Dark Mode (Warm Christmas Night):** Deep midnight sky `#070d20 → #101c39 → #1b2c4e`, pre-baked vertical-gradient feathered Northern Lights aurora (`1280×240`, zero per-frame blur), 26 twinkling stars, crescent moon with atmospheric halo (`destination-out` offscreen cutout positioned clear of the top-right audio toggle), midnight mountain/village/pine shadows punctuated by **warm amber lit cottage windows (`#ffd166`) with radial golden glows**, illuminated clock face, and glowing Ferris wheel cabin lights.
- **Seamless Left-to-Right Loop Math:** Because the locomotive faces **left**, all scenery scrolls **left-to-right** via `computeParallaxOffset(elapsedSeconds, speedPxPerSec, 1200)` and stamps enough horizontal repeats to span any viewport from `320px` phones to `3440px+` ultrawide monitors with `0.00px` seams and zero aspect-ratio distortion.
- **Synchronized 400 ms Theme Crossfade:** `setTheme()` blends the outgoing and incoming pre-baked theme passes over `400 ms` with cubic ease-out (`1 - (1 - progress)^3`), matching the `400ms ease` CSS transitions on the SVG train lighting and foreground cloud gradients.
- **3-Depth Object-Pooled Snowfall (`DEFAULT_SNOW_COUNT = 66`):** Pre-allocated particle array split into `depth = 0` (40% far slow), `depth = 1` (32% mid), and `depth = 2` (28% near bokeh). Depths `0` and `1` render on `bgCanvas` **behind** the train; depth `2` (~18 particles) renders on transparent `fgCanvas` **in front** of the train and fades smoothly to `0` alpha inside the bottom cloud zone (`y > 0.82 * height`). All 3 depth tiers stamp pre-baked radial-gradient offscreen sprites (`16×16`, `24×24`, `32×32`) with zero per-frame `shadowBlur`.

#### Plane 2 — Articulated 4-Carriage Christmas Train (`christmas-train-layer.tsx`)

Faithfully recreates the reference artwork (`viewBox="0 0 1200 415"`, storybook paper-cut aesthetic, soft gradient shading, zero harsh black outlines) using **anatomical joint-pivot rigging** (`<g transform="translate(pivotX, pivotY)"><g className="ct-...">` with `transform-origin: 0px 0px` so rotations never drift across Chrome, Safari, or Firefox):

1. **Carriage 1 — Locomotive & Santa Claus:** Red-and-green flared smokestack with rising curved steam puffs (plus extra boost plume on interaction), rounded green steam dome, front green boiler with crisp 8-pointed white geometric snowflake crest, vibrant crimson chassis with dripping white snow frosting, warm brass front headlamp, open green cab canopy, **Santa Claus** with both mittens rigged at shoulders waving happily & blinking eyes, and **3 red spoked wheels** (`r = 25, 34, 44`) rotating counter-clockwise at angular speeds calibrated linearly to wheel radius (`1.28s`, `1.72s`, `2.28s`) so tread velocities match with zero slip.
2. **Carriage 2 — Reindeer, Wrapped Gift Pile & Penguin:** Tapered red wagon with dripping snow frosting, green undercarriage, 2 spoked wheels (`r = 31`, `1.58s`), **Reindeer** (branching chestnut antlers, glossy red Rudolph nose, green bow, waving forelegs), 4 colorful tilted wrapped presents, and **Penguin** (red/white Santa beanie, striped knit scarf, flapping flippers).
3. **Carriage 3 — Christmas Elf & Polar Bear:** Slightly counter-tilted red wagon (`-2°`), snow frosting, 2 spoked wheels, **Christmas Elf** (pointed ears, green/red gold-trimmed hat, outstretched waving arms), and tall **Polar Bear** (candy-striped conical hat, flowing red scarf, tall raised right paw waving hello).
4. **Carriage 4 — Two Snowmen:** Playfully tilted red wagon (`+1.6°`), snow frosting, 2 spoked wheels, **Left Snowman** (glossy black top hat, orange carrot nose facing right, green/red striped tie, twig arms) and **Right Snowman** (red knit beanie, carrot nose facing left, red/white striped scarf, 3 coal buttons, twig arms) swaying warmly.
5. **Motion, Lighting & Interactive Reactions:**
   - Phase-offset vertical rail suspension bounce across all 4 carriages (`-0s`, `-0.28s`, `-0.56s`, `-0.84s`) with flexible curved red coupler cords.
   - **Dark Mode Upgrades:** Angled warm volumetric locomotive headlight beam (`mix-blend-mode: screen`), luminous multi-color fairy light garlands draped across the dark crimson carriage walls (`opacity: 0 → 1` with twinkle pulse), and gentle `.ct-train-body-tone` moonlight toning (`brightness(0.88) saturate(0.94) contrast(1.04)`) so bright whites harmonize naturally with midnight lighting.
   - **Pure Visual Hover / Tap / Keyboard Delight:** Hovering, clicking/tapping, or pressing `Enter`/`Space` on any carriage (`role="button" tabIndex={0}` with localized VI/EN `aria-label`) triggers a `1.8s` `.ct-carriage-boosted` state (faster joyful waving, rising 5-star `SparkleBurst`, and an extra chimney steam puff) with zero text cluttering the sky.

#### Plane 3 — Seamless Foreground Cloud Melt (`foreground-cloud-layer.tsx`)

- Full-bleed overlapping puffy cloud mounds (`inset-x-[-36px] bottom-[-2px] z-30 h-[168px] sm:h-[196px] md:h-[214px]`, `preserveAspectRatio="xMidYMax slice"`).
- Partially overlaps the lower ~30–35% of every spoked wheel for true 2.5D foreground depth.
- Vertical SVG `<linearGradient>` binds its lower stops directly to CSS custom properties (`.ct-stop-cloud-front-crest`, `.ct-stop-cloud-front-mid`, `.ct-stop-surface-canvas` → `var(--surface-canvas)`), melting invisibly into `#F4F6FA` in Light Mode and `#08090D` (moonlit slate `#CBD5E1 → #475569 → var(--surface-canvas)`) in Dark Mode — eliminating the jarring white-bar failure mode in Dark Mode.
- Reserves `+57px` clearance below the train wheels on Desktop (`1440×900`) and `+31px` on Portrait Mobile (`390×844`) so Tomato's floating `"Tin nhắn"` pill (`FloatingMessagesLauncher`, `z-30`) rests cleanly inside the soft lower cloud fade without obscuring any carriage, wheel, or character.

---

### 2.3 Full-Central-Area Layout & Responsive Mobile Camera (`christmas-train-scene.tsx`)

- **Edge-to-Edge Central Framing Without Editing `app-shell.tsx`:**
  - `.ct-stage` anchors with `fixed top-14 right-0 left-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 md:left-[72px] md:bottom-0`.
  - Sits strictly beneath all TOMATO chrome (`AppTopBar` `z-40`, desktop hover-expand `AppLeftSidebar` `z-30`, mobile bottom nav `z-30`, `FloatingMessagesLauncher` `z-30`, modals `z-[60]`, active WebRTC call screens `z-[70]`).
  - Zero rounded corners, zero side/bottom whitespace margins, zero horizontal or vertical scrollbars (`scrollWidth === innerWidth` verified on both `1440×900` and `390×844`).
- **Desktop & Ultrawide (`>= 640px`):** Full-bleed panorama, snow, and clouds edge-to-edge; centered heroic 4-carriage train capped at `max-w-[1180px]` with damped mouse-tracked 2.5D pointer depth across all 3 Z-planes (`-4px` to `-20px` background parallax, `+5px` train plane, `+13px` cloud plane).
- **Portrait Mobile (`< 640px`):** `WinterPanoramaEngine` automatically switches `trainTrackEl` to `width: 225%` so every character remains crisp and readable rather than shrinking to tiny unreadable icons. A smooth `20s` sinusoidal auto-pan sweeps from Locomotive → Snowmen → Locomotive, while users can horizontally drag/swipe at any time (`10px` drag threshold + `touch-pan-y` preserving vertical gesture conventions, resuming auto-pan `3.5s` after release).

---

### 2.4 Zero-Asset Procedural Web Audio Christmas Music-Box (`christmas-music-box.ts`)

- Uses TOMATO's existing `getBrowserAudioContextConstructor()` (`src/lib/audio-context.ts`) — zero `.mp3`/`.ogg` files, 100% offline, CSP-safe, safe to instantiate in Node/SSR/Vitest.
- **Pure Christmas Music Only (Zero Train / Whistle / Wind SFX):** Synthesizes a cozy music-box / celesta timbre per note (warm `sine` fundamental + `triangle` octave tine shimmer + delicate 3rd-harmonic `sine` bell chime + soft `sine` harmony accompaniment routed through a `3400 Hz` lowpass warmth filter at `MASTER_VOLUME = 0.16`).
- **4 Public-Domain Traditional Carols (Auto-Cycling with `1.35s` breath between songs):**
  1. _Jingle Bells_ (`132 BPM`)
  2. _We Wish You a Merry Christmas_ (`138 BPM`)
  3. _Silent Night_ (`92 BPM`)
  4. _Deck the Halls_ (`126 BPM`)
- **Timing & Controls:** Lookahead Web Audio scheduler (`75 ms` interval scheduling `220 ms` ahead on `ctx.currentTime`) avoids JS timer jitter. Controlled by a single compact `44×44px` icon-only corner toggle (`Volume2` / `VolumeX`, `aria-pressed`, localized VI/EN `aria-label` & `title`), **muted by default**, advancing to the next melody on re-enable, auto-suspending when off-screen or hidden, and closing `AudioContext` on unmount.

---

### 2.5 Performance, GPU Profiling & Visual Polish Fixes Applied During Session

Following initial implementation and live user/browser inspection, **5 major GPU/FPS bottlenecks**, **1 React 19 hydration bug**, and **5 visual polish issues** were systematically diagnosed and fixed:

| Category          | Issue Found                                                                                                                                                                                                                 | Exact Fix Applied                                                                                                                                                                                                                                                                                                                                          |
| :---------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **GPU / FPS #1**  | `filter="url(#ct-soft-shadow)"` (`<feDropShadow>`) on all 4 animated carriages caused 60 FPS offscreen Gaussian blur re-rasterization in Chrome/Skia.                                                                       | Removed `<filter id="ct-soft-shadow">` completely; replaced with zero-cost baked `<ellipse>` chassis shadows. Verified by SSR test guard (`expect(html).not.toContain('feDropShadow')`).                                                                                                                                                                   |
| **GPU / FPS #2**  | 60 FPS `setPointer` and `setMobilePan` React state updates triggered full React reconciliations across ~1,000 SVG nodes every frame.                                                                                        | Replaced with direct DOM ref transforms (`trainPlaneEl`, `trainTrackEl`, `cloudPlaneEl`) inside `WinterPanoramaEngine`'s single `requestAnimationFrame` loop + `React.memo` on train & cloud components (**0 React re-renders/sec** during motion).                                                                                                        |
| **GPU / FPS #3**  | Four `2400px`-wide DOM SVG parallax tracks (with animated Ferris wheel inside scrolling village SVG) caused continuous multi-megapixel SVG re-rasterization.                                                                | Consolidated entire Plane 1 panorama + rotating Ferris wheel sprite + back snowfall into one offscreen-baked Canvas 2D engine (`~12 drawImage()` blits/frame, DPR capped at `1.5×`).                                                                                                                                                                       |
| **GPU / FPS #4**  | Full-viewport `mix-blend-mode: overlay` paper-grain div forced full-screen GPU framebuffer readback every frame.                                                                                                            | Removed the full-screen blend-mode overlay and added `contain: layout style paint` on `.ct-stage`.                                                                                                                                                                                                                                                         |
| **GPU / FPS #5**  | Thermal / background drain and React 19 `react-hooks/set-state-in-effect` lint error.                                                                                                                                       | Enforced `IntersectionObserver` (`threshold: 0.05`) + `visibilitychange` (`data-paused="true"`) + `prefers-reduced-motion: reduce` freezing all loops, CSS animations, and audio; eliminated synchronous `setState` inside effects.                                                                                                                        |
| **Hydration Bug** | Runtime `Math.sin`/`Math.cos` on Ferris wheel spokes diverged by 1 ULP between Node SSR (`-45.0333209967908`) and Chrome V8 (`-45.03332099679079`).                                                                         | Replaced with pre-rounded constants and `roundCoord()` (`Math.round(v * 100) / 100`) on `SpokedWheel`; added SSR regression assertion `expect(html).not.toMatch(/\d+\.\d{6,}/)`.                                                                                                                                                                           |
| **Visual Polish** | Initial Chrome verification caught mobile `preserveAspectRatio="none"` stretching, mountain loop tile slicing seams, low desktop fairy-light contrast against white snow, hard aurora edges, and desktop wheel over-burial. | Switched to fixed natural-aspect Canvas 2D seamless tiling, vertical-gradient feathered aurora, repositioned fairy-light garlands onto crimson wagon walls with brighter `r=4.3` bulbs & halos, balanced mobile/desktop wheel-to-cloud overlap (`mb-[64px] sm:mb-[78px] md:mb-[86px]`), and positioned sun/moon clear of viewport edges and corner button. |

---

### 2.6 Self-Service Isolation & Complete File Inventory

Every seasonal file lives strictly inside `src/components/seasonal/` (zero edits to `globals.css`, `app-shell.tsx`, `headers.ts`, `package.json`, or `src/lib/i18n/messages/**`):

| File                                                                 | Role                                                                                                                                                       |
| :------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/seasonal/config.ts`                                  | Single static boolean master switch (`export const ENABLE_CHRISTMAS_HOME_SCENE = true;`). Setting to `false` tree-shakes the entire scene out of `/`.      |
| `src/components/seasonal/christmas-train/REMOVE_ME.md`               | Self-service 5-second disable and 30-second permanent deletion checklist.                                                                                  |
| `src/components/seasonal/christmas-train/i18n.ts`                    | Self-contained VI/EN accessibility labels (`getChristmasSceneLabels`) with 0% technical jargon (keeps `src/lib/i18n/messages/*` untouched).                |
| `src/components/seasonal/christmas-train/winter-panorama-engine.ts`  | Pure non-`'use client'` TypeScript offscreen-baked Canvas 2D panorama, 3-depth snow pool, 400 ms theme crossfade, and direct-DOM transform controller.     |
| `src/components/seasonal/christmas-train/christmas-music-box.ts`     | Pure non-`'use client'` Web Audio procedural music-box synth cycling 4 public-domain Christmas carols.                                                     |
| `src/components/seasonal/christmas-train/christmas-train-layer.tsx`  | Filter-free articulated 4-carriage / 7-character SVG train with joint pivots, Dark-Mode headlight & fairy lights, and hover/tap sparkle boosts.            |
| `src/components/seasonal/christmas-train/foreground-cloud-layer.tsx` | Full-bleed bottom puffy cloud SVG fading seamlessly into `var(--surface-canvas)` in both Light and Dark modes.                                             |
| `src/components/seasonal/christmas-train/christmas-train.css`        | Scoped CSS custom properties (matching Tomato's zero-FOUC `.dark` and `[data-theme='system']` selectors) and GPU-composited train animations.              |
| `src/components/seasonal/christmas-train/christmas-train-scene.tsx`  | Full-central-area orchestrator wiring `WinterPanoramaEngine`, `ChristmasMusicBox`, observers, swipe/pointer listeners, and corner sound button.            |
| `src/components/home/authenticated-home.tsx`                         | Minimal 3-line gate (`if (ENABLE_CHRISTMAS_HOME_SCENE) return <ChristmasTrainScene />;`), falling back to the original `"Coming soon!"` card.              |
| `tests/unit/christmas-train-scene.test.ts`                           | 6 unit/SSR tests guarding full-area positioning, zero `<feDropShadow>` / blend-mode readback, float hydration safety, snow pool, music-box, and isolation. |
| `tests/security/m6-product-upgrade-security.test.ts`                 | Updated line 528 assertion to match `/Tính năng này sắp có!\|data-seasonal-scene="christmas-train"/` so it stays green both now and after removal.         |
| `eslint.config.mjs`, `.prettierignore`, `tsconfig.json`, `AGENTS.md` | Excluded `.agents/**` (and `public/references` in Prettier) across all CI tooling and codified full-repo CI parity in `AGENTS.md` Section 2.               |

---

### 2.7 GitHub Actions CI Remediation — Commit `4c5f506`

- **Root Cause:** After committing `.agents/skills/` in `00ba71d` (per user selection), GitHub Actions `npm run lint` (`eslint .`) failed with `17 errors` and `22 warnings` inside third-party skill scripts (`@typescript-eslint/no-require-imports` on `.cjs`/`.js` scripts and unused template helpers in `generator_template.js`). Inspecting `.github/workflows/ci.yml` also revealed `npm run format:check` (`prettier --check .`) ran immediately after lint and flagged `.agents/**` plus 7 unformatted source/test files.
- **Fix Applied:**
  1. Added `'.agents/**'` to `globalIgnores` in `eslint.config.mjs`.
  2. Added `.agents` and `public/references` to `.prettierignore`.
  3. Added `".agents"` to `exclude` in `tsconfig.json`.
  4. Formatted all 7 flagged files (`app-left-sidebar.tsx`, `change-password-card.tsx`, `button.tsx`, `christmas-music-box.ts`, `christmas-train-layer.tsx`, `winter-panorama-engine.ts`, `christmas-train-scene.test.ts`) with Prettier.
  5. Added the **Full CI Parity & `.agents/**` Exclusion** invariant to Section 2 of `AGENTS.md`.

---

## 3. Potential Pitfalls & Invariants to Watch Out For

1. **Never Reintroduce SVG `<feDropShadow>` or Full-Screen `mix-blend-mode: overlay`:**
   - **Pitfall:** Putting an SVG `<filter>` (`<feDropShadow>`, `<feGaussianBlur>`, `<feTurbulence>`) on an ancestor of animated SVG nodes forces Chrome/Skia to re-rasterize and blur offscreen textures at 60 FPS; full-viewport `mix-blend-mode: overlay` triggers a full-screen GPU framebuffer readback every frame.
   - **Rule:** Keep `christmas-train-layer.tsx` strictly filter-free using baked `<ellipse>` shadows. `tests/unit/christmas-train-scene.test.ts` enforces `not.toContain('feDropShadow')` and `not.toContain('mix-blend-mode:overlay')`.

2. **Never Drive 60 FPS Motion via React `useState`:**
   - **Pitfall:** Calling `setState` inside `requestAnimationFrame` or `onPointerMove` reconciles the ~350-node SVG train tree 60 times/sec and spikes main-thread frame time.
   - **Rule:** Keep all high-frequency transforms (`trainPlaneEl`, `trainTrackEl`, `cloudPlaneEl`) driven strictly via direct DOM refs inside `WinterPanoramaEngine`'s single `requestAnimationFrame` loop, and keep `MemoChristmasTrainLayer` / `MemoForegroundCloudLayer` wrapped in `React.memo`.

3. **React `#441` Guard — No Lowercase Function Exports in `'use client'` Files:**
   - **Pitfall:** `tests/security/m6-product-upgrade-security.test.ts` scans all `'use client'` files in `src/` and fails if any exports a camelCase function (`export function foo()`).
   - **Rule:** Keep all pure helpers (`getChristmasSceneLabels`, `WinterPanoramaEngine`, `ChristmasMusicBox`, `ENABLE_CHRISTMAS_HOME_SCENE`) in non-`'use client'` `.ts` modules; `'use client'` `.tsx` files may export only PascalCase React components and types.

4. **React 19 Hydration Safety (1-ULP Floating-Point Drift):**
   - **Pitfall:** Calling transcendental math (`Math.sin`, `Math.cos`, `Math.tan`) or unrounded floats inside JSX SVG attributes during SSR causes 1-ULP string mismatches between Node.js `libm` and browser V8 (`-45.0333209967908` vs `-45.03332099679079`), throwing React hydration errors.
   - **Rule:** Always precompute/round geometric attributes to 2 decimal places (`roundCoord()`) and keep `expect(html).not.toMatch(/\d+\.\d{6,}/)` in `tests/unit/christmas-train-scene.test.ts`.

5. **React 19 Compiler Lint Rule (`react-hooks/set-state-in-effect`):**
   - **Pitfall:** Calling `setState(...)` synchronously inside a `useEffect` body fails ESLint (`react-hooks/set-state-in-effect`).
   - **Rule:** Subscribe to external browser events (media queries, `visibilitychange`, `IntersectionObserver`, `ResizeObserver`) with callbacks or mutate DOM refs directly instead of synchronous `setState` inside `useEffect`.

6. **Strict Production CSP & No WebAssembly Relaxation:**
   - **Pitfall:** Introducing Rive (`@rive-app/react-webgl2`) or WASM modules without updating CSP breaks in production; adding `'wasm-unsafe-eval'` or `'unsafe-eval'` fails `tests/unit/security-http-cookies-headers.test.ts`.
   - **Rule:** Keep `src/core/security/headers.ts` untouched (`tests/unit/christmas-train-scene.test.ts` explicitly asserts `headers.ts` does not contain `wasm-unsafe-eval`).

7. **App Chrome `z-index` Contract & `"Tin nhắn"` Clearance:**
   - **Pitfall:** Raising `.ct-stage` above `z-10` will cover `AppLeftSidebar` (`z-30`, including its `232px` desktop hover expansion), mobile bottom nav (`z-30`), and `FloatingMessagesLauncher` (`z-30`). Lowering train `mb-*` below `md:mb-[86px]` / `mb-[64px]` risks overlapping the bottom wheels with `"Tin nhắn"` or over-burying wheels behind the cloud crests.
   - **Rule:** Keep `.ct-stage` at `z-10` (`fixed top-14 right-0 left-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] md:left-[72px] md:bottom-0`), corner audio toggle at `z-40` inside the isolated stacking context of `.ct-stage` (so it stays below `AppTopBar` popovers and `z-[60]`/`z-[70]` overlays), and maintain cloud/train vertical spacing.

8. **`m6-product-upgrade-security.test.ts` Post-Removal Continuity:**
   - **Pitfall:** If someone replaces the regex in `m6-product-upgrade-security.test.ts` with a direct import from `src/components/seasonal/config.ts`, deleting `src/components/seasonal/` after Christmas would break that security test.
   - **Rule:** Keep the decoupled regex check `/Tính năng này sắp có!|data-seasonal-scene="christmas-train"/` in `tests/security/m6-product-upgrade-security.test.ts` so the test passes automatically regardless of whether the seasonal folder exists.

9. **Canvas 2D Browser Compatibility (`ctx.roundRect`):**
   - **Pitfall:** Relying on newer Canvas 2D methods like `ctx.roundRect()` can fail in older browsers or minimal test mocks.
   - **Rule:** Draw rounded shapes in `winter-panorama-engine.ts` with standard `arc` / `lineTo` / `quadraticCurveTo` paths.

10. **Full-Repo CI Parity & Prettier Scanning of `public/summaryreports/`:**
    - **Pitfall:** Running only narrowed paths like `npx eslint src tests` misses issues that GitHub Actions catches via `npm run lint` (`eslint .`) and `npm run format:check` (`prettier --check .`). Notably, `.prettierignore` excludes `.agents` and `public/references`, **not** `public/summaryreports/` — so any Markdown report added to `public/summaryreports/` must be Prettier-formatted before committing.
    - **Rule:** Always run the exact full-repo commands (`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`) before pushing, and never put secrets, tokens, or real PII inside `public/summaryreports/` (files under `public/` are statically served by Next.js).

11. **Windows Local Build & Git Sandbox Note:**
    - **Pitfall:** On Windows, Next.js `16.4.6` Turbopack creates NTFS directory junctions for `serverExternalPackages` (`@node-rs/argon2`, `@ably/pubsub-server`), which fails with `os error 5` (`Access is denied`) inside restricted sandboxes; Git index locks (`.git/index.lock`) similarly require write access outside the sandbox.
    - **Rule:** Run `npm run build` and user-requested Git write operations with appropriate host permissions when sandbox NTFS junction/lock restrictions occur.

---

## 4. Operational Workflows & Runbooks

### 4.1 Instant Post-Christmas Disable (5 Seconds, Zero Bundle Cost)

1. Open `src/components/seasonal/config.ts` and change:
   ```ts
   export const ENABLE_CHRISTMAS_HOME_SCENE = false;
   ```
2. Next.js Turbopack tree-shakes the entire Christmas scene out of `/` (`0 KB` shipped) and immediately restores the original `"Coming soon!"` card (`t('common.comingSoon')`).
3. Run `npm run typecheck && npm run lint && npm run format:check && npm test` to verify everything remains green.

### 4.2 Complete Permanent Post-Christmas Deletion (30 Seconds)

Follow `src/components/seasonal/christmas-train/REMOVE_ME.md`:

1. Delete the entire isolated folder:
   - `src/components/seasonal/`
2. Delete the standalone unit test:
   - `tests/unit/christmas-train-scene.test.ts`
3. In `src/components/home/authenticated-home.tsx`, remove:
   - The `ChristmasTrainScene` and `ENABLE_CHRISTMAS_HOME_SCENE` imports
   - The 3-line `if (ENABLE_CHRISTMAS_HOME_SCENE) { return <ChristmasTrainScene />; }` block
4. Zero edits are required in `globals.css`, `app-shell.tsx`, `headers.ts`, `package.json`, `src/lib/i18n/messages/**`, or `tests/security/m6-product-upgrade-security.test.ts`.
5. Run the full CI parity suite below to confirm clean deletion.

### 4.3 Tuning Visuals, Animation Timing, or Melodies

- **Adjust Parallax Speeds / Snow Density / DPR Cap:** Edit constants at the top of `src/components/seasonal/christmas-train/winter-panorama-engine.ts` (`SPEED_CLOUDS`, `SPEED_MOUNTAINS`, `SPEED_VILLAGE`, `SPEED_PINES`, `DEFAULT_SNOW_COUNT`, `MAX_DPR`).
- **Adjust Train Colors, Characters, or Dark-Mode Lights:** Edit `src/components/seasonal/christmas-train/christmas-train-layer.tsx` and `christmas-train.css` (keep every wheel/limb animation strictly `transform`/`opacity` around local `(0, 0)` pivots, keep `<feDropShadow>` absent, and round any computed SVG coordinates via `roundCoord()`).
- **Add or Modify Christmas Carols:** Edit `CHRISTMAS_MELODIES` and `NOTE_FREQUENCIES` in `src/components/seasonal/christmas-train/christmas-music-box.ts` (stick strictly to public-domain melodies and verify all note/harmony names via `tests/unit/christmas-train-scene.test.ts`).

### 4.4 Mandatory Pre-Push Verification Sequence

Per Section 2 of `AGENTS.md`, run the exact repo-wide CI commands before committing or pushing any change:

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

### 4.5 Local Manual Visual & Interactive Verification Checklist (`npm run dev` at `http://localhost:3000`)

- **Full-Central-Area Coverage (Desktop `1440×900` & Ultrawide):** Sign in and open `/` → confirm the winter scene fills 100% between the top bar, `72px` left sidebar, right edge, and bottom edge with zero rounded card borders, zero whitespace margins, and zero scrollbars; hover over the left sidebar to confirm it expands smoothly (`232px`) over the scene.
- **Light & Dark Mode Transitions:** Switch theme in `/settings/display` (`Light` ↔ `Dark` ↔ `System`) → confirm `400 ms` smooth Canvas + CSS crossfade; in Dark Mode verify feathered aurora, twinkling stars, crescent moon, warm amber village windows, glowing Ferris wheel, angled locomotive headlight cone, luminous red-wall fairy lights, and seamless dark-moonlit bottom cloud fade with zero white stripe.
- **Floating `"Tin nhắn"` Clearance:** Confirm the `"Tin nhắn"` pill rests cleanly inside the bottom fading cloud band with clear vertical separation below all train wheels and snowmen on both Desktop and Mobile.
- **Interactive Carriages & Pure Christmas Music:** Hover/click each of the 4 carriages → confirm faster waving, sparkle burst, and extra steam puff. Click the top-right sound icon (`44×44px`) → confirm cozy music-box carols play (no train/snow SFX), cycle cleanly across songs, suspend when switching browser tabs, and stop immediately when muted.
- **Portrait Mobile (`360px`–`430px`):** Confirm automatic `225%` train zoom with crisp legible characters, smooth horizontal auto-pan, finger-tracked horizontal swipe without breaking vertical touch behavior, and flush fit above the mobile bottom navigation bar.
- **Reduced Motion & Offscreen Pause:** Enable OS/DevTools `prefers-reduced-motion: reduce` → confirm static crisp winter diorama with all loops paused (`data-reduced-motion="true"`).
