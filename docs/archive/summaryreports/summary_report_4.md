# TOMATO — Engineering Handover Report (`summary_report_4`)

- **Session Window:** `2026-12-08` – `2026-12-09` (`Asia/Ho_Chi_Minh`)
- **Repository / Branch:** `c:\tomato` (`origin/main`)
- **Platform Stack:** Next.js `16.4.6` (App Router + Turbopack), React `19.3.1`, TypeScript `6.0.2` (`strict: true`), Tailwind CSS `4.3.5`, Node.js `24.x`, PostgreSQL 16 + Drizzle ORM + RLS (`NOBYPASSRLS`), Redis (Upstash REST / `ioredis`), Ably / Local SSE Realtime, WebRTC Full-Mesh Audio (`DTLS-SRTP`) + Web Audio API (`AnalyserNode`), HTML5 Canvas 2D, YouTube IFrame API (`youtube-nocookie.com`), `@vercel/schedules`, Vitest `5.1.1`
- **Session Deliverables:** `3` commits pushed to `origin/main` (`9c45942`, `a345e99`, `85372fa`) delivering the end-to-end **Zero-Hosting Synced Watch-Together Cinema (`/cinema` & `/cinema/[roomPublicId]`)** with PostgreSQL 16 RLS migration `0016`, `18` REST API endpoints + nightly Vercel Schedule cleanup, NTP-style clock-synced YouTube playback, a `60 FPS` avatar-prefixed top-scroll flying chat canvas, a `6`-peer WebRTC Voice Lounge with Web Audio auto-ducking & DM-call mutual exclusion, E2EE DM invite cards, live block eviction, **Flappy Orbs mobile end-of-game button polish**, **3 critical runtime/dev bugfixes** (PL/pgSQL `42702` ambiguity, React 19 Strict Mode premature leave, Turbopack cross-chunk `DomainError` HTTP `500`), **Cinema desktop/mobile UI & DevTools refinements**, and **durable workspace engineering rules** codified across `AGENTS.md` and `.agents/rules/`.

---

## 1. Executive Summary & Commit Ledger

Every feature commit in this session was planned through structured `/grill-me` alignment, verified against live PostgreSQL 16 migrations and `NOBYPASSRLS` RLS integration tests (`21/21` files, `62/62` tests), validated across full repo-wide CI parity gates (`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` — `69/69` files / `382/382` tests, and `npm run build`), and pushed cleanly to `origin/main`.

| Commit    | Date       | Scope                | Summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| :-------- | :--------- | :------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `9c45942` | 2026-12-09 | `feat(cinema,games)` | Implemented the full **Zero-Hosting Synced Watch-Together Cinema** (`/cinema`, `/cinema/[roomPublicId]`), PostgreSQL 16 RLS migration `0016`, `18` REST endpoints, `@vercel/schedules` nightly cleanup (`0 4 * * *`), YouTube IFrame + NTP sync + Canvas 2D top-scroll avatar flying chat + 6-peer WebRTC voice lounge, E2EE DM invite cards, live block eviction, `Flappy Orbs` mobile icon-only end-screen buttons, `AGENTS.md` §3 scale/innovation rule, `graphify-out/**` tool ignores, and 3 critical runtime fixes (PL/pgSQL `42702`, Strict Mode leave, Turbopack cross-chunk `CinemaDomainError`). |
| `a345e99` | 2026-12-09 | `refactor(cinema)`   | Simplified `CinemaStage` toolbar by removing redundant Play/Pause, Rewind/Forward (`-10s`/`+10s`), and Subtitle (`CC`) buttons (deferring to YouTube's native controls); moved Text Fly settings (`Hiển thị chữ bay`, `Độ mờ`, `Cỡ chữ`) into `CinemaSidePanel`; hid custom stage toolbar automatically in fullscreen (retaining a subtle floating exit button for mobile/touch); added explicit `id`/`name`/`autoComplete="off"` on all Cinema `<input>` elements to eliminate Chrome DevTools Form Issues (`⚑`); codified 3 durable guardrails across `.agents/rules/`.                                  |
| `85372fa` | 2026-12-09 | `fix(cinema)`        | Fixed mobile horizontal overflow and right-edge button clipping in `CinemaShareInviteModal` by stacking the 6-character invite code above a wrapping, equal-width row of **Copy code** and **Copy link** buttons (`flex-wrap`, `flex-1`, `whitespace-nowrap`) with responsive mobile padding (`p-4 sm:p-5`, `p-3 sm:p-3.5`).                                                                                                                                                                                                                                                                               |

> **Local Untracked Artifacts Note:** The local codebase knowledge graph (`graphify-out/` — incrementally updated to `5,731` nodes, `20,798` edges, `173` communities) and `.agents/skills/graphify/` were intentionally left untracked in Git (and excluded in `eslint.config.mjs`, `.prettierignore`, and `tsconfig.json`) so generated graph artifacts never bloat commits or interfere with CI.

---

## 2. Features & Architectural Deep Dive

### 2.1 Zero-Hosting Watch-Together Cinema — End-to-End Architecture

TOMATO Cinema achieves a **$0/month** production budget on Vercel Hobby (`sin1`) by offloading all video streaming bandwidth directly to YouTube (`https://www.youtube-nocookie.com`) and all voice audio streams directly to P2P WebRTC (`DTLS-SRTP` via existing Metered TURN/STUN infrastructure), while keeping PostgreSQL 16 + RLS as the authoritative source of truth for room state, playback anchors, queues, and chat history, and reusing TOMATO's existing per-user private Realtime channels (`user:<public_id>`).

```mermaid
flowchart TB
    subgraph Client["Browser Client (/cinema/[roomPublicId] — dynamic ssr: false)"]
        Stage["CinemaStage<br/>YouTube IFrame (youtube-nocookie.com, controls=1, fs=0)<br/>+ 60 FPS Canvas 2D Top-Scroll Avatar Flying Chat<br/>+ Compact Toolbar (auto-hidden in fullscreen)"]
        Sync["sync-engine.ts<br/>3-Sample Median RTT Offset (/api/v1/cinema/time)<br/>3-Band Drift Correction + 850ms Echo Suppression"]
        Voice["CinemaVoiceMeshEngine<br/>Up to 6-Peer Full-Mesh WebRTC Audio (DTLS-SRTP)<br/>80ms AnalyserNode Speaking Rings + Auto-Ducking"]
        Side["CinemaSidePanel<br/>Room Chat + EmojiPickerPopover + Text Fly Settings<br/>+ Collaborative / Host-Only YouTube Queue"]
    end

    subgraph API["Next.js 16 Route Handlers (/api/v1/cinema/**)"]
        Guards["CSRF + Rate Limit (CINEMA_RATE_LIMITS) + Zod v4 (jitless)<br/>+ Cross-Chunk isCinemaDomainError() Guard"]
        Service["CinemaService + CinemaPolicy (Deny-by-Default 404)<br/>+ VideoMetadataProvider (oEmbed / Offline Adapter)"]
    end

    subgraph Data["PostgreSQL 16 (RLS + NOBYPASSRLS) & Side Channels"]
        PG["Migration 0016: 4 Tables • 15 RLS Policies<br/>9 SECURITY DEFINER Helpers/Procedures"]
        RT["Realtime Fan-Out (Ably / Local SSE)<br/>Strictly via existing private user:{public_id} channels"]
        Cron["Vercel Schedule (0 4 * * *)<br/>POST /api/schedules/cinema-cleanup"]
    end

    Stage <--> Sync
    Voice -->|"Auto-duck movie volume"| Stage
    Client -->|"REST (authFetch + CSRF)"| Guards
    Guards --> Service
    Service -->|"withRlsContext(actorId)"| PG
    Service -->|"Post-commit fan-out"| RT
    RT -->|"8 cinema.* events"| Client
    Cron -->|"cinema_cleanup_expired_rooms()"| PG
```

---

### 2.2 Database Schema, PostgreSQL 16 RLS & Migration `0016`

Migration file: `src/core/db/migrations/0016_add_cinema_rooms_rls.sql` (Drizzle schema files in `src/core/db/schema/cinema-*.ts` and `enums.ts`, re-exported via `src/core/db/schema/index.ts`).

#### Enums & Tables

| Object                 | Key Columns, Constraints & Indexes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| :--------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **6 PostgreSQL Enums** | `cinema_room_visibility` (`'mutual_friends' \| 'invite_only'`), `cinema_room_control_mode` (`'host_only' \| 'collaborative'`), `cinema_room_status` (`'active' \| 'ended'`), `cinema_playback_state` (`'idle' \| 'playing' \| 'paused'`), `cinema_video_source` (`'youtube'`), `cinema_danmaku_position` (`'scroll' \| 'top' \| 'bottom'`).                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `cinema_rooms`         | Internal `id` (UUIDv7 PK), external `public_id` (UUIDv4 UNIQUE), `owner_id` (FK cascade), `active_host_id` (FK set null), `title` (`1..80`), `visibility`, `control_mode`, `status`, `invite_code` (6-char ambiguous-free alphabet `A-HJ-NP-Z2-9`), `max_participants` (`1..6`, default `6`), `current_queue_item_id` (FK set null), `playback_state`, `playback_anchor_sec` (`0..86400`), `playback_anchor_at`, `playback_rate` (`IN (0.5, 0.75, 1, 1.25, 1.5, 1.75, 2)`), `state_version` (`>= 1` monotonic), `next_chat_seq` (`>= 0`), `last_activity_at`, `ended_at` (bound to `status`). Partial unique indexes: **`uq_cinema_rooms_one_active_per_owner`** (at most 1 active room per owner) and **`uq_cinema_rooms_active_invite_code`** (unique active code). |
| `cinema_room_members`  | `id`, `room_id` (FK cascade), `user_id` (FK cascade), `joined_at`, `last_seen_at`, `left_at`, `kicked_at`, `kicked_by_user_id` (FK set null), `voice_joined`, `voice_muted`, `voice_joined_at`. `UNIQUE(room_id, user_id)`. CHECK constraints: `chk_cinema_room_members_kick_marks_left` (kicked rows must set `left_at`) and `chk_cinema_room_members_voice_requires_active` (cannot be `voice_joined` if left or kicked). Partial indexes on active members by `(room_id, joined_at)` and `(user_id)`.                                                                                                                                                                                                                                                              |
| `cinema_queue_items`   | `id`, `public_id` (UUIDv4 UNIQUE), `room_id` (FK cascade), `added_by_user_id` (FK cascade), `source_type` (`'youtube'`), `source_video_id` (`1..32`), `title` (`1..160`), `channel_name`, `thumbnail_url`, `duration_sec` (`0..86400`), `position` (`>= 0`). Constraint **`uq_cinema_queue_items_room_position UNIQUE(room_id, position) DEFERRABLE INITIALLY DEFERRED`** enables atomic single-transaction drag/button reordering without transient unique violations.                                                                                                                                                                                                                                                                                               |
| `cinema_chat_messages` | `id`, `public_id` (UUIDv4 UNIQUE), `room_id` (FK cascade), `sender_id` (FK cascade), `seq` (`>= 1`), `body` (`1..300`), `fly_as_danmaku`, `danmaku_color`, `danmaku_position`, `video_time_sec` (`0..86400`). `UNIQUE(room_id, seq)` + index `idx_cinema_chat_messages_room_seq_desc` (`room_id, seq DESC`) for cursor pagination.                                                                                                                                                                                                                                                                                                                                                                                                                                    |

#### `SECURITY DEFINER` SQL/PL/pgSQL Functions & RLS Policies (15 Policies)

All 4 tables enable `ENABLE ROW LEVEL SECURITY` with explicit `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies (`cinema_chat_messages` intentionally has no `UPDATE` policy; messages are immutable):

- **5 Read/Policy Helpers (`STABLE SECURITY DEFINER SET search_path = public, pg_temp`):**
  1. `app_has_block_between(p_user_a, p_user_b)` — symmetric bidirectional block check against `public.blocks`.
  2. `app_are_mutual_followers(p_user_a, p_user_b)` — checks mutual `status = 'following'` edges in `public.follows`.
  3. `app_is_cinema_room_owner(p_room_id)` — avoids RLS self-recursion when child tables verify owner privileges.
  4. `app_is_cinema_room_member(p_room_id)` — verifies active, un-kicked membership AND absence of any block with the room owner.
  5. `app_can_access_cinema_room(p_room_id)` — grants read access to owners, active members, or unblocked non-kicked mutual followers of active `mutual_friends` rooms.
- **4 Atomic Transactional Procedures (`LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp`):**
  1. `cinema_sweep_stale_members(p_room_id, p_stale_cutoff, p_now)` — locks the room row (`FOR UPDATE`), evicts members with `last_seen_at < p_stale_cutoff` (clearing `voice_joined`/`voice_muted`), and promotes the next active host (`owner_id` prioritized first, then earliest `joined_at`).
  2. `app_cinema_admit_member(p_room_public_id, p_invite_code, p_member_row_id, p_stale_cutoff, p_now)` — single atomic admission gate supporting join-by-room-id or join-by-code, sweeping stale members, enforcing bidirectional blocks against **both** the room owner **and** every currently active co-member, enforcing room-scoped kick bans, enforcing `max_participants` (`<= 6`), returning uniform `'not_found'` vs `'room_full'` vs `'ok'`, and reclaiming/assigning `active_host_id`.
  3. `cinema_evict_on_block(p_blocker_id, p_blocked_id, p_now)` — runs inside `SocialService.blockUser()` transactions (`FOR UPDATE OF "r"`): an owner↔guest block evicts the guest; a guest↔guest block removes the blocker so guests cannot abuse block as a kick weapon against co-guests; promotes next host if needed and returns remaining member `public_id`s for silent post-commit Realtime updates.
  4. `cinema_cleanup_expired_rooms(p_idle_cutoff, p_purge_cutoff, p_limit)` — closes active rooms idle longer than `24h` (`status = 'ended'`, pauses playback, marks active members left) and purges ended rooms older than `24h` in bounded batches (`1..500`) under least-privilege `NOBYPASSRLS` DB roles.

---

### 2.3 Backend Domain Layer, REST API Surface & Security Hardening

#### Ports & Adapters (`src/core/cinema/`)

- `extractYoutubeVideoId()` (`youtube-url.ts`): Strict allowlist parser supporting bare 11-char IDs and `youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, `youtube-nocookie.com`, `www.youtube-nocookie.com`, `youtu.be` (`/watch?v=`, `/embed/`, `/shorts/`, `/live/`, `/v/`). Rejects private IPs, arbitrary hosts, `javascript:` schemes, credentials, and malformed IDs (SSRF/XSS-safe).
- `VideoMetadataProvider`:
  - `YoutubeOembedMetadataProvider` (`youtube-oembed-adapter.ts`): Fetches `https://www.youtube.com/oembed?url=...&format=json` with a `2,500ms` `AbortSignal.timeout`, strips control chars, clamps title (`160`) / channel (`120`), validates `thumbnail_url` strictly against `https://i.ytimg.com`, and falls back safely to `https://i.ytimg.com/vi/<id>/hqdefault.jpg`.
  - `OfflineVideoMetadataProvider` (`offline-metadata-adapter.ts`): Activated automatically when `NODE_ENV === 'test'` or `CINEMA_METADATA_PROVIDER=offline` so `npm run dev`, `npm test`, and `npm run build` operate 100% offline without `.env.local`.

#### Complete Cinema API & Schedule Surface (`19` Routes)

Every mutating endpoint enforces `enforceCsrfAndOrigin(request)`, byte-bounded JSON parsing (`parseCinemaJsonBody` — `8 KB` default, `48 KB` for WebRTC SDP signals), CSP-safe Zod v4 validation (`import '@/core/validation/zod-config'` on line 1), `CINEMA_RATE_LIMITS`, `assertCinemaAuthorized` (`src/modules/cinema/cinema.policy.ts`), `withRlsContext`, and cross-chunk `handleCinemaRouteError`.

| Endpoint                                                            | Methods        | Purpose & Key Guards                                                                                                                                                                                                                                                                    |
| :------------------------------------------------------------------ | :------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/v1/cinema/time`                                               | `GET`          | Lightweight `{ serverNowMs }` NTP-style clock sync ping (`no-store`).                                                                                                                                                                                                                   |
| `/api/v1/cinema/rooms`                                              | `GET`, `POST`  | List mutual-friends active lobby rooms + user's own active room (`GET`); create room with optional initial YouTube URL (`POST`, rate limit `5 / 10m`, enforces max 1 active room/owner with `409` + `activeRoomPublicId`).                                                              |
| `/api/v1/cinema/rooms/join-by-code`                                 | `POST`         | Join any active room by 6-char invite code (`10 / 5m`), returning uniform `404 NOT_FOUND` on invalid code, kick ban, or bidirectional block.                                                                                                                                            |
| `/api/v1/cinema/rooms/[roomPublicId]`                               | `GET`, `PATCH` | Fetch full room snapshot (`room`, `members`, `queue`, recent `messages`); update room title / `visibility` / `controlMode` (`PATCH`, owner-only, `15 / 60s`).                                                                                                                           |
| `/api/v1/cinema/rooms/[roomPublicId]/join`                          | `POST`         | Admit actor via room URL (with optional `?code=`), sweeping stale members (`90s`) and checking capacity (`<= 6`).                                                                                                                                                                       |
| `/api/v1/cinema/rooms/[roomPublicId]/leave`                         | `POST`         | Mark actor left, clear voice state, trigger host failover if actor was `activeHost`, fan out `cinema.member.changed`.                                                                                                                                                                   |
| `/api/v1/cinema/rooms/[roomPublicId]/end`                           | `POST`         | Owner-only permanent room termination (`status = 'ended'`), clearing active members and broadcasting `cinema.room.ended`.                                                                                                                                                               |
| `/api/v1/cinema/rooms/[roomPublicId]/heartbeat`                     | `POST`         | Keep-alive member presence (`20 / 60s` fixed window) + lazy stale-member sweep.                                                                                                                                                                                                         |
| `/api/v1/cinema/rooms/[roomPublicId]/invite-code/rotate`            | `POST`         | Owner-only cryptographic 6-char invite code rotation (`randomBytes`, `A-HJ-NP-Z2-9`).                                                                                                                                                                                                   |
| `/api/v1/cinema/rooms/[roomPublicId]/members/[memberPublicId]/kick` | `POST`         | Owner-only permanent room-scoped kick ban (`kicked_at`, `left_at`, voice teardown) + member eviction broadcast.                                                                                                                                                                         |
| `/api/v1/cinema/rooms/[roomPublicId]/playback`                      | `POST`         | Authoritative play / pause / seek / rate (`0.5x..2x`) / switch-track / next-track mutation (`25 / 10s`); enforces `host_only` vs `collaborative` control mode, bumps `state_version`, broadcasts `cinema.playback.synced`.                                                              |
| `/api/v1/cinema/rooms/[roomPublicId]/queue`                         | `POST`         | Append YouTube item (`<= 50` items/room, `20 / 60s`, resolves oEmbed/offline metadata, auto-selects if queue was empty).                                                                                                                                                                |
| `/api/v1/cinema/rooms/[roomPublicId]/queue/reorder`                 | `PATCH`        | Atomic full-list reorder leveraging `DEFERRABLE INITIALLY DEFERRED` `(room_id, position)` constraint.                                                                                                                                                                                   |
| `/api/v1/cinema/rooms/[roomPublicId]/queue/[itemPublicId]`          | `DELETE`       | Remove queue item (`owner`, `activeHost`, collaborative member, or item submitter) and re-advance `current_queue_item_id` if active item was removed.                                                                                                                                   |
| `/api/v1/cinema/rooms/[roomPublicId]/messages`                      | `GET`, `POST`  | Cursor-paginated room chat history (`GET`, default `50`, max `100`); send sanitized chat / flying-text message (`POST`, `12 / 10s`, max `300` chars, atomic `next_chat_seq` allocation via `FOR UPDATE`, broadcasts `cinema.chat.created`).                                             |
| `/api/v1/cinema/rooms/[roomPublicId]/reactions`                     | `POST`         | Ephemeral reaction burst endpoint (`18 / 10s`, retained server-side for API backward compatibility; UI removed reaction bar per user request).                                                                                                                                          |
| `/api/v1/cinema/rooms/[roomPublicId]/voice`                         | `POST`         | Toggle `voiceJoined` / `voiceMuted` state (`20 / 60s`), broadcasting `cinema.member.changed` so peers reconcile WebRTC mesh edges.                                                                                                                                                      |
| `/api/v1/cinema/rooms/[roomPublicId]/voice/signal`                  | `POST`         | Targeted peer-to-peer WebRTC SDP (`<= 32 KB`) / ICE candidate (`<= 2 KB`) relay (`150 / 60s`, `48 KB` JSON cap); verifies both sender and target are active `voiceJoined` members in the same room with no block, publishing `cinema.voice.signal` strictly to `user:<targetPublicId>`. |
| `/api/schedules/cinema-cleanup`                                     | `POST`         | Private `@vercel/schedules` maintenance route (`0 4 * * *` in `vercel.json`) closing rooms idle `> 24h` and purging ended rooms `> 24h`. Outside Vercel (`VERCEL !== '1'`), fails closed (`403 FORBIDDEN`) unless a constant-time `Bearer ${CRON_SECRET}` (`>= 16` chars) matches.      |

#### Platform Security, Realtime & Cross-Module Wiring

- **Strict CSP Update (`src/core/security/headers.ts`):** Added `https://www.youtube.com` and `https://s.ytimg.com` to `script-src`, `https://www.youtube-nocookie.com` and `https://www.youtube.com` to `frame-src`, and `https://i.ytimg.com` to `img-src`. Production CSP retains strict `'nonce-...'` + `'strict-dynamic'` with **zero** `'unsafe-eval'` or `'wasm-unsafe-eval'`.
- **Realtime Events (`src/core/realtime/types.ts`):** Added `8` event names (`cinema.room.updated`, `cinema.room.ended`, `cinema.member.changed`, `cinema.playback.synced`, `cinema.queue.updated`, `cinema.chat.created`, `cinema.reaction.burst`, `cinema.voice.signal`), routed exclusively through `RealtimePresenceProvider` on the user's existing `subscribe`-only `user:<public_id>` channel (`subscribeCinemaEvent`).
- **Live Block Eviction (`src/modules/social/social.service.ts`):** Blocking a user atomically invokes `cinemaService.evictActiveRoomMembersOnBlockInTx(tx, ...)` inside the same PostgreSQL transaction as follow/call/notification cleanup and fans out neutral `cinema.member.changed` events post-commit without leaking block status.
- **1:1 DM Call & Logout Mutual Exclusion (`src/lib/cinema/voice-session-registry.ts`):** Lightweight teardown registry invoked by `CallProvider` (before starting/accepting a 1:1 call), `SeeMoreMenu` (on logout), and `SecuritySessionsPanel` (on current-session revocation) so a user never holds simultaneous open microphones across DM calls and Cinema Voice Lounge.
- **E2EE DM Cinema Invite Cards (`src/lib/cinema/invite-link.ts`, `src/components/messages/message-bubble-row.tsx`):** `extractCinemaInviteFromMessage()` scans decrypted DM plaintext purely client-side for same-origin (or relative) `/cinema/<uuidv4>?code=<6-char>` links and renders a rich clickable invite card (`Phòng chiếu chung` + `Tham gia ngay`) without ever sending message content to the server.

---

### 2.4 Client-Side Engines (`src/lib/cinema/`)

1. **NTP-Style Playback Clock & Drift Engine (`sync-engine.ts`):**
   - Computes median `clockOffsetMs = serverNowMs - midpoint` across 3 RTT samples (`computeMedianClockOffsetMs`) to filter out transient network spikes.
   - Evaluates drift against the server anchor (`playbackAnchorSec + elapsedSec * playbackRate`):
     - `|drift| < 0.35s`: `noop` (smooth playback, zero micro-stutters).
     - `0.35s <= |drift| < 1.8s`: gentle `±0.05x` playback-rate nudge (`nudge`), escalating to `seek` after `2` consecutive minor drifts.
     - `|drift| >= 1.8s` (or non-playing state): immediate hard `seek`.
   - Applies an `850ms` remote echo suppression window (`CINEMA_REMOTE_ECHO_SUPPRESSION_MS`) whenever applying an authoritative state update so local YouTube events triggered by programmatic `play`/`pause`/`seekTo` do not bounce back to `/playback`.
2. **YouTube IFrame Controller (`youtube-player.ts`):**
   - Loads `https://www.youtube.com/iframe_api` singleton with 15s timeout and mounts `youtube-nocookie.com` embeds with `controls: 1, fs: 0, rel: 0, playsinline: 1`.
   - Bridges native player clicks (clicking play/pause/scrub inside the YouTube frame) directly into TOMATO's authoritative `/playback` sync for authorized controllers (and reverts unauthorized viewers back to room state).
   - Handles browser autoplay policies gracefully by surfacing the one-tap unmute-and-sync overlay (`autoplayBlocked`).
3. **60 FPS Top-Scroll Avatar Flying Chat Canvas (`danmaku-engine.ts`):**
   - Renders flying chat pills strictly on an HTML5 `<canvas>` overlay (`pointer-events-none`) with zero React re-renders during motion (`MAX_ACTIVE_ITEMS = 60`).
   - Simplified per user direction to **top-scroll mode only** (`topHalfOnly: true`), featuring a **circular sender profile photo** neatly to the left of each pill (cached `HTMLImageElement` with LRU cap `MAX_CACHED_AVATARS = 32` + deterministic initials/color fallback) and vertically centered pill text, respecting user **Opacity** (`30%–100%`), **Text Size** (`sm`/`md`/`lg` = `14px`/`17px`/`21px`), and OS `prefers-reduced-motion` (static 4.2s fade instead of horizontal scroll).
4. **WebRTC Full-Mesh Voice Lounge Engine (`voice-mesh-engine.ts`):**
   - Manages up to `5` simultaneous peer `RTCPeerConnection`s (`6` total participants) using `echoCancellation`, `noiseSuppression`, and `autoGainControl` audio tracks.
   - Uses deterministic lexicographical offer assignment (`selfPublicId < peerPublicId` creates offer) to eliminate WebRTC signaling glare, buffers early remote ICE/SDP signals until peer creation/`setRemoteDescription`, and tears down cleanly on `leave`/`pagehide`/logout.
   - Runs an `80ms` Web Audio `AnalyserNode` RMS detector (`SPEAKING_RMS_THRESHOLD = 0.028`) driving live green speaking rings on avatars plus a `700ms` release-debounced **Auto-Ducking** hook (`onAnyRemoteSpeakingChanged`) that temporarily lowers movie volume while friends speak.

---

### 2.5 UI/UX Architecture, Iterative User Refinements & Flappy Orbs Mobile Polish

- **Lobby Hub (`src/components/cinema/cinema-hub-view.tsx`):**
  - Clean header with quick join-by-code pill (centered placeholder across both VI and EN locales) + **"Create room"** modal whose **Room name** input auto-prefills with `<DisplayName>'s screening room` / `Phòng phim của <DisplayName>` from the signed-in user's profile.
  - Displays the user's own active room banner (if one exists) and live mutual-friends rooms with YouTube thumbnails, participant counts, and one-tap join.
- **Screening Stage & Fullscreen Ergonomics (`src/components/cinema/cinema-stage.tsx`):**
  - Renders the 16:9 YouTube player + 60 FPS flying chat canvas + compact system toolbar (Timeline scrub bar, local Volume mute/slider, Speed selector `0.5x–2x`, live `Synced` / `Đã đồng bộ` pill, Fullscreen toggle).
  - Redundant Tomato Play/Pause, Rewind (`-10s`), Forward (`+10s`), and Subtitle (`CC`) buttons were removed so users interact directly with YouTube's native player frame controls without duplication or visual clutter.
  - Entering fullscreen (`isFullscreen === true`) hides the entire custom system toolbar and reveals only a minimal floating `Minimize2` exit-fullscreen button (`bottom-14 right-3`, `opacity-55 hover:opacity-100`) so mobile/touch browsers without an `Esc` key can exit cleanly without overlapping YouTube's bottom bar.
- **Chat & Queue Side Panel (`src/components/cinema/cinema-side-panel.tsx`):**
  - Houses **Chat** and **Queue** tabs, integrated `EmojiPickerPopover` (shared with `/messages`), the `[Bay lên màn hình]` toggle, and the **Text Fly Settings** popover (`Hiển thị chữ bay`, `Độ mờ`, `Cỡ chữ: Nhỏ/Vừa/Lớn`) tucked neatly in the chat composer header strip.
- **Voice Lounge Bar (`src/components/cinema/cinema-voice-bar.tsx`):**
  - Displays only direct action buttons (removed redundant `"Giọng nói"` / `"Voice"` label), localized in Vietnamese as `"Vào cuộc gọi thoại chung"` and `"Rời cuộc gọi"`, plus Mute, Auto-Ducking toggle, and per-peer avatar volume/mute popovers.
- **Invite Friends Modal (`src/components/cinema/cinema-share-invite-modal.tsx`):**
  - Stacks the 6-char room code cleanly above a wrapping equal-width row of **Copy code** and **Copy link** buttons (`flex-wrap`, `flex-1`, `whitespace-nowrap`) with mobile-friendly padding (`p-4 sm:p-5`, `p-3 sm:p-3.5`), plus direct multi-recipient E2EE DM invite delivery (`<= 5` friends per send).
- **Flappy Orbs Mobile Polish (`src/components/games/flappy-orbs/flappy-orbs-game-view.tsx`):**
  - Updated the end-of-game statistics screen's **Maps**, **Orbs**, and **Leaderboard** buttons to render **icon-only on mobile (`< sm`)** (`<span className="hidden sm:inline">`) with `h-10` tap targets and preserved `aria-label`/`title`, eliminating text overflow on narrow mobile screens while keeping icon+label on desktop.

---

### 2.6 Critical Bugs & Console Issues Diagnosed and Fixed

| #     | Symptom / Failure Observed                                                                                                                                                      | Root Cause                                                                                                                                                                                                                                                                                                                                                                  | Exact Fix & Verification                                                                                                                                                                                                                                                                                                |
| :---- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | `npm run test:integration` failed with PostgreSQL `42702: column reference "room_id" is ambiguous` during `app_cinema_admit_member` and `cinema_evict_on_block`.                | PL/pgSQL `RETURNS TABLE ("room_id" uuid, ...)` declares output columns as implicit OUT variables inside the function scope, colliding with unqualified `WHERE "room_id" = ...` clauses.                                                                                                                                                                                     | Explicitly aliased every table (`AS "cr"`, `AS "cm"`, `AS "r"`, `AS "m"`) and qualified every column reference in `0016_add_cinema_rooms_rls.sql`. Re-ran `npm run db:migrate` + `npm run test:integration` (`21/21` files, `62/62` tests under `NOBYPASSRLS`).                                                         |
| **2** | Entering `/cinema/[roomPublicId]` in `npm run dev` logged `POST /join` → immediate `POST /leave` → `6× GET /time` → `POST /playback` & `/heartbeat` failing with `NOT_FOUND`.   | React 19 Strict Mode executes a synthetic `mount → cleanup → remount` cycle in development. The mount `useEffect` shared a mutable `mountedRef` and fired `keepalive POST /leave` unconditionally on cleanup before/during initial join, self-evicting the user while the remounted tab kept running.                                                                       | Scoped each mount `useEffect` with a local `cancelled` flag + `AbortController`, tracked confirmed membership in `joinedRoomRef`, kept immediate `keepalive` leave strictly on `pagehide`, and deferred SPA-unmount leave by `200ms` (`pendingRoomLeaveTimers`) canceled on immediate remount (`cinema-room-view.tsx`). |
| **3** | `POST /playback` and `POST /heartbeat` returned HTTP `500` instead of `404` in `next dev` while logging `errorName: "CinemaDomainError", errorCode: "NOT_FOUND"`.               | Next.js 16 Turbopack dev mode compiles each Route Handler into a separate server chunk, while `globalThis.__tomatoCinemaService` is instantiated in the first chunk loaded. `error instanceof CinemaDomainError` evaluates `false` across distinct class constructors from different chunks.                                                                                | Branded `CinemaDomainError` with `Symbol.for('tomato.cinema.CinemaDomainError')` and exported cross-chunk `isCinemaDomainError()` (`cinema.errors.ts`) + `isAuthDomainErrorLike()` (`_utils.ts`). Added cross-chunk regression test in `tests/security/cinema-bola.security.test.ts`.                                   |
| **4** | DevTools showed `2 issues` (`⚑`) and Console warning `VM130:1: The powerPreference option is currently ignored when calling requestAdapter() on Windows (crbug.com/369219127)`. | (a) Several Cinema `<input>` elements lacked `id`/`name`/`autoComplete`, triggering Chrome DevTools Form/Autofill issues (`⚑`). (b) Verified via `git grep` that zero TOMATO code on `/cinema` invokes WebGPU `requestAdapter()` or `powerPreference`; `VM130:1` originates inside Chromium-on-Windows within YouTube's cross-origin embed iframe (or a browser extension). | Added explicit `id`, `name`, and `autoComplete="off"` to every `<input>` across all 6 Cinema UI components (`a345e99`). Documented `crbug.com/369219127` honestly as upstream cross-origin Chromium/YouTube behavior that parent-page code cannot suppress.                                                             |
| **5** | Mobile screenshot showed **Copy link** button clipped outside the right edge of the "Invite friends" modal (`CinemaShareInviteModal`).                                          | `X C P R V D` + `[Copy code]` + `[Copy link]` sat on a single non-wrapping flex row (`~410px` total width) inside a `220px–290px` mobile card inner width.                                                                                                                                                                                                                  | Stacked the room code on its own row above a wrapping, equal-width `flex-1` button row with responsive mobile padding (`85372fa`).                                                                                                                                                                                      |

---

### 2.7 Governance & Durable Guardrails Codified (`/learn`)

Per explicit user approval of two `/learn` proposals during this session:

1. **`AGENTS.md` §3 (`9c45942`):** Added **"Product Scale & Unconstrained Innovation (< 1,000 Users, Production-Ready)"** — empowering future sessions to evaluate incremental Drizzle migrations (`0014+` with RLS) and modern `$0` client-heavy web-native technologies (Three.js/R3F, WebGL2/WebGPU, Yjs CRDTs, WebRTC, Spatial Audio, WASM, Web Push) while keeping strict CSP hygiene, offline fallbacks, and CI parity.
2. **`.agents/rules/tomato-security-backend.md` (`a345e99`):** Codified the **Turbopack Cross-Chunk Domain Error Guard** (`Symbol.for(...)` branding + `is*DomainError()`).
3. **`.agents/rules/tomato-db-migrations.md` (`a345e99`):** Codified **PL/pgSQL `RETURNS TABLE` Column Qualification** (explicit table aliases + `NOBYPASSRLS` `npm run test:integration` verification).
4. **`.agents/rules/tomato-ui-ux.md` (`a345e99`):** Codified **DevTools-Clean Form Controls** (`id`/`name`/`autoComplete`), **React 19 Strict Mode Safe Mount/Teardown**, and **Embedded Third-Party Player Ergonomics**.

---

### 2.8 Complete File Inventory

| Area                             | Files Created / Modified                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Database & Migration**         | `src/core/db/schema/enums.ts`, `cinema-rooms.ts`, `cinema-room-members.ts`, `cinema-queue-items.ts`, `cinema-chat-messages.ts`, `index.ts`; `src/core/db/migrations/0016_add_cinema_rooms_rls.sql`, `meta/0016_snapshot.json`, `meta/_journal.json`                                                                                                                                                                                                                                                                                                                                      |
| **Core Adapters & Platform**     | `src/core/cinema/{index,types,youtube-url,youtube-oembed-adapter,offline-metadata-adapter}.ts`; `src/core/realtime/types.ts`; `src/core/security/{headers,http-response}.ts`; `vercel.json`                                                                                                                                                                                                                                                                                                                                                                                              |
| **Cinema Domain Module**         | `src/modules/cinema/{index,cinema.errors,cinema.messages,cinema.policy,cinema.schemas,cinema.repository,cinema.service}.ts`; `src/modules/social/social.service.ts`                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **REST API & Schedule Routes**   | `src/app/api/v1/cinema/_utils.ts`, `time/route.ts`, `rooms/route.ts`, `rooms/join-by-code/route.ts`, `rooms/[roomPublicId]/{route,join,leave,end,heartbeat,playback,messages,reactions,voice,voice/signal,invite-code/rotate,members/[memberPublicId]/kick,queue,queue/reorder,queue/[itemPublicId]}/route.ts`; `src/app/api/schedules/cinema-cleanup/route.ts`                                                                                                                                                                                                                          |
| **Client Engines**               | `src/lib/cinema/{player-types,sync-engine,youtube-player,danmaku-engine,voice-mesh-engine,voice-session-registry,invite-link}.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Pages, UI & Cross-App Wiring** | `src/app/(dashboard)/cinema/{page.tsx,[roomPublicId]/page.tsx}`; `src/components/cinema/{cinema-hub-view,cinema-room-client-loader,cinema-room-view,cinema-stage,cinema-side-panel,cinema-voice-bar,cinema-share-invite-modal}.tsx`; `src/components/layout/see-more-menu.tsx`; `src/components/messages/message-bubble-row.tsx`; `src/components/calls/call-provider.tsx`; `src/components/realtime/{realtime-presence-context.ts,realtime-presence-provider.tsx}`; `src/components/settings/security-sessions-panel.tsx`; `src/components/games/flappy-orbs/flappy-orbs-game-view.tsx` |
| **i18n**                         | `src/lib/i18n/messages/{vi,en}/{cinema,errors,navigation}.ts`, `src/lib/i18n/messages/{vi,en}.ts`, `src/lib/i18n/error-translator.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Tests**                        | `tests/integration/cinema-rls.integration.test.ts`; `tests/security/cinema-bola.security.test.ts`; `tests/unit/cinema-client-engines.test.ts`; `tests/unit/{i18n,security-http-cookies-headers}.test.ts`                                                                                                                                                                                                                                                                                                                                                                                 |
| **Config & Rules**               | `AGENTS.md`, `eslint.config.mjs`, `.prettierignore`, `tsconfig.json`, `.agents/rules/{tomato-security-backend,tomato-db-migrations,tomato-ui-ux}.md`                                                                                                                                                                                                                                                                                                                                                                                                                                     |

---

## 3. Potential Pitfalls & Invariants to Watch Out For

1. **PL/pgSQL `RETURNS TABLE` Column Ambiguity (`42702`):**
   - **Pitfall:** Any output column name in `RETURNS TABLE ("room_id" uuid, ...)` shadows table columns inside PL/pgSQL statements and throws `42702` at runtime (not caught by `drizzle-kit check`).
   - **Rule:** Always alias tables (`AS "cr"`, `AS "cm"`) and qualify every column in PL/pgSQL functions; always verify new migrations with `npm run db:migrate` and `npm run test:integration` under `NOBYPASSRLS`.
2. **Turbopack Cross-Chunk `instanceof` Failure (`500` Masking `404`/`401`):**
   - **Pitfall:** In Next.js 16 Turbopack dev mode, `error instanceof *DomainError` fails when a `globalThis` service singleton throws from a different server chunk than the calling Route Handler.
   - **Rule:** Brand every custom `*DomainError` with `Symbol.for('tomato.<module>.<ErrorName>')` and check via `is*DomainError()` in `_utils.ts`.
3. **React 19 Strict Mode Premature Teardown (`POST /leave`):**
   - **Pitfall:** Firing `keepalive` room-leave requests unconditionally inside `useEffect` cleanup causes React 19 Strict Mode's synthetic dev unmount to evict the user right after `POST /join`.
   - **Rule:** Always guard async mount effects with a local `cancelled` flag + `AbortController`, fire immediate `keepalive` leave only on `pagehide`, and defer SPA-unmount leave (`~200ms`) with remount cancellation (`pendingRoomLeaveTimers`).
4. **Embedded YouTube Native Player Controls & `crbug.com/369219127`:**
   - **Pitfall:** Overlaying badges or custom controls near YouTube's top-right (`🔊`, `CC`, `⚙️`) or bottom scrub bar obstructs native controls; duplicating Play/Pause, Seek, or CC buttons creates confusing desync. Meanwhile, Chromium on Windows may still log `VM130:1: powerPreference option is currently ignored when calling requestAdapter()` from YouTube's cross-origin iframe — this is an upstream Chromium bug, not a TOMATO defect.
   - **Rule:** Keep `CinemaStage` minimal, keep flying chat settings inside `CinemaSidePanel`, hide the system toolbar in fullscreen (`!isFullscreen`), and keep the floating exit-fullscreen button at `bottom-14 right-3` clear of YouTube's bottom bar.
5. **Queue Reordering & `DEFERRABLE INITIALLY DEFERRED`:**
   - **Pitfall:** Updating queue positions inside a single `UPDATE` without `DEFERRABLE INITIALLY DEFERRED` on `uq_cinema_queue_items_room_position` causes transient duplicate-key violations during swaps.
   - **Rule:** Keep `uq_cinema_queue_items_room_position` deferred and perform reorders atomically inside one RLS transaction.
6. **Guest↔Guest Block Eviction Asymmetry:**
   - **Pitfall:** Allowing a blocked guest to evict another guest in a third user's room would let non-owners grief/kick co-guests by blocking them.
   - **Rule:** Preserve `cinema_evict_on_block` semantics: owner↔guest blocks evict the guest, whereas guest↔guest blocks remove the blocker themselves — always silently without disclosing block status.
7. **DM Call vs. Cinema Voice Lounge Microphone Contention:**
   - **Pitfall:** Leaving Cinema Voice active while starting or accepting a 1:1 DM call locks hardware mics on mobile browsers and mixes audio across contexts.
   - **Rule:** Keep `teardownActiveCinemaVoiceSession()` wired into `CallProvider` (start + accept), `SeeMoreMenu` (logout), and `SecuritySessionsPanel` (current-session revocation).
8. **Strict Production CSP & YouTube Origins:**
   - **Pitfall:** Broadening `frame-src` or `img-src` to wildcards (`https:`) weakens XSS/exfiltration containment; removing `youtube-nocookie.com` / `i.ytimg.com` / `s.ytimg.com` breaks Cinema embeds in production.
   - **Rule:** Keep `src/core/security/headers.ts` allowlisted exclusively to official YouTube embed origins and never add `'unsafe-eval'` in production.
9. **100% Offline Parity (`CINEMA_METADATA_PROVIDER=offline`):**
   - **Pitfall:** Calling live `youtube.com/oembed` during tests or offline dev would make `npm test` flaky and violate `AGENTS.md` §3.
   - **Rule:** Route all metadata lookups through `getVideoMetadataProvider()` so `NODE_ENV === 'test'` and offline environments automatically use `OfflineVideoMetadataProvider`.
10. **Mobile Narrow-Viewport Button Overflow (`320px–390px`):**
    - **Pitfall:** Placing multiple labeled buttons next to wide monospace codes or 3-column game-over grids causes right-edge clipping on mobile, especially with longer Vietnamese labels (`Chép liên kết`, `Bảng xếp hạng`).
    - **Rule:** Stack codes above `flex-wrap` `flex-1` action rows in modals (`CinemaShareInviteModal`), use mobile icon-only buttons with `aria-label`/`title` in tight 3-column strips (`FlappyOrbsGameView`), and keep `id`/`name`/`autoComplete` on every `<input>`.
11. **`public/summaryreports/` Hygiene & Prettier Formatting:**
    - **Pitfall:** Files under `public/` are served statically by Next.js, and `.prettierignore` does **not** ignore `public/summaryreports/`.
    - **Rule:** Never place secrets, tokens, or real PII inside `public/summaryreports/`, and always run `npx prettier --write` on new/edited reports before committing.

---

## 4. Operational Workflows & Runbooks

### 4.1 Applying Migration `0016` & Verifying PostgreSQL 16 RLS (`NOBYPASSRLS`)

```bash
# 1. Apply Drizzle migrations against local or Neon Direct PostgreSQL URL
npm run db:migrate

# 2. Verify all 21 integration suites (including cinema-rls.integration.test.ts under tomato_rls_verify_role)
npm run test:integration
```

### 4.2 Cinema Maintenance Cleanup (`@vercel/schedules`)

- **Production (Vercel):** Configured automatically in `vercel.json` under `schedules["cinema-cleanup"]` (`0 4 * * *` daily UTC) targeting `src/app/api/schedules/cinema-cleanup/route.ts`. Closes active rooms idle `> 24h` and purges ended rooms older than `24h` (`<= 500` rooms per batch).
- **Local / Manual Trigger (outside Vercel):** Requires `CRON_SECRET` (`>= 16` chars) in `.env.local`:
  ```bash
  curl -X POST http://localhost:3000/api/schedules/cinema-cleanup \
    -H "Authorization: Bearer <YOUR_CRON_SECRET>" \
    -H "Content-Type: application/json" \
    -d '{"name":"cinema-cleanup"}'
  ```

### 4.3 Offline / Zero-Env Development Mode

`npm run dev`, `npm test`, and `npm run build` operate 100% offline without `.env.local` using:

- `OfflineVideoMetadataProvider` (set `CINEMA_METADATA_PROVIDER=offline` explicitly to disable live YouTube oEmbed fetches in local dev)
- Local SSE Realtime adapter (`/api/v1/realtime/stream`)
- `StunFallbackTurnProvider` for local WebRTC voice mesh testing

### 4.4 Mandatory Pre-Push CI Parity Sequence

Per `AGENTS.md` §2, always run all 5 repo-wide commands before committing or pushing to GitHub (on Windows, run `npm run build` outside restricted sandboxes if Turbopack NTFS junctions fail with `os error 5`):

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

### 4.5 Manual QA Checklist (Desktop & Mobile at `http://localhost:3000`)

- **Lobby & Room Creation (`/cinema`):** Open from `"Xem thêm"` menu → verify centered 6-char invite code placeholder in both VI and EN; click **Create room** → verify Room name prefills with the signed-in user's display name; paste a YouTube URL and open room.
- **Synced Playback & Fullscreen (`/cinema/[roomPublicId]`):** Join with 2 accounts in separate browser profiles → click YouTube's native Play/Pause/Scrub on the host → verify the viewer syncs within `< 0.5s` and unauthorized viewers cannot hijack playback in `host_only` mode. Enter fullscreen → confirm Tomato's bottom system toolbar hides completely and the subtle floating exit-fullscreen button works cleanly on touch/mobile.
- **Top-Scroll Avatar Flying Chat & Emoji Picker:** Toggle `Bay lên màn hình`, open Text Fly Settings (`Hiển thị chữ bay`, `Độ mờ`, `Cỡ chữ`) inside the chat composer bar, insert emojis via the picker, and send a message → confirm vertically centered pill text with a circular sender avatar smoothly scrolls across the upper half of the video.
- **Voice Lounge & DM Call Mutual Exclusion:** Click `"Vào cuộc gọi thoại chung"` on 2 accounts → verify live speaking rings, auto-ducking of movie volume while the peer speaks, per-peer volume slider, and `"Rời cuộc gọi"`. While connected to Cinema Voice, start or accept a 1:1 DM call → confirm Cinema Voice tears down cleanly before the DM call acquires the mic.
- **Invite Modal on Mobile (`320px–390px`):** Open **Invite friends** in both English and Vietnamese → verify the 6-character code stacks cleanly above full-width **Copy code** and **Copy link** buttons with zero right-edge clipping; send an invite via Messages and confirm the recipient sees a clickable `Phòng chiếu chung` invite card in `/messages`.
- **Live Block Eviction & Flappy Orbs Mobile:** Block an active room guest → confirm immediate silent eviction and uniform `404` on re-entry. Open `/games/flappy-orbs` on mobile width (`< 640px`) and finish a run → confirm **Maps**, **Orbs**, and **Leaderboard** buttons display cleanly as icons with zero text overflow.

### 4.6 Updating the Local Codebase Knowledge Graph (`graphify-out/`)

Whenever major modules or routes are added, refresh the local graph incrementally (leaving `graphify-out/` untracked in Git):

```bash
python -c "from graphify.watch import _rebuild_code; from pathlib import Path; _rebuild_code(Path('.'))"
```
