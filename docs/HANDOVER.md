# TOMATO — Master Engineering & Architecture Handover

> **Baseline Commit:** `bec7329` (`2026-12-11` — Cinema FK fix, mobile image staging hardening, slide-over Chat Info) · **Target Scale:** Personal, production-grade social platform (`< 1,000` users) on a **$0 lifetime free-tier** budget.  
> **Ground-Truth Priority:** Live code (`src/`, `tests/`, `package.json`, `vercel.json`, `src/core/db/migrations/0000`–`0016`) + this handover + `AGENTS.md` + `.agents/rules/*.md` + `graphify-out/`. Treat `docs/phase1/`, `docs/phase2/`, and `docs/archive/summaryreports/` strictly as historical context.

---

## 1. Project Overview & Architectural Philosophy

**TOMATO** is a security-first, commercial-grade social web application built as a **Modular Monolith** on **Next.js 16 (App Router)**, **React 19**, **TypeScript 6 (`strict: true`)**, **PostgreSQL 16 + Drizzle ORM + Row-Level Security (RLS)**, and **Redis**. It combines private social networking, zero-knowledge end-to-end encrypted (E2EE) direct messaging and personal journaling, WebRTC P2P calling, synced Watch-Together YouTube cinema with mesh voice chat, WebGL2/HTML5 mini-games, an interactive 3D Science Museum (Human Evolution Archive), and bilingual Vietnamese/English UX.

### Core Architectural Pillars
1. **API-First Modular Monolith (Mobile-Ready):** Route Handlers under `src/app/api/v1/**` only enforce HTTP, 3-layer CSRF, rate limiting, and Zod validation, then call domain services in `src/modules/**` and return allowlisted DTOs. **Never put core domain logic in Next.js Server Actions.**
2. **Defense-in-Depth Security (OWASP Top 10:2025):** Centralized ReBAC `.policy.ts` modules returning uniform `404 NOT_FOUND` on denied/blocked resources **plus** PostgreSQL 16 RLS enforced on 21 tables (verified under `NOBYPASSRLS` roles).
3. **Lifetime `$0` Budget via Ports & Adapters:** Every external dependency (`EmailProvider`, `CaptchaProvider`, `RedisClient`, `MediaStorageProvider`, `RealtimeProvider`, `TurnCredentialProvider`, `VideoMetadataProvider`) sits behind an interface in `src/core/**` with a local/in-memory adapter so `npm run dev`, `npm test`, and `npm run build` run **100% offline without `.env.local`**.
4. **Unconstrained Client-Heavy Innovation:** Leverage zero-cost browser-native tech (WebCrypto, WebRTC `DTLS-SRTP`, PixiJS v8 WebGL2 custom shaders, Three.js / React Three Fiber v9 `THREE.AgXToneMapping` + Selective HDR Bloom + custom GLSL Strata-Weave & living biome shaders, Canvas 2D + SVG, Web Workers, IndexedDB, procedural Web Audio) while preserving strict production CSP (zero `'unsafe-eval'`; `'wasm-unsafe-eval'` + `connect-src blob:` scoped strictly to `/science_museum/**` for self-hosted `MeshoptDecoder` & embedded GLB textures), dynamic `ssr: false` loading, and full CI parity.
5. **Commercial Zero-Jargon UX:** Clean, responsive, bilingual (`vi` default, `en`) UI with **0% technical jargon** (never expose _E2EE, AES-256-GCM, WebRTC, BOLA, RLS, Turnstile, Ably, Drizzle, M0–M13_ or debug controls to end users).

---

## 2. Complete Feature Map (10 Domain Modules + Cross-Cutting Systems)

| Module (`src/modules/*`) | Page Routes (`src/app/`) | API Prefix (`/api/v1/...`) | Primary Tables | Key Capabilities |
| :--- | :--- | :--- | :--- | :--- |
| **`auth`** | `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/settings/security`, `/settings/devices`, `/settings/account` | `/auth/*` | `users`, `auth_identities`, `sessions`, `verification_tokens`, `audit_logs` | 13+ signup, 6-digit email OTP, Argon2id + multi-version pepper rotation, Turnstile fail-closed, `(email+IP)` brute-force backoff + atomic 50-fail lockout, JWT 15m AT + opaque 256-bit RT rotation (`family_id` reuse detection via `pg_advisory_xact_lock`), 2-step password change (`__Host-tomato_pwd_ticket`), device session history & revocation. |
| **`profile`** | `/u/[handle]`, `/profile/edit`, `/settings/profile`, `/settings/privacy` | `/users/*` | `users`, `user_handle_history` | NFKC lowercase `@handle` with reserved-word blocks & 14-day handle hold; `pg_trgm` + `varchar_pattern_ops` user search (never searches email); `react-easy-crop` + `sharp` 512×512 WebP avatar pipeline (magic bytes, no SVG, EXIF/GPS stripped); private account & privacy toggles; IANA timezone setting (`/users/me/timezone`). |
| **`social`** | `/u/[handle]`, `/settings/privacy` | `/social/*` | `follows`, `blocks` | Follow state machine (`none → requested → following`) with transactional counters; approve/decline follow requests; remove followers; bidirectional blocking that immediately severs follows, notifications, active calls, and cinema rooms with uniform `404` invisibility. |
| **`notifications`** | TopBar bell (`NotificationBell`) | `/notifications/*` | `notifications` | Real-time push notifications (`dedupe_key` deduplication), mark-read & delete endpoints, synced over user-scoped realtime channels. |
| **`presence`** | Chat headers & avatars | `/presence/*` | Redis TTL keys | Single-key Redis `presence:{userId}` (`TTL 7 days` / `604,800s`), `60s` client heartbeats, `105s` (`105_000ms`) online threshold with coarse recency buckets and **100% server-enforced symmetry** (`canViewTargetPresence`). |
| **`chat`** | `/messages`, global `FloatingMessagesWidget` | `/conversations/*`, `/messages/*`, `/e2ee/*`, `/media/local/chat/*` | `user_e2ee_devices`, `user_e2ee_key_backups`, `conversations`, `conversation_participants`, `messages`, `message_user_deletions`, `message_attachments`, `message_pins`, `message_reactions` | 1-on-1 Zero-Knowledge E2EE (`ECDH`/`ECDSA P-256` + `HKDF-SHA256` + `AES-256-GCM` + AAD), `extractable: false` IndexedDB keystore, Safety Numbers (collapsible in slide-over `ChatInfoDrawer`), 6-digit PIN sync key backup (`PBKDF2 >= 600,000` + `is_sync_key`), email OTP PIN reset, `pending` message requests (text-only, ≤3 msgs, ≤5 strangers/day), server-enforced 5-minute edit (≤5x) & unsend window, delete-for-me, clear-thread, eagerly prepared HD image & voice E2EE attachments via direct Blob upload tokens, replies, single-grapheme reactions, pins, forwarding, conversation pin/mute, symmetric read receipts. |
| **`calls`** | Global `GlobalCallOverlay` (`IncomingCallDialog`, `ActiveCallScreen`) | `/calls/*` | `call_sessions` | 1-on-1 WebRTC P2P (`DTLS-SRTP`) voice & video calls in `primary` conversations only; server-minted ephemeral Metered TURN credentials (TTL ≤15m, STUN fallback); 30s heartbeats, `pagehide` `keepalive` teardown, 45s ring timeout & 120s stale auto-sweep, mid-call audio→video upgrade, hardware camera LED shutoff (`replaceTrack(null)` + `track.stop()`), decline cooldown, instant teardown on block, automatic `call_event` history cards. |
| **`games`** | `/games`, `/games/sudoku`, `/games/flappy-orbs` | `/games/sudoku/*`, `/games/flappy-orbs/*` | `sudoku_games`, `sudoku_records`, `flappy_orbs_runs`, `flappy_orbs_records` | **Sudoku:** Generator/solver engine (`src/lib/sudoku/engine.ts`), Auto Note candidate helper, personal records & leaderboards. **Flappy Orbs:** PixiJS v8 WebGL2 renderer with custom GLSL sky/water/orb shaders, **11 biomes** (`city`..`christmas`), **10 orb skins** (`rainbow_prism`..`holiday_ornament`), procedural Web Audio, 120Hz deterministic physics with **server-side anti-cheat input replay**, personal records & leaderboards. |
| **`diary`** | `/diary` | `/diary/*`, `/media/local/diary/*` | `diary_entries`, `diary_images`, `diary_storage_deletions` | Zero-Knowledge E2EE Private Diary ("Dear Diary") sharing the user's E2EE sync key/PIN infrastructure; client-side Web Worker image resizing/EXIF stripping + ThumbHash placeholders; crash-safe IndexedDB drafts (`diary-draft-store.ts`); client-side local search; bounded timezone-aware calendar (`diary-time.ts`); anytime editing; transactional blob deletion outbox drained nightly. |
| **`cinema`** | `/cinema`, `/cinema/[roomPublicId]` | `/cinema/*` | `cinema_rooms`, `cinema_room_members`, `cinema_queue_items`, `cinema_chat_messages` | Zero-hosting Synced Watch-Together YouTube Cinema (IFrame API + drift-corrected `sync-engine.ts`), shared playlist queue + reorder, invite codes (rotate/join-by-code), WebRTC **mesh voice lounge** (`voice-mesh-engine.ts`), live chat + Canvas flying danmaku overlay (`danmaku-engine.ts`) + reactions, host kick/end, mutual-follow/invite access control, automatic eviction on block. |
| **`science-museum`** *(client-driven)* | `/science_museum`, `/science_museum/human` *(outside `AppShell`)* | *(none — 100% static self-hosted assets + client state)* | *(none — `localStorage` `tomato_museum_progress_v1`)* | **Tomato Science Museum — Human Evolution:** Interactive 3D archive (5-Act 25s Cosmic Intro → 11 full-color PBR living dioramas baked in Blender 5.3 Cycles + `NumPy` ORM & 34 hotspots with `hoverTeaser` → Orbital Night-Earth Outro) with single persistent `<Canvas>`, `THREE.AgXToneMapping` + `RoomEnvironment` PMREM, built-in Selective HDR Bloom (`EffectComposer` + `UnrealBloomPass` + `OutputPass`), 11 Cinematic Per-Biome Sky/Light rigs, `BiomeEnvironment` + `DioramaAnimator`, **Strata-Weave** (~3.2s) Dual-Slot Handoff, self-hosted `MeshoptDecoder` (`EXT_meshopt_compression` + lossless WebP data maps), Editorial Frameless HUD, interactive branching Evolution Map (11 exhibits + 5 hominin branches), 100% procedural Web Audio (`0` audio files), automatic-only 2D Reading Mode fallback (`unsupported` / `context-lost`), and accessible `CreditsDialog` (`public/science-museum/credits.json`). |

### Cross-Cutting Systems
- **Bilingual i18n (`vi` Default / `en`):** Zero-flash SSR cookie `tomato_locale` (`src/lib/i18n/config.ts`) loaded in `src/app/layout.tsx` → `LocaleProvider`. 12 strongly typed message namespaces under `src/lib/i18n/messages/{vi,en}/`: `auth`, `calls`, `cinema`, `common`, `diary`, `errors`, `games`, `messages`, `museum`, `navigation`, `profile`, `settings` (plus lazy-loaded exhibit narratives under `src/lib/science-museum/exhibits/human/content/{vi,en}.ts`). Backend error codes are translated client-side via `src/lib/i18n/error-translator.ts`.
- **Display Themes (`light` / `dark` / `system`):** Zero-FOUC SSR cookie `tomato_ui_prefs` (`src/lib/ui-preferences.ts`) applied directly to `<html className data-theme>` before hydration, paired with `DisplayPreferencesProvider` and `/settings/display`.
- **2.5D Christmas Train Seasonal Scene (`/`):** Isolated under `src/components/seasonal/christmas-train/` (edge-to-edge full-screen `fixed inset-0 z-10` Canvas 2D winter panorama + articulated SVG train + foreground clouds + procedural Web Audio music box with toggle cleanly offset below `[☰ MENU]`). Instant disable via `ENABLE_CHRISTMAS_HOME_SCENE = false` in `src/components/seasonal/config.ts`; full 30-second deletion checklist in `src/components/seasonal/christmas-train/REMOVE_ME.md`.
- **Vercel Scheduled Cleanup Jobs (`vercel.json`):** Managed by `@vercel/schedules` (`schedule/v1beta`, `sin1` region):
  - `diary-cleanup` (`0 3 * * *` → `src/app/api/schedules/diary-cleanup/route.ts`): drains `diary_storage_deletions` outbox & purges abandoned pending diary uploads (>2h).
  - `cinema-cleanup` (`0 4 * * *` → `src/app/api/schedules/cinema-cleanup/route.ts`): closes idle rooms & purges expired ended cinema rooms.
  - Both enforce defense-in-depth outside Vercel (`process.env.VERCEL !== '1'` requires `Authorization: Bearer <CRON_SECRET>` via `timingSafeEqual`).

---

## 3. Tech Stack, Request Lifecycle & Engineering Techniques

### Verified Core Dependencies (`package.json`, Node `24.x`)
| Category | Packages & Versions |
| :--- | :--- |
| **Framework & Language** | `next@16.4.6` (App Router, `src/proxy.ts`), `react@19.3.1`, `react-dom@19.3.1`, `typescript@6.0.2` (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`) |
| **Database & Cache** | `drizzle-orm@0.45.4`, `drizzle-kit@0.31.11`, `pg@8.23.1`, `@upstash/redis@1.41.0`, `ioredis@6.0.0`, `uuidv7@1.2.1` |
| **Validation, Crypto & Media** | `zod@4.6.7` (jitless mode), `@node-rs/argon2@2.2.2`, `jose@6.2.18`, `sharp@0.35.5`, `file-type@22.3.0`, `react-easy-crop@6.2.5` |
| **UI, Graphics & Realtime** | `tailwindcss@4.3.5`, `tw-animate-css@1.4.0`, `lucide-react@1.77.0`, `@radix-ui/*` (checkbox, dropdown-menu, label, slot, tooltip), `class-variance-authority@0.7.1`, `@fontsource/space-grotesk`, `@fontsource/be-vietnam-pro`, `@fontsource/jetbrains-mono` (self-hosted `.woff2`), `pixi.js@^8.23.0`, `three@^0.187.0`, `@react-three/fiber@^9.8.2`, `@react-three/drei@^10.7.9`, `gsap@^3.15.1`, `maath@^0.10.8`, `zustand@^5.1.0`, `@ably/pubsub-server@^3.2.0`, `@ably/pubsub-device@^3.2.0` |
| **Infra, Ops, Asset Pipeline & Testing** | `@vercel/blob@2.9.0`, `@vercel/schedules@^0.0.3`, `nodemailer@10.6.1`, `pino@10.4.0`, `@sentry/nextjs@11.16.0`, `vitest@5.1.1`, `eslint@10.15.0`, `prettier@3.10.1`; dev-only museum pipeline: `@gltf-transform/{core,extensions,functions}@^4.5.1`, `meshoptimizer@^1.3.0` (Node scripts only), `leva@^0.10.1` (dev-only `?tune=1`, `0 bytes` in production) |

`next.config.ts` sets `poweredByHeader: false`, marks `@node-rs/argon2`, `sharp`, `pino`, `pino-pretty`, `nodemailer`, and `@ably/pubsub-server` in `serverExternalPackages`, and configures immutable long-term caching (`Cache-Control: public, max-age=31536000, immutable`) on `/science-museum/:path*` plus short SWR caching (`max-age=3600, stale-while-revalidate=86400`) on `/science-museum/credits.json`. All API routes needing native/socket packages declare `export const runtime = 'nodejs'`.

### Request Pipeline & Layering
```
Browser (React 19 + authFetch + HttpOnly Cookies + X-CSRF-Token)
  → src/proxy.ts (Next.js 16 Proxy: per-request 128-bit CSP nonce, Security Headers, no-store, cookie gate)
  → src/app/api/v1/** (runtime='nodejs', enforceCsrfAndOrigin, byte-bounded JSON parse, Zod .strict())
  → src/modules/<domain>/*.service.ts (RateLimiter/Redis guards → *.policy.ts Deny-by-Default ReBAC)
  → src/modules/<domain>/*.repository.ts (withRlsContext(actorId) + Drizzle ORM on PostgreSQL 16)
  → Allowlisted DTO → createAuthJsonResponse (Cache-Control: no-store) + RealtimeProvider fan-out
```

### Ports & Adapters (`src/core/**`)
| Port | Production (`$0` Free Tier) | Local / Offline / Test Adapter | Location |
| :--- | :--- | :--- | :--- |
| `RedisClient` | Upstash Redis REST (`upstash-adapter.ts`) | Docker TCP `ioredis` (`local-adapter.ts`) | `src/core/redis/` |
| `EmailProvider` | Gmail SMTP TLS / Brevo REST v3 | Mailpit SMTP / in-memory capture | `src/core/email/` |
| `CaptchaProvider` | Cloudflare Turnstile (fail-closed, blocks dummy keys in prod) | Official Cloudflare dummy keys / test double | `src/core/captcha/` |
| `MediaStorageProvider` | Vercel Blob (`vercel-blob-adapter.ts`) | Local filesystem `.tomato-storage/` & `in-memory-adapter.ts` | `src/core/storage/` |
| `RealtimeProvider` | Ably WSS (`ably-adapter.ts`, subscribe-only `user:{publicId}`) | `in-memory-adapter.ts` + `/api/v1/realtime/stream` SSE | `src/core/realtime/` |
| `TurnCredentialProvider` | Metered Ephemeral TURN (TTL ≤900s) → Metered API Key | `StunFallbackTurnProvider` (public STUN) | `src/core/webrtc/` |
| `VideoMetadataProvider` | YouTube oEmbed (`youtube-oembed-adapter.ts`) | `offline-metadata-adapter.ts` | `src/core/cinema/` |

### Environment Variables (`src/core/config/env.ts`)
Fail-fast Zod validation via `getEnv()`. Core vars: `NODE_ENV`, `APP_URL` (`https://` mandatory in prod), `ALLOWED_ORIGINS`, `LOG_LEVEL`, `DATABASE_URL`, `DB_POOL_MAX` (`5` on Vercel), `REDIS_PROVIDER` (`local|upstash`), `REDIS_URL` / `UPSTASH_REDIS_REST_*`, distinct ≥32-char `JWT_SECRET`, `OTP_SECRET`, `CURRENT_PEPPER_VERSION`, `PASSWORD_PEPPER_SECRETS` (JSON map), `EMAIL_PROVIDER` (`mailpit|gmail|brevo|smtp`), `EMAIL_FROM`, `SMTP_*` / `BREVO_API_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, optional `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` / `SENTRY_{ORG,PROJECT,AUTH_TOKEN}`, `STORAGE_PROVIDER` / `LOCAL_STORAGE_DIR` / `BLOB_READ_WRITE_TOKEN`, `REALTIME_PROVIDER` / `ABLY_API_KEY` (server-only), optional `METERED_DOMAIN` / `METERED_SECRET_KEY` / `METERED_TURN_API_KEY` (server-only), and `CRON_SECRET` (optional local fallback for `/api/schedules/*`).

### Key Client-Side Engineering Techniques
- **WebCrypto E2EE (`src/lib/e2ee/`, `src/lib/diary/`):** Native `SubtleCrypto` (`ECDH`/`ECDSA P-256`, `extractable: false` private keys in IndexedDB via singleton handle + RAM LRU cache); per-message `AES-256-GCM` bound to `AAD` + `ECDSA` transcript signature; 6-digit PIN sync key backup (`PBKDF2-SHA256 >= 600,000` iterations); media ciphertext + `SHA-256` integrity (`14` `E2eeErrorCode` values including `MEDIA_READ_FAILED`); eager in-memory chat image staging via `readBlobBytesSafely` (`arrayBuffer()` + `FileReader` fallback) and `prepareHdImageForEncryption`; Diary Web Worker (`diary-image.worker.ts`) for EXIF-stripped resizing + ThumbHash (`thumbhash.ts`) + crash-safe IndexedDB drafts (`diary-draft-store.ts`).
- **WebRTC (`src/lib/webrtc/`, `src/lib/cinema/`):** `PeerCallEngine` (1-on-1 `DTLS-SRTP`, ICE candidate buffering before `remoteDescription`, audio→video renegotiation); `VoiceMeshEngine` (Cinema multi-peer voice lounge with global `voice-session-registry.ts` cleanup).
- **PixiJS v8 WebGL2 (`src/lib/flappy-orbs/`):** All Pixi imports funneled exclusively through `src/lib/flappy-orbs/render/pixi-runtime.ts` (loads `import 'pixi.js/unsafe-eval'` before `pixi.js` so production CSP needs zero `'unsafe-eval'`); custom sky, water, and orb shaders; offscreen scenery baking; 120Hz fixed-timestep deterministic `simulation.ts` replayed server-side on `POST /runs/[runPublicId]/finish`.
- **Science Museum 3D Engine, PBR Pipeline & Procedural Audio (`src/components/science-museum/`, `src/lib/science-museum/`):** Single persistent opaque `<Canvas>` (`SceneRoot`, dynamically split via `next/dynamic(..., { ssr: false })` so non-WebGL devices download `0 bytes` of Three.js/R3F/drei/GSAP/maath) rendering with `THREE.AgXToneMapping` (matching Blender 5.3 Cycles `AgX` posters 1:1), soft PCF shadows, offline `RoomEnvironment` PMREM IBL (`0` CDN requests), tiered Selective HDR Bloom (`cinematic-postprocessing.tsx` via built-in `EffectComposer` + `RenderPass` + `UnrealBloomPass` + `OutputPass`, zero extra npm packages), 3D procedural `BiomeSkyDome`, 11 per-era `StageCinematicTheme` lighting rigs (`stages.ts`), `BiomeEnvironment` (`biome-shaders.ts`, `<= 6` draw calls/stage), and `DioramaAnimator` (`diorama-animator.ts`, `THREE.AnimationMixer` + grounded procedural idle life + rotor spin); GLB 2.0 contract (`EXT_meshopt_compression` + `KHR_mesh_quantization` + `EXT_texture_webp` with lossless WebP normal/ORM maps, `<= 6 MB`, `<= 120k` tris, `<= 48` primitives, poster `<= 220 KB`, texture `<= 320 KB`, zero Draco/BasisU) across 11 Blender 5.3 PBR dioramas (`public/science-museum/human/models/stage-01-pikaia.glb` .. `stage-11-digital.glb` & `posters/stage-01-pikaia.webp` .. `stage-11-digital.webp`, authored via `scripts/science-museum/blender/assemble_stage.py`) loaded solely through `load-museum-gltf.ts` (`useGLTF(path, false, false, extendLoader)` registering self-hosted `MeshoptDecoder` from `three/examples/jsm/libs/meshopt_decoder.module.js`) with `n±1` preloading & GPU `.dispose()` eviction; non-destructive PBR shadow/IBL normalization (`pbr-diorama-material.ts`); 5-Act 25s `CatmullRomCurve3` `CosmicBookend` (`0ms` snap from `INTRO_IDLE` through spiral galaxies, Milky Way, 3D Solar System, Moon & 3D cloud-shell NASA Earth into Cambrian underwater bubbles, plus Orbital Night-Earth Outro); **Strata-Weave** (~3.2s) 3-act transition (`materialize-material.ts` + `dual-slot-state.ts` ping-pong Dual-Slot Handoff with zero placeholder flash and instant steady-state PBR restoration/disposal at `uReveal >= 1.0`); Editorial Frameless `TelemetryHUD` (auto-yielding on inspect), full-width `HotspotMarkers` callouts with 34 bilingual `hoverTeaser` previews, automatic-only 2D `ReadingModeView` resilience fallback (`unsupported` / `context-lost`), Zod-validated PII-free `localStorage` (`tomato_museum_progress_v1`), 100% procedural Web Audio (`museum-audio-engine.ts`, `soundscape-presets.ts`, `0` audio files), and full-document navigation across the `/science_museum/**` scoped CSP boundary (`SeeMoreMenu`, `LoginForm`, `SilentSessionGate`, museum `Back to Tomato` links).
- **RAM Cache Epoch & Logout Hygiene:** `ChatStoreProvider` uses `getChatRamCacheEpoch()` to drop stale async resolutions; logout (`SeeMoreMenu` & `SecuritySessionsPanel`) must synchronously tear down `clearAccessTokenFreshness()`, `teardownActiveCinemaVoiceSession()`, `call.cleanupOnLogout()`, `chatStore.clearAllChatCache()`, `cleanupDiaryClientOnLogout()`, `realtime.disconnectAll()`, `disconnectAllRealtimeConnections()`, and `clearE2eeClientBootstrapState()`.

---

## 4. Database Schema & Immutable Migration Chain (`0000`–`0016`)

**30 PostgreSQL 16 tables** across **17 immutable SQL migrations** in `src/core/db/migrations/` (Drizzle schemas in `src/core/db/schema/*.ts`, re-exported from `src/core/db/schema/index.ts`). **Never edit, delete, rename, or squash `0000`–`0016` or `meta/_journal.json`; all new work starts at `0017+`.**

| Range | Domain | Tables Created / Major Additions | RLS Enabled? |
| :--- | :--- | :--- | :--- |
| `0000`–`0002` | Core Auth | `users`, `auth_identities`, `sessions`, `verification_tokens`, `audit_logs`; profile columns & `password_change_ticket` | App-layer + session/auth policy |
| `0003`–`0005` | Profile, Social, Notifications | `pg_trgm`, `user_handle_history`, `follows`, `blocks`, `notifications` (`dedupe_key`) | App-layer + ReBAC policies |
| `0006`–`0009` | E2EE & Direct Chat | `user_e2ee_devices` (`is_sync_key`), `user_e2ee_key_backups`, `conversations` (`direct_pair_key`), `conversation_participants`, `messages`, `message_user_deletions`, `message_attachments` | **Yes (7 tables)** |
| `0010`–`0012` | Calls & M13 Interactions | `call_sessions`, `message_pins`, `message_reactions`, `call_event_meta`, reply/forward/pin/mute columns, `idx_messages_conv_sender_seq_desc` | **Yes (3 tables)** |
| `0013` | Sudoku | `sudoku_games`, `sudoku_records` | **Yes (2 tables)** |
| `0014` | Flappy Orbs | `flappy_orbs_runs`, `flappy_orbs_records` | **Yes (2 tables)** |
| `0015` | E2EE Diary & Timezone | `diary_entries`, `diary_images`, `diary_storage_deletions`, `users.timezone` | **Yes (3 tables)** |
| `0016` | Watch-Together Cinema | `cinema_rooms`, `cinema_room_members`, `cinema_queue_items`, `cinema_chat_messages` | **Yes (4 tables)** |

### RLS Execution & SQL Helpers (`src/core/db/rls.ts`)
- **21 of 30 tables enforce `ENABLE ROW LEVEL SECURITY`**. Every query touching them MUST run inside `withRlsContext(actorUserId, async (tx) => ...)` (transaction-local `set_config('app.current_user_id', ..., true)` prevents pooled connection bleed).
- **19 SQL Functions (`SET search_path = public` on `SECURITY DEFINER`):** `app_current_user_id()`, `app_is_conversation_member(conv_id)`, `app_user_has_active_call(target_user_id)`, `app_sweep_stale_calls_for_user(target_user_id)`, `app_has_block_between(...)`, `app_are_mutual_followers(...)`, `app_is_cinema_room_owner(...)`, `app_is_cinema_room_member(...)`, `app_can_access_cinema_room(...)`, `app_cinema_admit_member(...)`, `cinema_sweep_stale_members(...)`, `cinema_evict_on_block(...)`, `cinema_cleanup_expired_rooms(...)`, plus 6 `diary_*` trigger/outbox/cleanup helpers.
- **Concurrency Locks:** `FOR UPDATE` on `conversations` for sequential `messages.seq` allocation; `pg_advisory_xact_lock` on session `family_id` refresh token rotation; `statement_timeout: 5_000` on Neon pooled pool.

---

## 5. Visual Design System, Typography, Color Palette & UI Architecture

### Typography (Self-Hosted Offline Fonts — Strict `font-src 'self'`)
Self-hosted Vietnamese-complete `.woff2` packages (`@fontsource/space-grotesk`, `@fontsource/be-vietnam-pro`, `@fontsource/jetbrains-mono`) are imported in `src/app/layout.tsx` (zero external font CDNs; 100% offline `next build`) and mapped in `src/app/globals.css`:
- `--font-display` (`Space Grotesk`, fallback `Be Vietnam Pro`): Headings (`h1`–`h4`), buttons, navigation labels.
- `--font-sans` (`Be Vietnam Pro`, system fallback): Body copy, chat messages, form text.
- `--font-mono` (`JetBrains Mono`, monospace fallback): `@handles`, numeric badges/counters, OTP/PIN slots, invite codes, and the `[☰ MENU]` trigger label.
- `html`: `-webkit-tap-highlight-color: transparent; text-rendering: optimizeLegibility;` · `h1–h4`: `text-wrap: balance;` · `body`: `antialiased` · Numeric badges use `tabular-nums`.

### Color Palette & Tactile Sci-Fi HUD Hybrid (`src/app/globals.css`)
Primary brand accent is a **lighter Coral-Tomato Red** (`oklch(0.648 0.205 24.5)` light / `oklch(0.705 0.188 24.5)` dark) over neutral cool-tinted surfaces (hue `255`–`265`) with a whisper-quiet dot-matrix & top horizon canvas wash (`.tomato-canvas-atmosphere`).

| Token (`@theme inline`) | Light (`:root`) | Dark (`html.dark` & `system` dark) | Role |
| :--- | :--- | :--- | :--- |
| `--background` | `oklch(0.995 0.002 260)` | `oklch(0.145 0.007 265)` | Primary base surface |
| `--surface-canvas` (`bg-canvas`) | `oklch(0.968 0.004 255)` | `oklch(0.122 0.007 265)` | Dashboard & auth canvas behind cards |
| `--foreground` | `oklch(0.155 0.006 265)` | `oklch(0.965 0.004 265)` | Primary body & heading text |
| `--card` / `--popover` | `oklch(1 0 0)` | `oklch(0.185 0.009 265)` / `oklch(0.215 0.01 265)` | Elevated cards & floating popovers |
| `--primary` / `--ring` | `oklch(0.648 0.205 24.5)` | `oklch(0.705 0.188 24.5)` | Lighter coral-tomato primary & focus ring |
| `--primary-foreground` | `oklch(0.99 0 0)` | `oklch(0.99 0 0)` | Text on primary/active buttons |
| `--secondary` / `--muted` | `oklch(0.958 0.004 260)` / `oklch(0.952 0.004 260)` | `oklch(0.238 0.01 265)` / `oklch(0.232 0.01 265)` | Subtle fills & secondary surfaces |
| `--muted-foreground` | `oklch(0.46 0.012 260)` | `oklch(0.73 0.012 265)` | Secondary labels & metadata |
| `--accent` | `oklch(0.952 0.005 260)` | `oklch(0.252 0.012 265)` | Hover & active surface tint |
| `--destructive` | `oklch(0.648 0.205 24.5)` | `oklch(0.705 0.185 24.5)` | Error states, logout, badges |
| `--border` / `--input` | `oklch(0.905 0.005 260)` / `oklch(0.89 0.006 260)` | `oklch(0.285 0.012 265)` / `oklch(0.305 0.012 265)` | Hairline borders & form inputs |
| `--hud-surface` / `--hud-foreground` | Glossy translucent liquid glass (`blur(18px)`) / deep slate ink | Space-slate HUD pill (`oklch(0.236 0.014 242 / 0.92)`) / crisp white | Floating chrome pills, search capsule, docks & tooltips |
| `--radius` | `0.75rem` (`sm` -4px, `md` -2px, `lg` 12px, `xl` +4px) | Same | Consistent rounded-xl aesthetic |

- **Light-Mode Glossy Water-Droplet Glass & Subtle Sculpted Shading:** Floating chrome pills (`.hud-pill`, `.hud-brand-pill`, `.hud-search-pill`, `.hud-dock`) and `outline`/`secondary` buttons (`.hud-btn-outline`, `.hud-btn-secondary`) render as translucent glossy glass with a subtle hairline slate contour (`1.5px`), delicate inner bottom cushion bevel (`inset 0 -3px 0`), and tight offset bottom-right shadow (`2px 3.5px 0`). Active/selected route states (`.hud-pill-active`, `.hud-dock-item-active`) and primary/destructive CTAs (`.hud-btn-primary`, `.hud-btn-destructive`) remain glossy coral-tomato red.
- **Zero `:active` Press Effects:** All `:active` CSS pseudo-classes and Tailwind `active:*` press jump/flash utilities are intentionally removed across `src/app/globals.css` and `src/components/`.
- **Zero-FOUC Dark Mode:** `@custom-variant dark` matches both `.dark` and `@media (prefers-color-scheme: dark)` under `[data-theme='system']:not(.light)` before JS hydrates.
- **Reduced Motion:** Global `@media (prefers-reduced-motion: reduce)` collapses animation/transition durations to `0.01ms`.
- **Component Kit (`components.json`):** shadcn/ui `new-york` style, `rsc: true`, `lucide-react` icons, `cn()` utility (`src/lib/utils.ts`). Primitives in `src/components/ui/`: `alert`, `button`, `card`, `checkbox`, `dropdown-menu`, `input`, `label`, `six-digit-code-input` (+ `six-digit-code-utils.ts`), `tooltip`.

### Layout Shell & Responsive Architecture
- **Auth Boundary & `(museum)` Route Exception:** Standard authenticated pages (including `/` at `src/app/(dashboard)/page.tsx` — **never recreate `src/app/page.tsx`**) mount under `src/app/(dashboard)/layout.tsx` (`resolveServerAuthState()` via `React.cache`, `SilentSessionGate` on `needs_refresh`, redirect to `/login`). As an explicit user-approved exception (Museum Spec §2.4), `src/app/(museum)/layout.tsx` (`/science_museum`, `/science_museum/human`) mirrors the exact same server auth gate **outside `AppShell`** (intentionally dropping live Realtime/chat/call state on entry for full-bleed WebGL framing), scopes its `--evo-*` Daylight/Nocturnal/Cosmic tokens inside `src/app/(museum)/museum.css` (never modifying `globals.css`), and provides *"Back to Tomato"* navigation.
- **Provider Hierarchy:** `RootLayout` (`src/app/layout.tsx`, wrapping both public/auth, dashboard, and museum routes) mounts `LocaleProvider` → `DisplayPreferencesProvider`; inside `(dashboard)`, `AppShell` (`src/components/layout/app-shell.tsx`) mounts `RealtimePresenceProvider` → `ChatStoreProvider` → `CallProvider`.
- **Unified Floating-Pill Navigation Chrome (No Left Sidebar / No Mobile Bottom Bar):**
  - `AppTopBar` (`z-40`, `h-14`, transparent `pointer-events-none` sticky container with `pointer-events-auto` pill clusters):
    - **Left:** Adaptive glass Brand pill (`TomatoLogo` linked to `/` — clicking the logo is how users return to the Home page; standalone `Home` button and `AppLeftSidebar` were removed).
    - **Center (`sm+`):** `UserSearchBar` (`hud-search-pill`; collapsible search drawer on `<sm`).
    - **Right Pill Cluster:** Mobile search circle (`<sm`), `NotificationBell` circle, compact single-line Profile pill (`[Ringed Avatar] fullName`, icon-only on `<sm`), and `[☰ MENU]` (`SeeMoreMenu variant="header"`, icon-only on `<sm`, mono `MENU` label on `sm+`, showing live unread messages badge).
  - `SeeMoreMenu` (`modal={false}` CSP-safe): Houses **Messages** (with live unread count badge), **Watch Together**, **Games**, **Diary**, **Science Museum**, **Settings**, separator, and **Logout** in that exact order.
  - `FloatingMessagesLauncher`: Dynamically splits `FloatingMessagesWidget` (`ssr: false`), anchored bottom-right (`bottom-[calc(1rem+env(safe-area-inset-bottom))] md:bottom-5`) as a matching `.hud-pill` capsule.
- **5-Tier `z-index` Scale:** `z-30` (floating messages launcher/widget) → `z-40` (`AppTopBar`) → `z-50` (standard modals) → `z-[60]` (portaled dropdowns, tooltips, confirm dialogs, lightboxes, `EmojiPickerPopover`) → `z-[70]` (incoming/active WebRTC call overlays).
- **`100dvh` Framing & Slide-Over Chat Info:** Full-height views (`/messages`, `/games/flappy-orbs`, `/cinema/[roomPublicId]`) calculate height from `100dvh` minus exact TopBar/padding (`calc(100dvh-6rem-env(safe-area-inset-bottom))` mobile / `calc(100dvh-7.25rem)` desktop) — **never hardcode `min-h-[540px]`** (breaks 125%–150% scaled laptops). In `/messages`, `ChatInfoDrawer` mounts as an opaque `bg-card` `absolute inset-0 z-20` overlay inside the `relative overflow-hidden` active-thread pane (`320px` right slide-over + dimmed scrim on `sm+` so the thread never squishes inside `max-w-5xl`; full-pane push view with `←` back button on `<sm` with zero bleed-through and preserved scroll), featuring a compact profile + 3 quick-action pills, grouped pinned messages + collapsible Safety Code, and separated danger actions. Seasonal home scene fills `fixed inset-0 z-10`.

### UI Surface Patterns & Brand Assets
- **Brand Assets:** `src/components/brand/tomato-logo.tsx`, `public/images/brand/{tomato-icon,tomato-logo,homeland}.png`, `src/app/{icon,apple-icon}.png`.
- **Auth Surfaces (`src/app/(auth)/*`, `src/app/login/page.tsx`):** Centered minimal cards with 4 mandatory form states (`Idle`, `Loading` with disabled submit, `Success`, `Error` with `429` countdown), Turnstile widget, `SixDigitCodeInput` (`src/components/ui/six-digit-code-input.tsx`) for OTP & 6-digit PINs, and `PasswordInput` allowing paste.
- **Settings Shell (`src/app/(dashboard)/settings/layout.tsx`):** `SettingsPageHeader` + responsive `lg:grid-cols-[248px_minmax(0,1fr)]` sticky `SettingsSidebarNav` (`grid-cols-3` on mobile) across **3 active tabs**: `/settings/privacy`, `/settings/security` (password change, message sync PIN, sessions), and `/settings/display` (theme + language + timezone). `/settings` redirects to `/settings/privacy`, `/settings/profile` redirects to `/profile/edit`, `/settings/devices` redirects to `/settings/security#devices`, and `/settings/account` is a standalone page outside `SettingsSidebarNav`.
- **Component Folders (`src/components/`):** `auth`, `brand`, `calls`, `cinema`, `diary`, `games`, `home`, `i18n`, `layout`, `messages`, `profile`, `realtime`, `science-museum`, `seasonal`, `settings`, `social`, `ui`.
- **Heavy Client Surfaces:** Dynamically split via `next/dynamic(..., { ssr: false })` (e.g., `FloatingMessagesWidget`, WebGL2 Flappy Orbs canvas, Science Museum `HumanMuseumExperience` → `SceneRoot`/`ReadingModeView`/`EvolutionMapModal`/`CreditsDialog`, media/crop modals) so initial SSR payloads stay fast and zero browser-only globals run on the server.

---

## 6. Security Invariants & Critical Pitfalls ("Do Not Break" Checklist)

1. **Never Expose `UUIDv7`:** Internal PK `id` (`generateUuidV7()`) stays strictly inside Server/DB. All APIs, URLs, JWTs, and Realtime events accept/return only `public_id` (UUIDv4, `PUBLIC_ID_UUID_V4_REGEX`) or `@handle`.
2. **Deny-by-Default & Uniform `404`:** Missing permissions, non-membership, or bidirectional blocks ALWAYS return `404 NOT_FOUND` (never `403` for existence leaks).
3. **CSP-Safe Zod v4 (`zod-jitless-csp-guard.test.ts`):** Every file in `src/` importing `{ z } from 'zod'` MUST place `import '@/core/validation/zod-config';` on an **earlier line** (`config({ jitless: true })`).
4. **PixiJS v8 & Three.js Strict CSP / Bundle Isolation Guards (`pixi-csp-runtime-guard.test.ts`, `three-csp-runtime-guard.test.ts`, `science-museum-release-gate.test.ts`):** ONLY `src/lib/flappy-orbs/render/pixi-runtime.ts` may import `pixi.js` (loading `import 'pixi.js/unsafe-eval'` first). ONLY `src/components/science-museum/**` and `src/lib/science-museum/**` may import `three`, `@react-three/*`, `gsap`, `maath`, or `zustand`; ONLY `src/lib/science-museum/assets/load-museum-gltf.ts` may import self-hosted `MeshoptDecoder` (`three/examples/jsm/libs/meshopt_decoder.module.js`) and invoke `useGLTF(path, false, false, extendLoader)`; ONLY `src/components/science-museum/**` may import `three/examples/jsm/postprocessing/*`; CDN/WASM helpers (`DRACOLoader`, `KTX2Loader`, `Environment preset=`, `Text`, `Text3D`, `Stats`, `Loader`) and build-only `@gltf-transform/*`/`meshoptimizer` imports in `src/` remain strictly forbidden; `leva` is permitted strictly via dynamic `import('leva')` inside `process.env.NODE_ENV === 'development'`. Production CSP keeps zero `'unsafe-eval'` globally, grants `'wasm-unsafe-eval'` (`script-src`) + `blob:` (`connect-src`) **exclusively** to `/science_museum` and `/science_museum/*` (`isScienceMuseumRoute` in `src/proxy.ts`), and enforces full-document navigation (`<a href>` / `window.location.assign`) across the `/science_museum/**` CSP boundary (`SeeMoreMenu`, `LoginForm`, `SilentSessionGate`, museum `Back to Tomato` links).
5. **Production CSP Directives (`src/core/security/headers.ts`):** Enforces per-request `'nonce-...'` + `'strict-dynamic'`, splits `style-src-elem` vs `style-src-attr`, sets `worker-src 'self' blob:` (Diary worker), `frame-src` (Turnstile + YouTube), `img-src` (Vercel Blob + `i.ytimg.com` + `data:` + `blob:`), `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`, `X-Frame-Options: DENY`, HSTS on HTTPS, and `API_CSP_VALUE` on `/api/*`.
6. **`src/proxy.ts` Nuance:** `isProtectedAppRoute` cookie-gates `/settings`, `/profile`, `/u`, `/messages`, `/diary`, and `/science_museum` (while `/`, `/games`, `/cinema` are gated by `(dashboard)/layout.tsx`), and `config.matcher` excludes static `science-museum/` assets. `isNoStoreApiRoute` adds `no-store` headers on listed API prefixes; `/api/v1/cinema/*` applies `Cache-Control: no-store` via `createAuthJsonResponse` inside route handlers.
7. **Turbopack Cross-Chunk Domain Error Guard:** In Next.js 16 Turbopack dev mode, `error instanceof *DomainError` can return `false` across route chunks when services live on `globalThis`. Brand every `*DomainError` with `Symbol.for('tomato.<module>.<ErrorName>')` and check via an exported `is*DomainError()` helper in route `_utils.ts`.
8. **PL/pgSQL `RETURNS TABLE` Column Ambiguity (`42702`):** Output columns in `RETURNS TABLE (...)` act as implicit OUT variables. Always alias tables (`AS "cr"`) and qualify every column inside PL/pgSQL functions; verify under `tomato_rls_verify_role` (`NOBYPASSRLS`).
9. **Drizzle Subquery Column Shadowing:** Inside `.select().from(users)` without `.innerJoin()`, never interpolate `${users.id}` inside subqueries against `blocks`/`follows` (Drizzle emits unqualified `"id"`, shadowed by the subquery table) — pass an explicit bound parameter or table-qualified column.
10. **React `#441` Client Boundary Guard (`m6-product-upgrade-security.test.ts`):** Never export lowercase helper functions (`export function foo`) from `'use client'` files — move pure helpers to separate non-`'use client'` `.ts` modules (see `six-digit-code-utils.ts`).
11. **React 19 Strict Mode Mount/Teardown:** Guard async mount effects with a local `cancelled` flag + `AbortController`. Never fire destructive teardown (`POST /leave`) synchronously on unmount before init completes — use `pagehide` (`keepalive`) for tab close and defer SPA-unmount teardown (~200ms with remount cancellation).
12. **Immutable Password Policy (`src/modules/auth/auth.schemas.ts`):** `NFKC` normalize, **never `.trim()`**, `12–128` chars, **ban Vietnamese diacritics and `đ`/`Đ`**, reject email/name/`@username` substrings and `common-passwords.ts`.
13. **3-Layer CSRF & `__Host-` Cookies:** Every state-changing API handler calls `enforceCsrfAndOrigin(request)` (`Sec-Fetch-Site`, `Origin`, timing-safe `x-csrf-token`). Production uses `__Host-tomato_{at,rt,csrf,pwd_ticket}` (`Secure; Path=/; SameSite=Lax`, **never `Domain`**).
14. **UI Ergonomics, Mobile File Picking, CSS Layering & Memory:** Give every `<input>` explicit `id`, `name`, and `autoComplete` (zero Chrome DevTools form Issues); never overlay status badges over YouTube IFrame native controls (`🔊`, `CC`, `⚙️`); forbid `dangerouslySetInnerHTML`; avoid adding opaque `bg-*`/`border-*` utility overrides on `.hud-btn-outline`/`.hud-btn-secondary`/`.hud-pill` elements (Tailwind v4 `@layer utilities` overrides `@layer components` liquid-glass gradients) and keep `:active` press effects omitted; for mobile `<input type="file">` (Android Chrome `content://` URIs), reset `input.value = ''` in the trigger button `onClick` *before* `.click()` (and in `finally` *after* reading), read/prepare bytes eagerly into memory via `readBlobBytesSafely` instead of holding raw OS `File` handles until Send, and never leak raw browser `DOMException` messages into the UI; revoke Blob ObjectURLs on eviction/unmount/delete; release `<canvas>` / `AudioContext` on unmount.
15. **Cinema Queue FK & Nullable Parent References:** When deleting the active `cinema_queue_items` row in `removeQueueItem` (`src/modules/cinema/cinema.repository.ts`), resolve the replacement via `resolveNextActiveQueueItemId` (`null` + `playbackState: 'idle'` when the queue becomes empty) — never write back the deleted `room.currentQueueItemId` (violates `cinema_rooms_current_queue_item_id_cinema_queue_items_id_fk`).
16. **Redaction, Gitleaks & `public/` Hygiene:** Keep sensitive keys synchronized in `src/core/logger/index.ts` and `src/core/monitoring/sentry-scrub.ts` (report only `5xx` to Sentry). Never put JWT-shaped literals (`eyJ...`) or vendor-prefixed secrets in code/docs/tests (see `.gitleaksignore`). Never place internal docs inside `public/` (Next.js serves them publicly over HTTP).

### Key Server-Enforced Limits & Timers
| Domain | Enforced Rule / Threshold |
| :--- | :--- |
| **Auth & Sessions** | Access Token `15m`; Refresh Token rotation + reuse revokes entire `family_id`; `(email+IP)` backoff `1s → 2s → 4s → 8s`; atomic lockout at `50` failures; password length `12–128` (`NFKC`, no `.trim()`, no Vietnamese diacritics/`đ`). |
| **Profile & Presence** | Old `@handle` held `14 days`; Avatar max input `25,000,000` pixels → `512×512` WebP (EXIF/GPS stripped, SVG rejected); Presence Redis `presence:{userId}` TTL `7 days` (`604,800s`), `60s` heartbeat, `105s` online threshold (symmetric). |
| **Chat & E2EE** | `pending` threads: text-only, `≤ 3` msgs, `≤ 5` new strangers/day, no calls/media/pins/reactions/forwarding; edit (`≤ 5`x, text-only) & unsend strictly within `5 min` (`300_000ms` PG clock); PIN backup `PBKDF2-SHA256 >= 600,000` iterations. |
| **Calls (WebRTC)** | `primary` threads only; rate limit `5` calls/min + decline cooldown; SDP `≤ 32 KB`; ephemeral TURN TTL `≤ 900s`; ring timeout `45s`, heartbeat `30s`, stale auto-sweep `120s`; instant teardown on block. |
| **Diary & Cinema Schedules** | Diary pending-upload orphan sweep `> 2h` + outbox drain (`0 3 * * *` UTC); Cinema idle close & ended-room purge (`0 4 * * *` UTC). |

---

## 7. Operational Workflows, Testing & CI/CD

### Local Development (3-Step Boot & 100% Offline Mode)
```bash
npm install
cp .env.example .env.local          # PowerShell: Copy-Item .env.example .env.local
docker compose up -d                # PostgreSQL 16 (:5433), Redis 7 (:6379), Mailpit (:1025/:8025)
npm run db:migrate                  # Applies migrations 0000 -> 0016
npm run dev                         # http://localhost:3000 (0 external keys needed)
```
Note: `npm test` and `npm run build` run 100% offline with zero Docker containers and no `.env.local`.

### Common Engineering Workflows
- **Add a Database Change (`0017+`):** Update `src/core/db/schema/*.ts` + re-export in `schema/index.ts` → `npm run db:generate` → append `ENABLE ROW LEVEL SECURITY`, `CREATE POLICY`, and `SECURITY DEFINER ... SET search_path = public` helpers if needed → `npm run db:check` → `npm run db:migrate` (**never** `drizzle-kit push` on shared/prod DBs) → add `NOBYPASSRLS` integration test under `tests/integration/`.
- **Add Localized UI Copy / Error Codes:** Add matching keys to BOTH `src/lib/i18n/messages/vi/<domain>.ts` and `src/lib/i18n/messages/en/<domain>.ts` (0% jargon in both); map new backend error codes in `src/lib/i18n/error-translator.ts` + `errors.ts`; verify with `tests/unit/i18n.test.ts`.
- **Add a Domain Module / API Endpoint:** Follow Plan-First approval → Route Handler (`src/app/api/v1/**`, `runtime='nodejs'`, CSRF, Zod `.strict()` with `zod-config` import) → Service/Policy/Repository (`src/modules/**`, `Symbol.for` domain errors, `withRlsContext`) → 5-persona BOLA security test (`User A`, `User B`, `User C blocked`, `User D stranger`, `Anon`) + `NOBYPASSRLS` integration test → wire any client RAM/IndexedDB/WebRTC cleanup into logout (`SeeMoreMenu` + `SecuritySessionsPanel`).
- **Disable or Remove Christmas Scene:** Flip `ENABLE_CHRISTMAS_HOME_SCENE = false` in `src/components/seasonal/config.ts`, or follow `src/components/seasonal/christmas-train/REMOVE_ME.md`.

### Pre-Change & Pre-Completion Checklist for New AI Sessions
- **Before coding:** Inspect target files (prefer `graphify` lookups first), check `AGENTS.md` + matching `.agents/rules/*.md`, and present an implementation plan (schema/migrations, API contracts, UI/UX, test scenarios) for user approval on any new feature or architectural change.
- **Before finishing:** Verify zero technical jargon in both `vi` and `en` UI strings, verify client cleanup on logout if new client state/media/WebRTC was added, verify zero `UUIDv7` leaks, verify `zod-config` import ordering, run all repo-wide CI commands cleanly (including `npm run museum:validate`), and **never** run `git commit`/`git push`/`git tag` unless explicitly asked.

### 3-Tier Vitest Suite (**105 Test Files · 571 Tests Total**)
- **Unit (`tests/unit/` — 61 files) & Security (`tests/security/` — 23 files) → 509 offline tests (`npm test`):**
  - **Unit:** Pure crypto, E2EE (`readBlobBytesSafely`, `MEDIA_READ_FAILED`), schemas, rate limiter, adapters, i18n, Sudoku engine, Flappy Orbs physics/biomes/audio, Diary time/cipher/service, Christmas train scene, Cinema client engines & `resolveNextActiveQueueItemId`, UI layout regression guards (`ChatInfoDrawer` slide-over, unified header menu), and **14 Science Museum suites** (`science-museum-{audio,camera-fit,camera-tuner,credits,data,device-and-routes,glb-contract,hotspot-projection,map-and-bookend,navigation,progress,release-gate,state-machine,visual-fx}.test.ts`) including the permanent **Release Gate** (`science-museum-release-gate.test.ts`) enforcing 11/11 validated PBR GLBs (`<= 6 MB`, `<= 120k tris`, `<= 48 prims`) & WebP posters (`<= 220 KB`), 100% `credits.json` coverage, zero audio files, zero jargon, WCAG 2.1 AA contrast across Daylight/Nocturnal/Cosmic/Cinematic HUD tokens, and non-WebGL static import isolation.
  - **Security:** 5-persona BOLA matrices (`phase2-bola-matrix`, `chat-bola`, `cinema-bola`, `diary-security`, `flappy-orbs-security`, `sudoku-security`), CSRF, brute-force, redaction, static `zod-jitless-csp-guard`, static `pixi-csp-runtime-guard`, static `three-csp-runtime-guard`, React `#441` client-boundary guard.
- **Integration (`tests/integration/` — 21 files → 62 live tests via `npm run test:integration`):** Live PostgreSQL 16 + Redis 7 + Mailpit end-to-end flows and `NOBYPASSRLS` (`tomato_rls_verify_role`) RLS proofs across Auth, Profile, Social, Notifications, Chat, Media, Calls, Interactions, Sudoku, Flappy Orbs, Diary, and Cinema (including active & last-item queue deletion).

### Mandatory Pre-Push CI Parity & GitHub Actions (`.github/workflows/ci.yml`)
Always run the exact repo-wide commands (never narrowed subpaths) before pushing:
```bash
npm run lint            # ESLint (Next Core Web Vitals + TS strict; .agents/** & graphify-out/** ignored)
npm run format:check    # Prettier (checks README.md, AGENTS.md, src/**, tests/**; docs/ ignored)
npm run typecheck       # TypeScript 6 strict (noEmit)
npm test                # 84 unit + security suites / 509 tests (offline, no Docker)
npm run museum:validate # Offline GLB contract (<= 6 MB, <= 120k tris, <= 48 prims), poster <= 220 KB, credits.json 100% coverage
npm run build           # Production Next.js build (offline)
# Plus with Docker running:
npm run db:migrate && npm run test:integration   # 21 live PG/Redis/RLS suites
```
CI runs two SHA-pinned (`40-char` commit SHA, `permissions: contents: read`) jobs on `main`: `quality-and-tests` (with `postgres:16-alpine`, `redis:7-alpine`, `mailpit` containers) and `security-audit` (`npm audit --audit-level=high` + SHA-256 verified `gitleaks` full-history scan).

---

## 8. Codebase Navigation Map, Graphify & Historical Docs Drift

### Fast Navigation via `graphify-out/`
`graphify-out/graph.json` indexes the live codebase, `AGENTS.md`, `.agents/rules/*.md`, `README.md`, `docs/museum/*.md`, and this handover (excluding `.agents/skills` and `docs/archive`). Prefer terse graph lookups before broad greps:
- `graphify def <Symbol>` · `graphify callers <Symbol> --depth 2` · `graphify callees <Symbol>`
- `graphify chain <From> <To>` · `graphify importers <File>` · `graphify tests <Symbol>` · `graphify outline <File>`
- `graphify query "<cross-cutting question>"` · Refresh after major edits via `/graphify . --update`

### High-Signal Directory Pointers
- `AGENTS.md` + `.agents/rules/tomato-{db-migrations,security-backend,testing-ci,ui-ux}.md` — Active enforceable rules.
- `docs/museum/{TECHNICAL_SPEC_AND_AGENT_RULES,EVOLUTION_CONTENT_SCRIPT,BLENDER_PBR_PIPELINE}.md` — Authoritative Science Museum spec, bilingual scientific script, and zero-cost Blender 5.3 PBR bake pipeline.
- `src/proxy.ts`, `src/core/security/headers.ts`, `src/core/security/csrf.ts`, `src/core/security/cookies.ts` — HTTP/CSP/CSRF/Cookie boundary.
- `src/core/config/env.ts`, `src/core/db/rls.ts`, `src/core/db/schema/index.ts`, `src/core/db/migrations/` — Env, DB pool, RLS & migrations.
- `src/app/layout.tsx`, `src/app/globals.css`, `src/app/(dashboard)/layout.tsx`, `src/app/(museum)/layout.tsx`, `src/app/(museum)/museum.css`, `src/components/layout/` — SSR theme/i18n, tokens, `AppShell` & isolated `(museum)` shell.
- `src/modules/<domain>/` — Server domain logic (`*.service.ts`, `*.policy.ts`, `*.repository.ts`, `*.schemas.ts`, `*.errors.ts`).
- `src/lib/{e2ee,webrtc,diary,flappy-orbs,sudoku,cinema,science-museum,i18n}/` — Client cryptographic, realtime, media, game, 3D museum & localization engines.

### Known Historical Docs Drift (Do Not Treat as Live Spec)
| Location | Scope Covered | Superseded / Outdated Aspects |
| :--- | :--- | :--- |
| `docs/phase1/` | M0–M5 Auth Foundation | Predates Phase 2 social/chat/calls, i18n, Games, Diary, Cinema, and migrations `0003`–`0016`. |
| `docs/phase2/` | M6–M13 Social, E2EE Chat, WebRTC Calls | Predates Bilingual `vi`/`en` i18n, Sudoku, Flappy Orbs (`pixi.js`), E2EE Diary, Christmas Train scene, Watch-Together Cinema, `@vercel/schedules`, and migrations `0013`–`0016`. |
| `docs/archive/summaryreports/` | 5 chronological post-M13 wave reports (`summary_report_0..4.md`) | Moved out of `public/` to prevent static web exposure; useful for deep commit forensics (`525c03b`–`9c45942`), but commits `a345e99`, `85372fa`, `561c7b5`, and `bec7329` upgraded Cinema, HUD navigation, chat image staging, and Chat Info afterwards — always trust live code over reports. |
| `public/references/` | Design/feature brainstorm notes (`UIUX.txt`, `diary.txt`, `flappy-orbs.txt`, `language-techniques.txt`) | Early design inspiration only; final implementations differ in details. |
