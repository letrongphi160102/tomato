---
trigger: glob
globs: 'tests/**, .github/**, package.json'
description: 'Vitest testing standards (Unit, 5-persona BOLA Security, NOBYPASSRLS Integration), Zod jitless guard, and GitHub Actions CI/Gitleaks'
---

# Automated Testing, BOLA Matrix & CI/CD Standards (TOMATO)

## 1. Three-Tier Vitest Architecture (`vitest.config.mts`, `package.json`)

- **Unit & Security Tests (`npm test` → `tests/unit` + `tests/security`)**:
  - Run with `pool: 'threads'` in `vitest.config.mts` for fast worker startup (always keep `clearMocks: true`, `restoreMocks: true`).
  - Must pass **100% standalone, with no Docker containers, no outbound network calls, and no `.env.local` dependency**.
  - Swap external services with in-memory adapters (`InMemoryRealtimeAdapter`, `InMemoryMediaStorageAdapter`, `StunFallbackTurnProvider`, `InMemoryCallDeclineCooldownStore`) via `set*ForTesting` helpers and reset cleanly in `afterEach` via `reset*ForTesting` plus `clearMemoryKeystoreForTesting()`.
- **Integration Tests (`npm run test:integration` → `tests/integration`)**:
  - Verify end-to-end lifecycles against real PostgreSQL 16 + Redis 7 + Mailpit instances (local Docker or CI service containers).
  - Load `.env.local` non-destructively via `tests/setup/load-local-env.ts`, alias `server-only` to `tests/setup/server-only-stub.ts`, seed test accounts (`seedAndLoginUser`) sequentially to avoid initial pool contention across parallel test files, and close connections in `afterAll` with `closeDatabasePool()` / `closeRedisClient()`.

## 2. 5-Persona BOLA Security Matrix, `NOBYPASSRLS` & CSP Guards

- Every new REST endpoint, Realtime flow, Media download, or Chat/Call action must include security tests in `tests/security/` (extending `tests/security/phase2-bola-matrix.test.ts` where applicable) covering all **5 canonical personas**:
  1. `User A`: Resource owner / Sender / Caller.
  2. `User B`: Recipient / Approved follower / Authorized conversation participant.
  3. `User C`: Account blocking `A` or blocked by `A` — all Profile/Search/Follow/Chat/Media/Call/Presence access must return **`404 NOT_FOUND`** with bidirectional invisibility.
  4. `User D`: Unapproved stranger accessing a Private account or non-participant outside a conversation/call — must receive **`404 NOT_FOUND`**.
  5. `Anon`: Unauthenticated client — rejected with `401` or `403` (when CSRF is missing/invalid).
- Maintain all security invariant guards:
  - 3-layer CSRF (`CSRF_HEADER_NAME` + `Origin`), anti-enumeration/timing safety, and Refresh Token reuse detection revoking the entire `family_id`.
  - Server-side window and quota enforcement: reject message edit/unsend at second `301`, block the `4th` pending message and any media/call in `pending` conversations, and enforce symmetric Active Status & Read Receipts.
  - `tests/security/zod-jitless-csp-guard.test.ts`: every file in `src/` using `z` must import `import '@/core/validation/zod-config';` before `import { z } from 'zod';`.
  - `tests/security/pixi-csp-runtime-guard.test.ts`: only `src/lib/flappy-orbs/render/pixi-runtime.ts` may import `pixi.js`, and it must load `import 'pixi.js/unsafe-eval';` **before** importing `pixi.js` so PixiJS v8 runs without CSP `'unsafe-eval'` in production.
  - `tests/security/three-csp-runtime-guard.test.ts` & `tests/unit/science-museum-release-gate.test.ts`: isolate `three`, `@react-three/*`, `gsap`, `maath`, `zustand`, self-hosted `MeshoptDecoder`, and `postprocessing` strictly inside `science-museum`, forbid Draco/BasisU/CDN helpers, enforce 11/11 validated GLBs & WebP posters, 100% `credits.json` coverage, zero static audio files, WCAG 2.1 AA contrast, and 0% jargon.
  - React `#441` client-boundary guard (`tests/security/m6-product-upgrade-security.test.ts`): **never export lowercase utility functions** (`export function foo...`) directly from `'use client'` modules — extract pure helpers into separate `.ts` files without `'use client'`.
- **Real PostgreSQL RLS Verification**: Every RLS-enabled table must have integration tests executing under a PostgreSQL role without `BYPASSRLS` (`NOBYPASSRLS`, following `tests/integration/chat-rls.integration.test.ts`, `tests/integration/phase2-m10..m13-*-rls.integration.test.ts`, and `sudoku-rls`, `flappy-orbs-rls`, `diary-rls`, `cinema-rls` integration suites) proving PostgreSQL itself blocks cross-user reads and writes.

## 3. Gitleaks Hygiene, Dependencies & GitHub Actions CI (`.github/workflows/ci.yml`)

- **Prevent Gitleaks False Positives & Secret Leaks**: Never place JWT-shaped string literals (`eyJ...`), PEM private keys, real passwords, or vendor-prefixed API keys (`xkeysib-...`, `sk_live_...`, real Sentry DSNs) inside `tests/**` or config files. Use explicitly synthetic placeholders (`ci-only-synthetic-...`) or runtime test generators.
- **`package.json` Discipline**: Target Node.js `24.x`; keep dependencies lean for the $0-budget stack; audit new native/server-only packages against `serverExternalPackages` in `next.config.ts` and verify `npm audit --audit-level=high`.
- **CI Supply-Chain Security (OWASP A03:2025)**:
  - In `.github/workflows/ci.yml`, pin **100% of third-party GitHub Actions to full 40-character commit SHAs**, restrict `permissions: contents: read`, and install dependencies exclusively via `npm ci`.
  - Preserve both required jobs: `quality-and-tests` (`lint` → `format:check` → `typecheck` → `test` → `db:migrate` → `test:integration` → `build` under `NODE_ENV=production`) and `security-audit` (`npm audit --audit-level=high` + SHA-256 verified `gitleaks` binary scanning full history with `fetch-depth: 0`).

## 4. Mandatory Pre-Completion Quality Gate

- Before finishing any code change, run and verify green results across: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run museum:validate` (plus `npm run db:migrate && npm run test:integration` whenever Docker PostgreSQL/Redis are running).
