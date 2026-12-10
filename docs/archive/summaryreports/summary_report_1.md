# TOMATO — Engineering Handover Report (`summary_report_1`)

- **Session Window:** `2026-12-01` – `2026-12-03` (`Asia/Ho_Chi_Minh`)
- **Repository / Branch:** `c:\tomato` (`origin/main`)
- **Platform Stack:** Next.js `16.4.6` (App Router + Turbopack), React `19.3.1`, TypeScript `6.0.2` (`strict: true`), Node.js `24.x`, PostgreSQL 16 + Drizzle ORM + RLS (`NOBYPASSRLS`), Redis, Zero-Knowledge WebCrypto E2EE, WebRTC P2P (`DTLS-SRTP`), Vitest `5.1.1`
- **Session Deliverables:** `5` commits pushed to `origin/main` covering full bilingual i18n (`vi`/`en`), RSC/Client boundary hardening, supply-chain & CI upgrades, Sudoku Auto Note + Settings UI polish, and Gitleaks CI false-positive remediation.

---

## 1. Executive Summary & Commit Ledger

All changes produced in this session passed full repository quality gates (`format:check`, `typecheck`, `lint`, `test`, `test:integration`, `build`, plus SHA-256 verified Gitleaks `8.30.1` scan) and were pushed cleanly to `origin/main`.

| Commit    | Date       | Scope                   | Summary                                                                                                                                                                                                                                                                                                                                                              |
| :-------- | :--------- | :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `525c03b` | 2026-12-01 | `feat(i18n,ui)`         | Implemented zero-dependency bilingual support (**Vietnamese default `vi`** & **English `en`**) across all routes, error codes, and `Intl` formatters; added Language selector in `/settings/display` and `VI / EN` auth switcher; fixed Next.js 16 RSC `createContext` barrel error; simplified Display settings (removed legacy Christmas cabin canvas home theme). |
| `6e0603f` | 2026-12-01 | `chore(deps)`           | Bumped `cross-spawn` `7.0.6 → 7.1.2` in `package-lock.json` to resolve Critical advisory `GHSA-ghv9-86vm-4v8m` (Windows command injection) that failed CI `npm audit --audit-level=high`.                                                                                                                                                                            |
| `51fa8f4` | 2026-12-01 | `chore(ci)`             | Upgraded pinned 40-char GitHub Actions SHAs in `.github/workflows/ci.yml` from Node 20 releases to Node 24–native `actions/checkout@v7.0.1` and `actions/setup-node@v7.1.0`, eliminating GitHub Actions deprecation warnings.                                                                                                                                        |
| `bb4ec7c` | 2026-12-02 | `feat(sudoku,settings)` | Added pure, non-solving **Auto Note** (`Tự động ghi chú`) candidate helper and toolbar control for Sudoku; removed small descriptive subtitles in the Settings left sidebar and beneath the Settings page heading (`Cài đặt & Quyền riêng tư` / `Settings & Privacy`).                                                                                               |
| `ee4aaec` | 2026-12-03 | `chore(security)`       | Added commit-scoped `.gitleaksignore` entry for a verified `generic-api-key` false positive on commit `800e534` (`src/lib/flappy-orbs/catalog.ts`, line 36), restoring green CI secret scanning without weakening rules or rewriting Git history.                                                                                                                    |

> **Repository Evolution Note:** Subsequent work on `origin/main` after `ee4aaec` (e.g., Diary and Cinema modules) built directly on the modular `src/lib/i18n/messages/{vi,en}/*.ts` slice architecture established in commit `525c03b`.

---

## 2. Features & Architectural Deep Dive

### 2.1 Bilingual Language Support (`vi` Default & `en`) — Commit `525c03b`

#### Design Goals & Constraints

- **Strict Vietnamese Default (`vi`):** Fresh visits, incognito sessions, unauthenticated auth pages, and missing/malformed cookies always resolve to `'vi'`. `Accept-Language` auto-detection is intentionally **not** used so Vietnamese users on English-locale OS/browsers still land on Vietnamese first.
- **Unprefixed URLs Preserved:** No `/vi/...` or `/en/...` path prefixes were introduced, keeping `/u/[handle]` share links, `?next=` auth redirects, 3-layer CSRF/Origin guards, and existing test contracts intact.
- **Cookie-Only Persistence (Zero DB Migrations):** Matches Theme's existing `tomato_ui_prefs` cookie pattern. Uses a dedicated non-sensitive cookie `tomato_locale=vi|en` (`Path=/; Max-Age=31536000; SameSite=Lax`, plus `; Secure` over HTTPS, never `Domain=`). Strictly validated via allowlist (`['vi', 'en']`, max length `16`, safe `decodeURIComponent`).
- **Zero Flash & Zero Hydration Mismatch:** `src/app/layout.tsx` reads `tomato_locale` on the server via `cookies()` in `Promise.all([headers(), cookies()])`, renders `<html lang={initialLocale}>`, and passes `initialMessages` to `LocaleProvider` **only** when `initialLocale === 'en'`.
- **Zero New Dependencies & True Lazy-Loaded `en` Chunk:** Built a pure TypeScript i18n engine in `src/lib/i18n/` with zero external runtime packages.

#### End-to-End Runtime Flow

```mermaid
flowchart LR
    Req["HTTP Request (Cookie: tomato_locale?)"] --> Layout["RootLayout (RSC)"]
    Layout -->|"parseLocaleCookie() -> 'vi' (default)"| ViSSR["<html lang='vi'> + initialMessages=undefined"]
    Layout -->|"parseLocaleCookie() -> 'en'"| EnSSR["<html lang='en'> + initialMessages=enMessages"]
    ViSSR --> Provider["LocaleProvider ('use client')"]
    EnSSR --> Provider
    Provider -->|"Already bundled as default"| ViReady["Instant Hydration (0 flash, 0 en bytes)"]
    Provider -->|"Hydrated from SSR prop + cache seeded"| EnReady["Instant Hydration (0 flash)"]
    Provider -->|"User clicks English / Tiếng Việt"| Lazy["Monotonic seq guard + dynamic import('messages/en')"]
    Lazy --> Sync["Write cookie + update <html lang>, document.title & React state (no router.refresh())"]
```

#### Core Modules (`src/lib/i18n/`)

| File                                      | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| :---------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/i18n/config.ts`                  | Cookie constants (`LOCALE_COOKIE_NAME`, `LOCALE_COOKIE_MAX_AGE_SECONDS`), `SUPPORTED_LOCALES`, `LOCALE_BCP47_TAG` (`vi-VN` / `en-US`), strict cookie parsers (`parseLocaleCookie`, `readLocaleFromCookieHeader`, `readLocaleFromDocumentCookie`), and serializer (`buildLocaleSetCookieString`).                                                                                                                                                                                                                                  |
| `src/lib/i18n/types.ts`                   | Compile-time parity types: `DeepMessageShape<T>`, `DotNestedKey<T>`, `I18nMessages`, `I18nKey`, and `InterpolationParams`, using `viMessages` as the Single Source of Truth. Any missing or extra key in `en` fails `npm run typecheck`.                                                                                                                                                                                                                                                                                          |
| `src/lib/i18n/messages/{vi,en}/*.ts`      | Modular domain slices (`common`, `auth`, `navigation`, `profile`, `messages`, `calls`, `settings`, `games`, `errors`, later extended with `diary` and `cinema`) aggregated in `vi.ts` and `en.ts`.                                                                                                                                                                                                                                                                                                                                |
| `src/lib/i18n/translate.ts`               | `getMessageByKey` (with safe fallback to `viMessages` and zero `console.*`), safe `{var}` token interpolation (`interpolateTemplate`, zero `dangerouslySetInnerHTML`), `createTranslator` (`t` and singular/plural `tCount`), in-memory cache (`seedLocaleMessagesCache`, `getCachedLocaleMessages`), and dynamic `loadLocaleMessages(locale)`.                                                                                                                                                                                   |
| `src/lib/i18n/server.ts`                  | Marked `import 'server-only'`. Exports React `cache()` helpers `getServerLocale()` and `getServerI18n()`, wrapped in `try/catch` returning `'vi'` outside active request scopes (e.g., unit tests calling `generateMetadata`).                                                                                                                                                                                                                                                                                                    |
| `src/lib/i18n/formatters.ts`              | Native `Intl.DateTimeFormat`, `Intl.RelativeTimeFormat`, and `Intl.NumberFormat` formatters for dates (`01/12/2026` in `vi-VN` vs `Dec 1, 2026` in `en-US`), relative times, message dividers/tooltips, call event labels, `getLocalizedRouteTitle()`, and defensive `formatLocalizedPresenceStatus()` (parses signed integers with `-?\d+`, `Number.isFinite`, `> 0`, proper English singular/plural).                                                                                                                           |
| `src/lib/i18n/error-translator.ts`        | Client-side localization of backend errors without breaking backend contracts or tests. Exhaustively maps all `33` `ApiErrorCode`s (`API_ERROR_CODE_KEYS`), `13` client crypto error codes (`E2EE_ERROR_CODE_KEYS`), Zod validation messages (including the immutable Phase 1 no-Vietnamese-diacritics password rule), and parameterized server messages (rate-limit countdown, OTP attempts remaining, stranger quota, call busy/cooldown). Accepts active `messages: I18nMessages` — **never** statically imports `enMessages`. |
| `src/lib/i18n/locale-context.ts`          | Non-`'use client'` React context module defining `LocaleContext`, `useLocale()`, `useI18n()`, and `useT()` with `'vi'` default value so standalone `renderToStaticMarkup` tests work without a provider wrapper.                                                                                                                                                                                                                                                                                                                  |
| `src/lib/i18n/index.ts`                   | Server- and client-safe barrel exporting pure i18n utilities and types. **Deliberately excludes `locale-context.ts`** (see Pitfall 3.1).                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/components/i18n/locale-provider.tsx` | `'use client'` component exporting **only** PascalCase `LocaleProvider`. Uses a monotonic `localeRequestSeqRef` counter so rapid `en → vi` toggling never applies a stale async import. Synchronizes `tomato_locale`, `<html lang>`, and `document.title` (skipping `/u/[handle]` routes where `getLocalizedRouteTitle` returns `null` so dynamic `Display Name (@handle) — Tomato` titles remain intact).                                                                                                                        |

#### UI & Behavioral Guardrails Implemented

- **Display Settings (`/settings/display`):** Added an accessible **Ngôn ngữ / Language** selector card (`role="radiogroup"` with arrow-key navigation, minimalist typographic `VI` / `EN` pills instead of flag emojis that break on Windows, native labels `Tiếng Việt` and `English`) matching the Light/Dark/System theme card.
- **Auth Pages (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`):** Added subtle `AuthLanguageSwitcher` (`VI / EN` segmented pill toggle). `TurnstileWidget` listens to `locale`, removes and re-renders the challenge widget with `language: locale`, and immediately clears parent `captchaToken` via `onTokenChangeRef.current('')` so form submission never sends an invalidated token.
- **Zero-Refresh Switching:** Every user-facing string (including `settings/layout.tsx`, `settings/security/page.tsx`, `games/page.tsx`, `u/[handle]/not-found.tsx`, and `ChatStoreProvider` cached conversation previews) updates immediately in React state without calling `router.refresh()`, keeping live WebRTC calls and `FloatingMessagesWidget` uninterrupted.
- **Hydration-Safe Global Error Boundary:** `src/app/global-error.tsx` defaults initial render to `'vi'` and reads `tomato_locale` strictly inside `useEffect` before lazy-loading `en` copy, preventing hydration mismatches.
- **Zero Technical Jargon (Both `vi` & `en`):** `tests/unit/i18n.test.ts` scans 100% of dictionary leaves with:
  1. A **case-sensitive** `\b...\b` uppercase acronym regex (`E2EE`, `AES-256`, `AES-GCM`, `ECDH`, `ECDSA`, `HKDF`, `PBKDF2`, `DTLS`, `SRTP`, `ICE`, `STUN`, `TURN`, `BOLA`, `IDOR`, `RLS`, `JWT`, `CSRF`) — preventing false positives on normal English words like _"Turn off"_, _"device"_, _"voice"_, or _"notice"_.
  2. A **case-insensitive** vendor/internals/roadmap regex (`WebRTC`, `Drizzle`, `IndexedDB`, `Vercel Blob`, `Metered`, `Cloudflare`, `Turnstile`, `Ably`, `Upstash`, `Redis`, `ciphertext`, `anti-bot`, `chống bot`, `Phase 1/2`, `Milestone`, etc.).
- **Verified Production Bundle Delta (measured at `525c03b`):**
  - Lazy `en` dictionary chunk: **`58.7 KB` raw / `17.0 KB` gzipped** (`0 bytes` downloaded on default `vi` visits).
  - Default `vi` dictionary chunk: **`74.3 KB` raw / `19.7 KB` gzipped**.
  - Net default-`vi` total JS delta across the entire app: **`+158.9 KB` raw / `+33.9 KB` gzipped**.

---

### 2.2 CI Supply-Chain Security & Node 24 Upgrade — Commits `6e0603f` & `51fa8f4`

1. **Resolved `npm audit --audit-level=high` Failure (`6e0603f`):**
   - `cross-spawn` `7.0.6` was flagged with Critical advisory `GHSA-ghv9-86vm-4v8m` (Windows batch file command injection).
   - Updated cleanly via `npm audit fix` to `cross-spawn@7.1.2` in `package-lock.json` (zero breaking changes).
   - Explicitly **declined** `npm audit fix --force` for the remaining moderate advisory `GHSA-67mh-4wv8-2f99` (`esbuild <=0.24.2` nested under dev-only `drizzle-kit → @esbuild-kit/*`), because `--force` would downgrade `drizzle-kit` to breaking `0.18.1` and `esbuild` dev-server exposure does not affect CI or production builds.
2. **Eliminated GitHub Actions Node 20 Deprecation Warning (`51fa8f4`):**
   - Updated both jobs (`quality-and-tests` and `security-audit`) in `.github/workflows/ci.yml` to Node 24–native pinned 40-char commit SHAs:
     - `actions/checkout`: `11bd71901bbe5b1630ceea73d27597364c9af683` (`v4.2.2`) → `3d3c42e5aac5ba805825da76410c181273ba90b1` (`v7.0.1`)
     - `actions/setup-node`: `49933ea5288caeca8642d1e84afbd3f7d6820020` (`v4.4.0`) → `949feb2413d6458794dcd2491c4babbbce0c15c1` (`v7.1.0`)
   - Preserved OWASP A03:2025 40-character commit SHA pinning and `permissions: contents: read`.

---

### 2.3 Sudoku "Auto Note" & Settings UI Cleanup — Commit `bb4ec7c`

1. **Sudoku Auto Note (`src/lib/sudoku/engine.ts`, `src/components/games/sudoku-game-view.tsx`):**
   - Added pure function `computeAutoCandidateNotes(cells: readonly number[]): number[]` using bitmasks (`Int32Array(9)` for `rowMasks`, `colMasks`, `boxMasks`, yielding `~(row | col | box) & ALL_DIGITS_MASK` for empty cells and `0` for filled cells).
   - **Strict Fair-Play Rule:** Reads **only** `currentCells`, never reads `solutionCells`, never selects/predicts an answer, and never runs advanced solving eliminations (no Naked Pairs, Hidden Singles, or X-Wing).
   - **Non-Destructive UX:** Implemented as an on-demand one-shot action button (**`Tự động ghi chú`** / **`Auto Note`** with `Grid3x3` icon and localized `aria-label`/`title`) in a balanced `grid-cols-2` 2×2 toolbar (_Erase_, _Notes_, _Auto Note_, _New game_). Players can manually toggle individual candidates afterward; placing a valid digit continues to strip only that digit from peer notes via existing `clearPeerCandidateNotes` rather than overwriting manual eliminations.
   - **Tests (`tests/unit/sudoku-engine.test.ts`):** Verifies exact row/column/3×3 block candidate masks, input immutability, empty board (`0x3fe` everywhere), solved board (`0` everywhere), and explicit proof that Naked Pairs are **not** eliminated.
2. **Settings Sidebar & Header Cleanup (`src/components/settings/`):**
   - Removed small item description `<p>` tags beneath each nav link in `SettingsSidebarNav` (`settings-sidebar-nav.tsx`).
   - Removed the subtitle `<p>` beneath `"Cài đặt & Quyền riêng tư"` / `"Settings & Privacy"` in `SettingsPageHeader` (`settings-page-header.tsx`).
   - Removed the 4 orphaned translation keys (`layout.description`, `nav.privacyDescription`, `nav.securityDescription`, `nav.displayDescription`) in lockstep across `src/lib/i18n/messages/vi/settings.ts` and `en/settings.ts`.

---

### 2.4 Gitleaks CI False-Positive Remediation — Commit `ee4aaec`

- **Root Cause:** In `.github/workflows/ci.yml`, the `security-audit` job runs `actions/checkout` with `fetch-depth: 0` followed by `./gitleaks detect --source . --redact --verbose --exit-code 1` using SHA-256 verified Gitleaks `8.30.1`. Gitleaks' `generic-api-key` rule flagged line `36` of `src/lib/flappy-orbs/catalog.ts` introduced in commit `800e534ec45dfb8bab15077e8d06de2a56c0355a` because:
  1. The exported constant `FLAPPY_ORBS_PREFS_STORAGE_KEY` ends with `_KEY`.
  2. Its browser `localStorage` identifier string (`tomato_flappy_orbs_prefs_v1`, 27 chars) has Shannon entropy `3.736007`, exceeding the rule's `3.5` heuristic threshold.
- **Why Editing Code Alone Fails:** Even renaming the constant in a newer commit would leave commit `800e534` in full Git history, so `gitleaks detect` would still fail.
- **Fix Applied:** Added `.gitleaksignore` at the repository root with strictly the single **commit-scoped 4-part fingerprint** (`commit:file:rule-id:line`):
  - `800e534ec45dfb8bab15077e8d06de2a56c0355a:src/lib/flappy-orbs/catalog.ts:generic-api-key:36`
- **Security Posture Preserved:** Automatically picked up by Gitleaks `8.30.1` without touching `ci.yml`, without rewriting Git history, without modifying `catalog.ts` (avoiding deletion-diff alerts or breaking saved browser prefs), and without weakening detection on future commits to `catalog.ts`.
- **Empirical Verification:** Executed SHA-256 verified Gitleaks `8.30.1` locally against all `51` commits (`7.11 MB`) → `no leaks found` (exit code `0`).

---

## 3. Potential Pitfalls & Invariants to Watch Out For

1. **RSC `createContext` Barrel Trap + React `#441` Guard:**
   - **Pitfall:** Re-exporting `src/lib/i18n/locale-context.ts` from `src/lib/i18n/index.ts` crashes Next.js 16 Turbopack at runtime (`createContext only works in Client Components`) whenever an RSC (like `src/app/layout.tsx`) imports from `@/lib/i18n`. Conversely, adding `'use client'` to `locale-context.ts` violates `tests/security/m6-product-upgrade-security.test.ts` (which forbids lowercase function exports like `useLocale`/`useT` from `'use client'` modules to prevent React `#441` client-boundary regressions).
   - **Rule:** Keep `locale-context.ts` without `'use client'` and **excluded** from `src/lib/i18n/index.ts`. Server Components import only from `@/lib/i18n` or `@/lib/i18n/server`; Client Components import hooks directly from `@/lib/i18n/locale-context`.

2. **Preventing English Dictionary Leakage into Default `vi` JS Bundle:**
   - **Pitfall:** Statically importing `enMessages` inside `error-translator.ts`, `formatters.ts`, `index.ts`, or any shared client component will merge the `~59 KB` English bundle into the initial Vietnamese chunk.
   - **Rule:** Always pass the active `messages: I18nMessages` (from `useI18n()`) into translators/formatters, or load English asynchronously via `loadLocaleMessages('en')`.

3. **Strict Dictionary Key Parity, Placeholder Parity & Jargon Guard:**
   - **Pitfall:** Adding or renaming a key in `vi/*.ts` without matching `en/*.ts` breaks `npm run typecheck` and `tests/unit/i18n.test.ts`. Mismatched `{var}` placeholders or leaking technical acronyms (`E2EE`, `WebRTC`, `RLS`, `JWT`, `CSRF`, `Turnstile`, `Phase 1/2`, etc.) into either `vi` or `en` strings immediately fails `npm test`.
   - **Rule:** Always edit both `vi/<slice>.ts` and `en/<slice>.ts` together, keep identical `{placeholder}` names, and use plain human copy in both languages.

4. **Static `export const metadata` vs Live `document.title`:**
   - **Pitfall:** `tests/security/m4-password-recovery-security.test.ts` and `tests/security/m6-product-upgrade-security.test.ts` import static `export const metadata` from `layout.tsx`, `login`, `reset-password`, and `settings/devices`. Converting those routes to `generateMetadata` breaks Next.js rules and security tests. Also, updating `document.title` blindly on `/u/[handle]` clobbers dynamic profile titles (`Display Name (@handle) — Tomato`).
   - **Rule:** Preserve static `metadata` on those routes, map new static routes inside `getLocalizedRouteTitle()` in `src/lib/i18n/formatters.ts`, and return `null` for routes with entity-specific dynamic titles.

5. **Turnstile Captcha Token Stale State on Locale Toggle:**
   - **Pitfall:** Switching language on auth forms invalidates the rendered challenge widget; if parent state retains the old `captchaToken`, submission fails with `CAPTCHA_INVALID`.
   - **Rule:** Keep `onTokenChangeRef.current('')` at the start of `TurnstileWidget`'s locale-dependent effect whenever editing auth forms.

6. **Hydration Safety in `src/app/global-error.tsx`:**
   - **Pitfall:** Reading `document.cookie` synchronously during initial render causes SSR/client hydration mismatches.
   - **Rule:** Always initialize state with `DEFAULT_LOCALE` (`'vi'`) and read `tomato_locale` inside `useEffect`.

7. **Gitleaks Heuristics on High-Entropy Storage/Cache Constants:**
   - **Pitfall:** Naming non-secret constants with `_KEY`, `_SECRET`, or `_TOKEN` suffixes paired with `20+`-char snake_case literals (entropy `> 3.5`) triggers `generic-api-key` in full-history CI scans.
   - **Rule:** Prefer neutral constant names such as `*_STORAGE_NAME` or `*_PREFS_ID` for browser `localStorage` keys, or test with Gitleaks before committing. Never commit raw `KEY = '...'` examples that exceed `3.5` entropy inside documentation either.

8. **`public/` Static Serving Exposure for Handover Docs:**
   - **Pitfall:** Next.js serves files under `public/` as static public URLs (e.g., `/summaryreports/summary_report_1.md` if deployed).
   - **Rule:** Never place credentials, real PII, tokens, or `.env.local` values in `public/summaryreports/`. Keep internal handover reports untracked/gitignored or move them under `docs/` if they should not be publicly accessible on Vercel.

9. **Untracked Local Tooling Directories & Full-Repo CI Parity:**
   - **Pitfall:** Local untracked directories (`.agents/skills/`, `public/references/`) can cause `npm run lint` / `npm run format:check` noise if `.agents/**` is not excluded in `eslint.config.mjs`, `.prettierignore`, and `tsconfig.json`, and could accidentally be committed via `git add -A`.
   - **Rule:** Always stage explicit tracked file paths (`git add <file1> <file2>`) and verify `git status -s` and `git diff --cached --stat` before committing.

10. **Windows Local Environment Specifics:**
    - **Integration Tests:** Require local Docker services (`PostgreSQL 16` on `127.0.0.1:5433`, `Redis`, `Mailpit`) reachable over localhost TCP.
    - **Turbopack Production Build:** Next.js `16.4.6` Turbopack creates NTFS directory junctions for `serverExternalPackages` (`nodemailer`, `@ably/pubsub-server`), which requires junction-creation permissions on Windows.
    - **Never run `npm audit fix --force`:** Doing so downgrades `drizzle-kit` to a breaking legacy version (`0.18.1`).

11. **Future Cross-Device Locale Sync & Bilingual Emails:**
    - Locale is currently cookie-only (`tomato_locale`), so backend transactional emails (verification OTP, password reset, lockout alerts) remain in Vietnamese. If cross-device persistence and bilingual emails are needed later, add an incremental Drizzle migration (continuing from the latest committed migration in `src/core/db/migrations/`) with a `preferred_locale` column and plug it into `getServerLocale()` without refactoring UI components.

---

## 4. Operational Workflows & Runbooks

### 4.1 Adding a New Localized UI Domain or Feature

1. Add matching keys to `src/lib/i18n/messages/vi/<domain>.ts` and `src/lib/i18n/messages/en/<domain>.ts` (type the English slice with `DeepMessageShape<typeof vi<Domain>Messages>`).
2. If creating a new domain slice, wire it into both `src/lib/i18n/messages/vi.ts` and `src/lib/i18n/messages/en.ts`.
3. In Client Components, import `useT` or `useI18n` from `@/lib/i18n/locale-context` (never from `@/lib/i18n`).
4. In Server Components / `generateMetadata`, import `getServerLocale` / `getServerI18n` from `@/lib/i18n/server`.
5. If adding a static route, register its localized title in `getLocalizedRouteTitle()` (`src/lib/i18n/formatters.ts`); return `null` for dynamic entity pages.
6. Run `npm run typecheck` and `npx vitest run tests/unit/i18n.test.ts` to verify 100% key parity, placeholder parity, and 0% technical jargon.

### 4.2 Adding a New Backend API Error Code

1. Add the code to `ApiErrorCode` (backend error contract).
2. Add localized messages in both `src/lib/i18n/messages/vi/errors.ts` and `src/lib/i18n/messages/en/errors.ts`.
3. Add the mapping in `API_ERROR_CODE_KEYS` inside `src/lib/i18n/error-translator.ts` (TypeScript `Record<ApiErrorCode, I18nKey>` enforces exhaustiveness).
4. Verify coverage in `tests/unit/i18n.test.ts` without modifying existing backend unit/security/integration test contracts.

### 4.3 Handling a Gitleaks CI Failure

1. **Triage First (Real Secret vs False Positive):**
   - **If a real secret/credential/key leaked:** Revoke/rotate the credential immediately, remove it from code, and follow incident history-purge procedures (`git filter-repo`). Never ignore real secrets.
   - **If a verified false positive** (e.g., harmless `localStorage` key, synthetic test fixture):
     - Confirm the exact 4-part fingerprint (`<commit-sha>:<file-path>:<rule-id>:<line>`) from Gitleaks output.
     - Append a brief `#` comment explaining why it is safe followed by the **commit-scoped** 4-part fingerprint in `.gitleaksignore` (LF line endings). Do **not** use broad file-wide regexes or weaken `.github/workflows/ci.yml`.
2. **Verify Locally Before Pushing:**
   - Run SHA-256 verified Gitleaks `8.30.1` with the exact CI command:
     ```bash
     gitleaks detect --source . --redact --verbose --exit-code 1
     ```
   - Confirm `no leaks found` (exit code `0`) **after** committing `.gitleaksignore` so the new commit itself is also scanned.

### 4.4 Mandatory Pre-Push Verification Sequence

Run these exact repo-wide gates before committing or pushing any change:

```bash
npm run format:check
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run build
npm audit --audit-level=high
```

### 4.5 Local Manual Verification Checklist (`npm run dev` at `http://localhost:3000`)

- **Default Locale & Auth:** Open incognito `/login` → confirm `<html lang="vi">` and Vietnamese UI → toggle `VI / EN` switcher → verify security check widget reloads cleanly in English and password diacritic errors localize properly.
- **Display Settings & Persistence:** Visit `/settings/display` → switch between `Tiếng Việt` and `English` → verify instant UI update without flicker, refreshed `<html lang>`, updated tab title, preserved `Display Name (@handle) — Tomato` title on `/u/[handle]`, and persistence across hard refresh.
- **Settings Cleanup:** Visit `/settings/privacy` → verify no small description lines appear in the left Settings sidebar or beneath `"Cài đặt & Quyền riêng tư"` / `"Settings & Privacy"`.
- **Sudoku Auto Note:** Visit `/games/sudoku` → click **Auto Note** (`Tự động ghi chú`) → confirm every empty cell lists only valid row/column/3×3 box candidates, no cell is auto-solved, manual pencil marks still toggle cleanly, and placing a valid digit clears that digit from peer notes.
