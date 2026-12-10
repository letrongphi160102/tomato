# TOMATO — Engineering Handover Report (`summary_report_2`)

- **Session Window:** `2026-12-03` – `2026-12-07` (`Asia/Ho_Chi_Minh`)
- **Repository / Branch:** `c:\tomato` (`origin/main`)
- **Platform Stack:** Next.js `16.4.6` (App Router + Turbopack), React `19.3.1`, TypeScript `6.0.2` (`strict: true`), Node.js `24.x`, PostgreSQL 16 + Drizzle ORM + RLS (`NOBYPASSRLS`), Redis (Upstash REST / `ioredis`), Zero-Knowledge WebCrypto E2EE, Web Workers (`OffscreenCanvas`), IndexedDB, `@vercel/schedules`, Vitest `5.1.1`
- **Session Deliverables:** `4` commits pushed to `origin/main` delivering the end-to-end **Zero-Knowledge E2EE Private Diary (`/diary`)**, PostgreSQL 16 RLS migration `0015` + nightly Vercel Schedule cleanup, Diary photo-picker / anytime-editing / calendar-bounds fixes, a **Modern Soft-Card Settings Redesign** optimized for mobile browsers (with manual time zone UI removed), and a zero-collapse CSS Grid mirror fix eliminating mobile keyboard scroll jumping in Archive edit mode.

---

## 1. Executive Summary & Commit Ledger

All changes produced during this session were verified against full repository quality gates (`prettier --check`, `typecheck`, `eslint`, `npm test`, live PostgreSQL 16 RLS integration `tests/integration/diary-rls.integration.test.ts`, `npm run build`, and `npm audit --audit-level=high`) and pushed cleanly to `origin/main`.

| Commit    | Date       | Scope                  | Summary                                                                                                                                                                                                                                                                                                                                      |
| :-------- | :--------- | :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2a41102` | 2026-12-04 | `feat(diary,settings)` | Implemented the full Zero-Knowledge E2EE **Private Diary** (`/diary`), PostgreSQL 16 RLS migration `0015`, REST APIs, Web Worker image processing (`OffscreenCanvas` + ThumbHash), IndexedDB drafts, progressive diacritic-insensitive search, logout/revocation hygiene, `@vercel/schedules` nightly cleanup, and bilingual `vi`/`en` copy. |
| `d5665f5` | 2026-12-04 | `style(diary)`         | Formatted 18 Diary module, component, schema, i18n, and test files with Prettier after GitHub Actions `npm run format:check` flagged style drift.                                                                                                                                                                                            |
| `1b47980` | 2026-12-06 | `fix(diary,settings)`  | Fixed live `FileList` photo-picker bug & mobile quick-add tile; unlocked anytime editing for all existing diary entries; bounded Archive Calendar navigation (`earliestEntryDate` → current month); modernized all `/settings/*` pages for mobile browsers; removed the manual Time Zone selector UI from `/settings/display`.               |
| `5f4081d` | 2026-12-07 | `fix(diary)`           | Eliminated mobile keyboard scroll jumping on `/diary?view=archive` by replacing post-paint JS `textarea.style.height = 'auto'` resizing with a zero-collapse CSS Grid mirror + `[overflow-anchor:none]` and adding a source regression guard.                                                                                                |

> **Repository Evolution Note:** Subsequent commits on `origin/main` after `5f4081d` (`00ba71d`, `4c5f506`, `9c45942`, `a345e99`, `85372fa`) built separately on this baseline (2.5D Christmas train scene, `.agents/**` CI exclusion updates, and synced Watch-Together Cinema + migration `0016` + `cinema-cleanup` schedule in `vercel.json`). All Diary & Settings foundations documented below remain active and untouched in production.

---

## 2. Features & Architectural Deep Dive

### 2.1 Zero-Knowledge E2EE Private Diary (`/diary`) — Commits `2a41102` & `d5665f5`

#### Security & Zero-Knowledge Cryptographic Model (`src/lib/diary/diary-cipher.ts`)

- **Strict Client-Side Zero-Knowledge:** Diary text, image metadata (`fileKey`, `fileIv`, `ciphertextSha256`, dimensions, `mimeType`, `thumbhash`), and binary photo files are encrypted strictly in the browser via WebCrypto before leaving the device. The server stores only opaque ciphertext, `crypto_header`, and encrypted binary blobs (`application/octet-stream`).
- **Sync PIN Key Reuse & Bootstrap Key Exclusion:**
  - Reuses TOMATO's existing 6-digit Sync PIN backup key (`ECDH-P256-HKDF-AES256GCM` + `ECDSA P-256` signature), gated cleanly by `MandatoryPinSetupPanel` / `PinBackupModal` in `DiaryWorkspace`.
  - **Double-Sided Bootstrap Key Exclusion:** Unlike standard 1:1 messaging where a server-derived default inbox bootstrap key can bridge initial delivery, Diary **strictly excludes** `excludedBootstrapKeyFingerprint` (and `'Hộp thư mặc định'`) from `wrappedKeys` during encryption **and** rejects any entry signed by or decrypted via the bootstrap key during decryption.
- **Cryptographic Binding of `senderSigningPublicKeyJwk`:** During `decryptDiaryEntry()`, even when `senderLocalMatch` is absent (e.g., reading older entries after a Forgot PIN reset), the client validates `senderSigningPublicKeyJwk` and recomputes the device fingerprint against trusted non-bootstrap bundles (`trustedSigningKeys`), preventing server-side signing key substitution attacks.
- **Strict AAD & Integrity Guarantees:**
  - Entry text/metadata AEAD AAD binds `userPublicId`, `entryPublicId`, and `entryDate` (swapping an entry across dates or accounts fails decryption closed).
  - Image binary AEAD AAD binds `userPublicId` and `imagePublicId`, with mandatory pre-decrypt SHA-256 verification (`ciphertextSha256`).
- **Input & Rendering Hygiene:**
  - Rejects completely empty entries (`text.trim().length === 0 && images.length === 0`) prior to encryption.
  - Strips BiDi/RTL override and NUL control characters (`\u202A–\u202E`, `\u2066–\u2069`, `\u0000`) via `sanitizeDiaryPlaintext()` before encryption and in search snippets.
  - Renders prose strictly as plain text (`whitespace-pre-wrap break-words`, zero `dangerouslySetInnerHTML`).

#### End-to-End Upload-on-Save & Zero-Orphan Storage Flow

```mermaid
flowchart LR
    Pick["Pick Photos (<= 6)"] --> Worker["Web Worker OffscreenCanvas\n(EXIF strip, <=2048px WebP/JPEG, ThumbHash)"]
    Worker --> Draft["RAM Preview + IndexedDB Draft\n(tomato_diary_drafts_v1, 300ms debounce)"]
    Draft -->|"User clicks Save"| EncryptImg["Encrypt Binary (AES-256-GCM + SHA-256)\n(Concurrency 3)"]
    EncryptImg --> Token["POST /api/v1/diary/images/upload-token\n(Quota <= 18 pending; allows 6-photo edit swap)"]
    Token -->|"Prod: Vercel Blob"| BlobUpload["Direct Client Upload (@vercel/blob/client)"]
    Token -->|"Local/Offline"| LocalUpload["PUT /api/v1/media/local/diary/[imagePublicId]"]
    BlobUpload --> Commit["POST /api/v1/diary/entries OR\nPATCH /api/v1/diary/entries/[id] (If-Match ETag)"]
    LocalUpload --> Commit
    Commit -->|"Atomic RLS Tx + DEFERRED slot swap"| DB["diary_entries + diary_images (committed)\n+ diary_storage_deletions outbox"]
    DB --> Sweep["Immediate best-effort blob delete\n+ Nightly @vercel/schedules (0 3 * * *)"]
```

#### Database Schema & PostgreSQL 16 RLS Migration (`0015_add_diary_and_user_timezone_rls.sql`)

| Object                                                | Purpose & Key Constraints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| :---------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users.timezone`, `users.timezone_changed_at`         | Stores user's IANA timezone (`varchar(64)`) and last manual change timestamp (`timestamptz`) used for authoritative today-date window calculation.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `diary_image_status` enum                             | `'pending' \| 'committed'` lifecycle state for uploaded encrypted blobs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `diary_entries`                                       | `id` (UUIDv7 internal PK), `public_id` (UUIDv4 external), `user_id` (FK cascade), `entry_date` (`date`), `tz_iana`, `editable_until`, `ciphertext` (`1..131072` chars), `crypto_header` (`jsonb`), `image_count` (`0..6`), `version` (`>= 1` OCC). Unique index `uq_diary_entries_user_date(user_id, entry_date)` enforces max 1 entry/day; `idx_diary_entries_user_date_desc` powers cursor pagination.                                                                                                                                              |
| `diary_images`                                        | `id`, `public_id`, `entry_id` (FK cascade), `user_id` (FK cascade), `storage_key` (unique), `storage_url`, `ciphertext_size_bytes` (`1..10485824`), `ciphertext_sha256` (`char(64)`), `width`/`height` (`1..8192`), `display_order` (`0..5`), `status`. Constraint `chk_diary_images_status_binding` ties `pending` to `(NULL, NULL)` and `committed` to `(NOT NULL, 0..5)`. Constraint **`uq_diary_images_entry_slot UNIQUE(entry_id, display_order) DEFERRABLE INITIALLY DEFERRED`** enables atomic single-transaction photo slot swaps/reordering. |
| `diary_storage_deletions`                             | Transactional outbox (`attempts` `0..10`, `next_attempt_at`, `last_error`) preventing orphaned encrypted blobs on failed storage deletes or account deletion.                                                                                                                                                                                                                                                                                                                                                                                         |
| Owner-Only RLS Policies (12 policies across 3 tables) | `ENABLE ROW LEVEL SECURITY` on `diary_entries`, `diary_images`, `diary_storage_deletions` enforcing `"user_id" = "public"."app_current_user_id"()` for `SELECT`/`INSERT`/`UPDATE`/`DELETE`.                                                                                                                                                                                                                                                                                                                                                           |
| `trg_users_enqueue_diary_storage_deletions`           | `BEFORE DELETE ON users` trigger (`SECURITY DEFINER`, `SET search_path = public, pg_temp`) that copies all committed & pending user diary storage keys into `diary_storage_deletions` (`user_id = NULL`) before cascade delete.                                                                                                                                                                                                                                                                                                                       |
| 5 `SECURITY DEFINER` Maintenance Functions            | `diary_list_expired_pending_images`, `diary_delete_pending_image_by_id`, `diary_list_due_storage_deletions`, `diary_complete_storage_deletion`, `diary_fail_storage_deletion` — allow nightly maintenance sweeps to run safely under least-privilege `NOBYPASSRLS` DB roles without disabling RLS.                                                                                                                                                                                                                                                    |

#### Backend Modules, REST APIs, Security Hardening & Storage

- **Domain Layer (`src/modules/diary/`):**
  - `diary-time.ts`: DST-safe and ICU-alias-safe (`Asia/Ho_Chi_Minh` / `Asia/Saigon`) IANA timezone engine resolving local `YYYY-MM-DD` and exact `23:59:59.999` day boundaries.
  - `diary.schemas.ts`: CSP-safe Zod v4 schemas (`import '@/core/validation/zod-config'` on line 1), UUIDv4-only `publicId` validation, cursor encoding, and `ETag` / `If-Match` parsing.
  - `diary.service.ts` & `diary.repository.ts`: RLS-scoped transactions (`runInRlsTx`), fail-fast + `FOR UPDATE` OCC (`409 DIARY_VERSION_CONFLICT` + `ETag` checked **before** verifying external image uploads), upload-token pending cap (`MAX_ACTIVE_PENDING_DIARY_IMAGES_PER_USER = 18`), replacement upload-token support on 6-photo entries, transactional outbox + lazy sweep + maintenance cleanup.
- **REST Endpoints (`src/app/api/`):**
  - `GET / PATCH /api/v1/users/me/timezone` — timezone lookup, one-time silent `mode: 'init'` browser auto-initialization, and `mode: 'manual'` with 24h cooldown + `TIMEZONE_UPDATED` audit log.
  - `GET /api/v1/diary/today` — returns authoritative `todayDate`, `timezone`, `earliestEntryDate`, `excludedBootstrapKeyFingerprint`, and today's encrypted entry DTO (with `ETag`).
  - `GET /api/v1/diary/calendar?year=&month=` — returns calendar day summaries + `earliestEntryDate`.
  - `GET / POST /api/v1/diary/entries` — cursor-paginated listing (powers progressive search index) and today-only entry creation (`expectedEntryDate` binding).
  - `GET / PATCH / DELETE /api/v1/diary/entries/[entryPublicId]` — single-entry read (`ETag`), OCC-guarded edit (`If-Match`), and atomic delete with immediate blob purge + outbox fallback.
  - `POST /api/v1/diary/images/upload-token` — mints direct Vercel Blob client token (`vercel_blob`) or local direct PUT URL (`direct`).
  - `GET /api/v1/diary/images/[imagePublicId]` — returns short-lived download grant (or streams local binary with `?download=1`).
  - `PUT /api/v1/media/local/diary/[imagePublicId]` — offline/local binary upload endpoint mirroring Vercel Blob behavior.
  - `POST /api/schedules/diary-cleanup` — private Vercel Schedule (`@vercel/schedules` `handleSchedule`) registered in `vercel.json` under `functions["src/app/api/schedules/diary-cleanup/route.ts"].experimentalTriggers = [{ "type": "schedule/v1beta" }]` and `schedules["diary-cleanup"]` (`0 3 * * *`). Outside Vercel (`process.env.VERCEL !== '1'`), enforces fail-closed constant-time `CRON_SECRET` Bearer verification (`403 FORBIDDEN`) so forged `ce-*` CloudEvent headers cannot invoke cleanup.
- **Platform Hardening:**
  - **Storage Adapters (`src/core/storage/`):** Extended `VercelBlobStorageAdapter`, `LocalFsMediaStorageAdapter`, and `InMemoryMediaStorageAdapter` for `diary-media/<random>.bin` (100% offline-capable without `.env.local`).
  - **CSP (`src/core/security/headers.ts`):** Added `worker-src 'self' blob:` for the dedicated image Web Worker without weakening `script-src`; synced `tests/unit/security-http-cookies-headers.test.ts`.
  - **Proxy (`src/proxy.ts`):** Protects `/diary*` (redirects unauthenticated visitors to `/login?next=%2Fdiary`) and sets `Cache-Control: no-store, private, max-age=0` on `/api/v1/diary*`, `/api/v1/media/local/diary*`, and `/api/schedules*`.
  - **Rate Limits, Error Codes & Scrubbing:** Added `DIARY_RATE_LIMITS` (`src/core/redis/rate-limiter.ts`), 5 Diary `ApiErrorCode`s (`src/core/security/http-response.ts`), `TIMEZONE_UPDATED` audit event (`src/core/security/audit-log.service.ts`), and Pino/Sentry redaction for Diary ciphertext, crypto headers, ThumbHashes, and file keys (`src/core/logger/index.ts`, `src/core/monitoring/sentry-scrub.ts`).

#### Client-Side Architecture (`src/lib/diary/`, `src/components/diary/`)

- **Off-Main-Thread Image Processing:** `diary-image.worker.ts` + `diary-image-processor.ts` + `thumbhash.ts` validate magic bytes (PNG/JPEG/WebP only; blocks SVG/spoofed MIME), resize to `<= 2048px`, strip EXIF/GPS via canvas re-encode (`OffscreenCanvas` in Worker with transparent main-thread Canvas fallback), and generate compact ~25-byte ThumbHash placeholders.
- **Crash-Safe Drafts & Progressive Search:** `diary-draft-store.ts` persists unsaved text + local photo `Blob`s to IndexedDB (`tomato_diary_drafts_v1`, 300ms debounce, keyed by `userPublicId + entryDate` + `baseVersion` check on edit). `diary-search.ts` performs non-blocking chunked decryption (10 entries per frame) into RAM-only search entries supporting Vietnamese diacritic-insensitive matching.
- **UI & `z-index` Compliance:**
  - Added **Diary** (`Nhật ký`) to `AppLeftSidebar` between **Games** and **Settings** (desktop rail + mobile bottom nav).
  - Custom transparent _"Dear Diary."_ notebook artwork (`src/assets/images/diary/dear-diary-notebook.png`) in `DiarySideRail`, monthly calendar with Tomato mascot + open-book indicators in `DiaryCalendarPanel` (`?view=archive&date=YYYY-MM-DD` deep-linking), and `DiaryPhotoLightbox` / `DiaryDeleteDialog` at `z-[60]` (strictly below `z-[70]` WebRTC call overlays).
- **Complete Logout & Revocation Hygiene:** `cleanupDiaryClientOnLogout()` (revoking `blob:` ObjectURLs, clearing RAM search index & cache, and wiping IndexedDB drafts) is invoked across:
  1. `AppLeftSidebar.handleLogout()`
  2. `SecuritySessionsPanel` (revoking current active session `isCurrent`)
  3. Confirmed `401` `/api/v1/auth/refresh` revocation in `src/lib/auth-client.ts`
  4. `clearAllChatCache()` / `disconnectAll()` in `ChatStoreProvider` & `RealtimePresenceProvider`

#### Adversarial Code Review Fixes Resolved in `2a41102`

Before merging `2a41102`, a dedicated security & code review pass caught and fixed **2 Critical**, **3 Important**, and **3 Minor** issues (each backed by regression tests):

1. **Critical:** Cryptographically bound `senderSigningPublicKeyJwk` to trusted non-bootstrap key bundles (`trustedSigningKeys`) in `decryptDiaryEntry()` even when `senderLocalMatch` is absent.
2. **Critical:** Aligned `GRANT EXECUTE` and SQL calls in `tests/integration/diary-rls.integration.test.ts` with exact `0015` `SECURITY DEFINER` function names and signatures.
3. **Important:** Reordered `updateEntry()` to verify `FOR UPDATE` OCC `version` (`409` + `ETag`) **before** `verifyPendingImagesUploaded()` so stale tabs referencing deleted photos receive `409` instead of `400`.
4. **Important:** Fixed `DiaryWorkspace` state/ObjectURL hygiene (eliminated redundant `/calendar` reloads on day click, bound `DiaryPhotoLightbox` to live HD `photoUrls`, revoked removed/deleted ObjectURLs via `revokeDiaryObjectUrl()`, guarded async calendar month init, wired `?date=` sync).
5. **Important:** Wired forced `401` refresh-revocation cleanup in `auth-client.ts` and memory cache clear hooks in chat/realtime providers.
6. **Minor:** Completed bilingual `DIARY_MESSAGES` error translations, added `baseVersion` + photo-only checks to edit draft restoration, and moved `URL.revokeObjectURL()` out of React state updaters.

---

### 2.2 Diary Fixes, Anytime Editing, Calendar Bounds & Modern Mobile Settings — Commit `1b47980`

Following user testing and a `/grill-me` design review, four focused upgrades plus one follow-up removal were delivered:

1. **Fixed Diary Photo Adding Bug (Root Cause + Mobile Fix):**
   - **Root Cause 1 (Desktop & Mobile):** `diary-entry-composer.tsx` previously read `const fileList = event.target.files;` and then immediately executed `event.target.value = ''` **before** converting `fileList` to an array. Because `input.files` is a live browser `FileList`, clearing `.value` immediately emptied it to length `0`, silently dropping every picked photo.
   - **Root Cause 2 (Mobile Safari/Firefox):** Clicking the trailing **Add photo** tile on a saved entry switched to edit mode and triggered `fileInputRef.current?.click()` asynchronously inside `useEffect`, which mobile browsers block outside a synchronous click gesture.
   - **Root Cause 3 (React 19 StrictMode & Draft Hydration Race):** Clearing parent `pendingQuickAddFiles` inside `useEffect` could trip effect cleanup cancellation before async processing ran, and slow IndexedDB draft hydration could overwrite freshly picked photos.
   - **Fix:** Extracted `snapshotAndClearFileInput()` in `src/lib/diary/diary-image-processor.ts` (snapshots `Array.from(input.files)` **before** `input.value = ''`), embedded a synchronous `<input type="file">` directly inside `DiaryEntryViewer` passing `File[]` via `initialPendingFiles`, tracked consumed file batches with `consumedInitialPendingRef` (StrictMode-safe), merged newly picked local photos during `hydrateDraft`, and seeded `uploadedBlobsByImagePublicId` immediately into `registerDiaryObjectUrl` on save to prevent re-download flashes.

2. **Unlocked Anytime Editing for Existing Diary Entries:**
   - Removed past-midnight edit rejections (`403 DIARY_ENTRY_LOCKED`) from `updateEntry()` and edit-mode `createImageUploadToken()` in `src/modules/diary/diary.service.ts`; set `isEditable: true` on all entry DTOs and removed the `< 30 min` midnight countdown UI from `DiaryEntryComposer`.
   - **Preserved Invariants:** Creating new entries remains **today-only (max 1 entry/day)** with stale-tab day-rollover guard (`expectedEntryDate !== dayWindow.entryDate` → `403 DIARY_ENTRY_LOCKED` preserving draft text); OCC `If-Match`/`ETag` (`409`), BOLA (`404`), 6-photo cap, and migration `0015` remain untouched.
   - Replaced `isEditingArchiveToday` with `isEditingArchiveEntry` in `DiaryWorkspace` and guarded `handleEntrySaved` (`isTodaySaved`) so editing a past entry in Archive view never overwrites `todayState.entry` / `todayEntryView`.

3. **Archive Calendar Month Bounds (`earliestEntryDate` → Current Month):**
   - Added `findEarliestEntryDateForUser(userId, tx?)` in `src/modules/diary/diary.repository.ts` (`ORDER BY entry_date ASC LIMIT 1` leveraging `uq_diary_entries_user_date` in O(log N)).
   - Exposed `earliestEntryDate: string | null` from `GET /api/v1/diary/today` and `GET /api/v1/diary/calendar`.
   - Updated `DiaryCalendarPanel` (`canGoPrevMonth`, `canGoNextMonth`) and `DiaryWorkspace`: opens on the current month (or `?date=` month), disables `<` once at the earliest entry's month (or current month if 0 entries exist), disables `>` at the current month, and automatically refreshes bounds after creating or deleting entries.

4. **Modern Soft-Card Settings Redesign, Mobile Fit & Manual Time Zone Removal:**
   - Added `min-w-0` overflow protection to `<main>` in `src/components/layout/app-shell.tsx` and `src/app/(dashboard)/settings/layout.tsx`.
   - Upgraded `SettingsPageHeader` (brand icon badge `bg-primary/10`) and `SettingsSidebarNav`: replaced the clipped horizontal-scroll strip on mobile with a non-scrolling 3-column segmented pill bar (`grid-cols-3`, `min-h-[52px]` touch targets) and an elevated sticky desktop sidebar card (`rounded-3xl`).
   - Harmonized all 8 Settings panels (`privacy-settings-panel.tsx`, `security-settings-sections.tsx`, `change-password-card.tsx`, `message-pin-card.tsx`, `security-sessions-panel.tsx`, `display-settings-panel.tsx`, `account-overview-card.tsx`, `edit-profile-form.tsx`) with consistent soft-card surfaces (`gap-0 overflow-hidden rounded-2xl sm:rounded-3xl border-border/60 py-0 shadow-xs`), icon-badge headers, responsive padding (`px-4 py-4 sm:px-6 sm:py-5`), `min-w-0`/`break-words`, full-width stacked mobile buttons, and `text-base sm:text-sm` inputs/selects (16px on mobile to prevent iOS Safari auto-zoom).
   - **Removed Manual Time Zone Selector UI:** Per user request after visual review, removed the **Time zone** card, dropdown, save handler, and 10 `settings.display.timezone*` i18n keys (`vi`/`en`) from `DisplaySettingsPanel`. Silent first-visit browser timezone auto-detection (`PATCH /api/v1/users/me/timezone` with `mode: 'init'`) in `DiaryWorkspace` and the backend `users.timezone` column remain intact so Diary accurately resolves today's local date without manual settings clutter.

---

### 2.3 Eliminating Mobile Scroll Jumping in Archive Edit Mode — Commit `5f4081d`

#### Root-Cause Analysis (Diagnosed from Android Chrome Screen Recording)

- **Symptom:** On mobile browsers, typing any character (even `.` on the same line) while editing a long entry on `/diary?view=archive` violently jumped the viewport downward to the photo grid / **Hủy** & **Lưu thay đổi** buttons, then back upward to the middle of the entry on alternating keystrokes, whereas `/diary` (Today view) appeared unaffected.
- **Exact Mechanism:**
  1. `DiaryEntryComposer` previously ran a post-paint `useEffect([text])` executing `el.style.height = 'auto'; el.style.height = Math.max(200, el.scrollHeight) + 'px';` on **every single keystroke**.
  2. Setting `height = 'auto'` momentarily collapsed a `~920px` textarea down to `rows={8}` (`~224px`) and reading `el.scrollHeight` forced a synchronous layout reflow while the document was `~700px` shorter.
  3. On `/diary` (Today view), `DiaryEntryComposer` sits at the top of the page with `DiarySideRail` (`~550px`) below it cushioning document height. On `/diary?view=archive` on mobile (`< 1024px`), `DiaryCalendarPanel` (`order-1`, `~500px`) stacks **above** `DiaryEntryComposer` (`order-2`) and **nothing sits below** the composer. With the virtual keyboard shrinking the visual viewport and the cursor near the bottom, collapsing the textarea clamped `window.scrollY` upward and caused Chrome's CSS Scroll Anchoring (`overflow-anchor: auto`) to anchor on the visible photo grid/buttons and shove `scrollY` downward by `+700px` on re-expansion, fighting native caret scroll-into-view on every keypress.

#### Fix Implemented

- **`src/components/diary/diary-entry-composer.tsx`:**
  - Removed the `useEffect([text])` JS height mutation completely.
  - Implemented a **zero-collapse CSS Grid mirror auto-grow** container (`grid min-w-0 grid-cols-[minmax(0,1fr)] [overflow-anchor:none]`): an invisible mirror `<div>` (`aria-hidden="true"`, `data-diary-textarea-mirror="true"`, `pointer-events-none invisible select-none pb-4`, rendering `{`${text}\u200b`}`) shares the exact `col-start-1 row-start-1` cell and `DIARY_EDITOR_SHARED_CLASSES` typography/wrapping/box-model with `<textarea rows={1} className="... resize-none overflow-hidden" />`.
  - Trailing zero-width space `\u200b` ensures trailing newlines immediately reserve line height without affecting horizontal wrapping; `pb-4` on the mirror absorbs subpixel OEM font rounding so the textarea never develops internal scroll offsets.
  - Added `[overflow-anchor:none]` on the outer `<section>` and grid wrapper so Chrome Scroll Anchoring never latches onto the photo grid or footer buttons when a new line is added.
- **`src/components/diary/diary-workspace.tsx`:** Added `min-w-0` to both Archive grid column wrappers (`order-2 min-w-0 lg:order-1`, `order-1 min-w-0 lg:order-2`).
- **TDD Regression Guard (`tests/unit/diary-client-lib.test.ts`):** Verified red-before-fix / green-after-fix test asserting `diary-entry-composer.tsx` never assigns `style.height = 'auto'` and retains `data-diary-textarea-mirror="true"`, `grid-cols-[minmax(0,1fr)]`, and `[overflow-anchor:none]`.

---

## 3. Potential Pitfalls & Invariants to Watch Out For

1. **Never Reintroduce `textarea.style.height = 'auto'` in `DiaryEntryComposer` (or Bottom-Stacked Mobile Forms):**
   - **Pitfall:** Any JS auto-grow that resets `height = 'auto'` before reading `scrollHeight` forces a synchronous height collapse that clamps `window.scrollY` and triggers Chrome Scroll Anchoring jumps on mobile keyboards (especially when no tall sibling sits below the form).
   - **Rule:** Keep the CSS Grid mirror pattern (`grid-cols-[minmax(0,1fr)]` + shared `DIARY_EDITOR_SHARED_CLASSES` + `\u200b` + `pb-4` + `[overflow-anchor:none]`). If changing textarea font size, line height, or padding, update `DIARY_EDITOR_SHARED_CLASSES` so both mirror and textarea stay pixel-identical.

2. **Always Snapshot Live `FileList` Before Clearing `input.value` & Keep Mobile Pickers Synchronous:**
   - **Pitfall:** Clearing `event.target.value = ''` before `Array.from(event.target.files ?? [])` empties the live `FileList` to length `0` across Chrome/Safari/Firefox. Triggering `<input type="file">.click()` asynchronously inside `useEffect` is silently blocked on iOS Safari and mobile Firefox.
   - **Rule:** Always call `snapshotAndClearFileInput(event.target)` from `src/lib/diary/diary-image-processor.ts`, and trigger `<input type="file">` synchronously inside the user's click handler.

3. **Zero-Knowledge Boundary — Server Bootstrap Key Exclusion & Signing Key Verification:**
   - **Pitfall:** Wrapping diary content keys to the server-derived default inbox bootstrap device (`excludedBootstrapKeyFingerprint` / `'Hộp thư mặc định'`) or trusting `cryptoHeader.senderSigningPublicKeyJwk` without matching `trustedSigningKeys` breaks Zero-Knowledge guarantees.
   - **Rule:** Never remove `excludedBootstrapKeyFingerprint` checks on either encrypt or decrypt/verify in `src/lib/diary/diary-cipher.ts`. Always test with `tests/unit/diary-client-lib.test.ts`.

4. **Atomic Image Reordering Depends on `DEFERRABLE INITIALLY DEFERRED` Constraint:**
   - **Pitfall:** Swapping `display_order` values (e.g., `[0, 1] → [1, 0]`) inside `commitAndOrderImagesForEntry()` fails with PostgreSQL `23505` if `uq_diary_images_entry_slot` is ever recreated as non-deferrable or executed outside a single RLS transaction.
   - **Rule:** Never alter committed migration `0015_add_diary_and_user_timezone_rls.sql`. Keep all slot updates inside `runInRlsTx`.

5. **`updateEntry()` OCC Version Check Must Precede External Image Validation:**
   - **Pitfall:** Checking `verifyPendingImagesUploaded()` before locking the entry and comparing `If-Match` / `version` causes stale tabs (referencing an image deleted by another tab) to receive `400 VALIDATION_ERROR` instead of `409 DIARY_VERSION_CONFLICT` + `ETag`, breaking conflict-recovery UX.
   - **Rule:** Preserve fail-fast + `FOR UPDATE` version checks ahead of image checks in `src/modules/diary/diary.service.ts`.

6. **Anytime Edit vs Today-Only Create Semantics:**
   - **Pitfall:** `diary_entries.editable_until` remains stored in DB (`NOT NULL` in migration `0015`) for schema backwards compatibility, even though editing past entries is now unlocked (`isEditable: true`). Confusing `createEntry()`'s `expectedEntryDate !== dayWindow.entryDate` guard with the removed edit lock would break stale-tab midnight draft protection when creating a new day's entry.
   - **Rule:** Keep `createEntry()` strictly today-only (1 entry/day) while keeping `updateEntry()` and edit-mode `upload-token` unlocked anytime. Keep `handleEntrySaved` guarded by `isTodaySaved` so editing archive entries never overwrites Today state.

7. **Silent Timezone Auto-Initialization vs Removed Manual Selector:**
   - **Pitfall:** Although the manual Time Zone UI card was removed from `/settings/display`, `DiaryWorkspace` still calls `PATCH /api/v1/users/me/timezone` (`mode: 'init'`) once when `users.timezone === null`. Removing `/api/v1/users/me/timezone` or `users.timezone` would cause all users to fall back to default timezone calculations for Diary day boundaries.
   - **Rule:** Keep `/api/v1/users/me/timezone`, `users.timezone`, and `DiaryWorkspace`'s one-time `mode: 'init'` intact.

8. **CSP `worker-src 'self' blob:` & CSP-Safe Zod v4 Ordering:**
   - **Pitfall:** Dropping `worker-src 'self' blob:` from `src/core/security/headers.ts` breaks the dedicated Diary image Web Worker in production (forcing slower main-thread fallback) and fails `tests/unit/security-http-cookies-headers.test.ts`. Omitting `import '@/core/validation/zod-config'` before `{ z } from 'zod'` in any `src/` file violates `tests/security/zod-jitless-csp-guard.test.ts`.
   - **Rule:** Keep `worker-src 'self' blob:` intact (never add `'unsafe-eval'`) and keep `zod-config` imported first in every schema file.

9. **Vercel Schedules & Off-Vercel Fail-Closed Guard (`POST /api/schedules/diary-cleanup`):**
   - **Pitfall:** `@vercel/schedules` expects `experimentalTriggers: [{ "type": "schedule/v1beta" }]` and `schedules` entries in `vercel.json`. Outside Vercel (`process.env.VERCEL !== '1'`), anyone could forge `ce-*` CloudEvent headers if the `CRON_SECRET` Bearer gate were removed.
   - **Rule:** Preserve the fail-closed `isValidLocalCronAuthorization()` check (`timingSafeEqual`, minimum 16-char `CRON_SECRET`) and keep `tests/security/diary-security.test.ts` validating 403 rejection on forged requests.

10. **5-Tier `z-index` Layering & Complete Logout/Revocation Data Cleanup:**
    - **Pitfall:** Rendering `DiaryPhotoLightbox` or `DiaryDeleteDialog` above `z-[60]` obscures `z-[70]` incoming/active WebRTC call screens (`IncomingCallDialog` / `ActiveCallScreen`). Missing `cleanupDiaryClientOnLogout()` on any sign-out or session-revocation path leaks unencrypted drafts in IndexedDB or decrypted `blob:` URLs in RAM on shared devices.
    - **Rule:** Keep Diary modals at `z-[60]` and call `cleanupDiaryClientOnLogout()` / `clearDiaryClientMemoryCache()` on every auth termination path.

11. **Mobile Form Input Font Size (`>= 16px`) & Flex/Grid `min-w-0` Overflow Guards:**
    - **Pitfall:** Setting `text-sm` (`14px`) on `<input>`, `<textarea>`, or `<select>` on iOS Safari triggers automatic viewport zoom on focus; omitting `min-w-0` on flex/grid wrappers allows long handles or unbroken strings to create horizontal page scroll on `360px`–`430px` phones.
    - **Rule:** Keep `text-base sm:text-sm` on all Settings/Diary form controls and `min-w-0` on `<main>`, Settings layout columns, and Diary Archive grid wrappers.

12. **Local Database Migrations, Windows Sandbox Limits & Git Hygiene:**
    - **Pitfall:** Running `npm run dev` before applying migration `0015` causes `POST /api/v1/auth/refresh` to return `500` because `users` queries select the new `timezone` / `timezone_changed_at` columns. On Windows, sandboxed shells block Turbopack NTFS junction creation (`os error 5` during `npm run build`) and loopback TCP to local PostgreSQL (`127.0.0.1:5433`). Also, `public/summaryreports/` sits inside Next.js `public/` — never place secrets, tokens, or real PII inside handover files, and never stage untracked local folders (`.agents/skills/`, `public/references/`).
    - **Rule:** Run `npm run db:migrate` immediately after pulling schema changes, keep `public/summaryreports/` free of sensitive data, and stage explicit paths before committing.

---

## 4. Operational Workflows & Runbooks

### 4.1 Local Database Setup & Live PostgreSQL 16 RLS Verification

1. Ensure local Docker containers (`PostgreSQL 16` on `127.0.0.1:5433` and `Redis`) are running.
2. Apply all committed Drizzle migrations (including `0015_add_diary_and_user_timezone_rls.sql`):
   ```bash
   npm run db:check
   npm run db:migrate
   ```
3. Run the live `NOBYPASSRLS` Diary integration test (verifies owner-only RLS isolation, `DEFERRABLE` slot swap reorder, `earliestEntryDate` + `isEditable`, account hard-delete outbox trigger, and `SECURITY DEFINER` maintenance functions):
   ```bash
   npx vitest run tests/integration/diary-rls.integration.test.ts
   ```

### 4.2 Testing the Nightly Diary Cleanup Schedule Locally vs Production

- **Production (Vercel Hobby `sin1`):** Triggered automatically at `03:00 UTC` daily (`0 3 * * *`) via Vercel Schedules (`vercel.json` → `POST /api/schedules/diary-cleanup`). Drains due `diary_storage_deletions` outbox items (up to 10 attempts with backoff) and deletes expired `pending` `diary_images` older than 2 hours.
- **Local Verification:** Set a synthetic `CRON_SECRET` (`>= 16` chars) in `.env.local` (never committed) and supply both `Authorization: Bearer <CRON_SECRET>` and valid CloudEvent headers, or rely on `tests/security/diary-security.test.ts` and `tests/unit/diary-service.test.ts` (`runMaintenanceCleanup()`).

### 4.3 Modifying Diary or Settings UI Safely

1. Keep `import '@/core/validation/zod-config';` above any `zod` import in `src/`.
2. Update both `src/lib/i18n/messages/vi/*.ts` and `src/lib/i18n/messages/en/*.ts` in lockstep (100% key/placeholder parity, 0% technical jargon).
3. Keep Settings card structure consistent (`gap-0 overflow-hidden rounded-2xl border-border/60 py-0 shadow-xs sm:rounded-3xl`, icon-badge header, `px-4 py-4 sm:px-6 sm:py-5`, `text-base sm:text-sm` inputs, `>= 44px` mobile touch targets).
4. Never introduce `textarea.style.height = 'auto'` or clear `<input type="file">.value` prior to snapshotting `files`.

### 4.4 Mandatory Pre-Push Verification Sequence

Run the full repo-wide CI gates before committing or pushing any change:

```bash
npm run format:check
npm run typecheck
npm run lint
npm test
npx vitest run tests/integration/diary-rls.integration.test.ts
npm run build
npm audit --audit-level=high
```

_(Note: On local machines with untracked third-party `.agents/skills/` present prior to commit `4c5f506`, scope checks to `npx eslint src tests` and `npx prettier --check src tests vercel.json package.json`; on current `main`, `.agents/**` is excluded globally in `eslint.config.mjs`, `.prettierignore`, and `tsconfig.json`.)_

### 4.5 Local Manual Verification Checklist (`npm run dev` at `http://localhost:3000`)

- **Diary Photo Adding & Upload-on-Save:** Open `/diary` → unlock Sync PIN → select 1–6 photos (in Today create, Today edit, Saved Entry quick-add tile, and Past Entry edit) → confirm immediate thumbnails, reordering, 6-photo replacement swap, instant post-save rendering without flicker, and reload decryption.
- **Anytime Editing & Archive Calendar Bounds:** Open `/diary?view=archive` → confirm calendar opens on current month with `>` disabled → navigate back to the month of the earliest diary entry and confirm `<` disables (or stays disabled on current month when 0 entries exist) → open any past entry → edit text and photos → save and confirm Today's entry is unaffected.
- **Mobile Archive Typing Stability (`360px`–`430px` real phone or mobile emulation):** Open `/diary?view=archive` → tap **Edit** on a multi-paragraph entry → scroll to the bottom line with virtual keyboard open → press characters and Enter repeatedly → confirm zero downward jumps to the photo grid/Save button and zero upward scroll clamping.
- **Modern Settings UI & Mobile Fit:** Inspect `/settings/privacy`, `/settings/security`, `/settings/display`, `/settings/account`, `/settings/profile`, and `/settings/devices` at `375px` and desktop in Light + Dark themes and `vi` + `en` → confirm 3-column mobile segmented pill switcher with zero horizontal scroll, clean stacked mobile controls, no iOS input focus zoom, and **no Time zone card** under `/settings/display`.
- **Logout / Current-Session Revocation Hygiene:** Draft unsaved diary text/photos → sign out (or revoke current session in `/settings/devices`) → confirm `tomato_diary_drafts_v1` in IndexedDB and RAM caches are wiped clean.
