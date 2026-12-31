# TOMATO — Project-Wide Architecture & Security Invariants

## 1. Source of Truth & Context

- **TOMATO** runs on Next.js 16 (App Router), React 19, TypeScript 6 (`strict: true`), Tailwind CSS v4 (Tactile Sci-Fi HUD / Light-mode liquid-glass + self-hosted `@fontsource` fonts), PostgreSQL 16 + Drizzle ORM + RLS, Redis (Upstash REST / `ioredis`), Zero-Knowledge E2EE (WebCrypto), WebRTC P2P (`DTLS-SRTP`) & Mesh Voice, PixiJS v8 WebGL2, and `@vercel/schedules`.
- Always treat the live codebase (`src/`, `tests/`, `package.json`, `vercel.json`, `src/core/db/migrations/0000`–`0016`) and `docs/HANDOVER.md` as ground truth (`docs/phase1/` and `docs/phase2/` are historical M0–M13 snapshots). Never invent non-existent file names, functions, or database tables.
- **Mini Fishing (`/games/mini-fishing`)**: Read `docs/mini-fishing/README.md`, `docs/mini-fishing/HANDOVER.md`, and `docs/mini-fishing/PLAN.md` before changing anything in the Mini Fishing game.

## 2. Plan-First Workflow & Git Safety

- **Plan-First**: Always inspect the actual source code and present an implementation plan (schema/migrations, API contracts, UI/UX, test scenarios) for user approval before writing code for any new milestone or architectural change.
- **No Unprompted Git Operations**: Never run `git commit`, `git push`, `git tag`, or rewrite Git history without an explicit command from the user. Never commit `.env.local`, secret keys, or real PII to Git.
- **Full CI Parity & `.agents/**` Exclusion**: Always run the exact repo-wide CI commands (`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build` — never only narrowed subpaths) before pushing to GitHub. Keep `.agents/**` excluded in `eslint.config.mjs`, `.prettierignore`, and `tsconfig.json` so third-party/local skill scripts never break CI.

## 3. Modular Monolith & Zero-Cost Infrastructure (Ports & Adapters)

- **Layering**: Route Handlers (`src/app/api/v1/**`) only enforce HTTP/CSRF/Rate Limit checks, validate inputs with Zod, invoke `src/modules/{auth,profile,social,notifications,presence,chat,calls,games,diary,cinema}/`, and return DTOs. Never use Next.js Server Actions for core domain logic (keep the API ready for Mobile Apps).
- **Lifetime $0 Budget**: Production infrastructure must strictly use no-credit-card, non-trial free tiers (Vercel Hobby `sin1`, Neon PG, Upstash Redis, Ably, Vercel Blob, Metered TURN, Cloudflare Turnstile, Gmail SMTP/Brevo, Sentry).
- **Ports & Adapters**: Every external service (`EmailProvider`, `CaptchaProvider`, `RedisClient`, `MediaStorageProvider`, `RealtimeProvider`, `TurnCredentialProvider`, and `VideoMetadataProvider` in `src/core/**`) must provide a local/in-memory adapter so `npm run dev`, `npm test`, and `npm run build` run 100% offline without `.env.local`.
- **Product Scale & Unconstrained Innovation (< 1,000 Users, Production-Ready)**: Treat TOMATO as a personal, production-grade Vercel app serving `< 1,000` users. When designing or building new features, do **not** self-limit to legacy patterns or avoid incremental Drizzle DB migrations (`0017+` with RLS/indexes). Actively evaluate modern `$0` client-heavy and web-native technologies (e.g., Three.js / R3F v9, WebGL2/WebGPU shaders, Yjs CRDTs, WebRTC `RTCDataChannel`, Spatial Web Audio, WASM / MediaPipe / Transformers.js, VAPID Web Push) whenever they deliver standout product value—while preserving strict security/CSP hygiene (`'wasm-unsafe-eval'` only if needed, never `'unsafe-eval'` in prod), dynamic `ssr: false` client loading, offline fallbacks, and full CI parity.

## 4. Phase 1 Preservation & Vietnamese Diacritic-Free Password Law

- Preserve Refresh Token rotation by `family_id` (`pg_advisory_xact_lock`), two-step password change (`__Host-tomato_pwd_ticket`), 3-layer CSRF protection (`src/core/security/csrf.ts`), Pino `REDACT_PATHS` (`src/core/logger/index.ts`), Sentry scrubbing (`src/core/monitoring/sentry-scrub.ts`), and all committed SQL migrations in `src/core/db/migrations/`.
- **Immutable Password Policy** (`strongPasswordSchema`, `hasVietnameseDiacritics` in `src/modules/auth/auth.schemas.ts`): normalize with `NFKC`, **never `.trim()`**, enforce `12–128` characters, **ban Vietnamese diacritics and `đ`/`Đ`**, and disallow matching or containing the user's email, full name, `@username`, or entries in `common-passwords.ts`.

## 5. Global Security & User-Facing UI Invariants

- **Never Expose `UUIDv7`**: Internal primary keys `id` generated via `generateUuidV7()` (`src/core/crypto/id.ts`) are strictly restricted to internal Server/DB use; all URLs, APIs, JWTs, and Realtime payloads must accept and return only `public_id` (`generatePublicId()`) or `@handle`.
- **Deny-by-Default & Uniform `404`**: Resolve `actor` strictly from a verified Access Token; missing permissions or bidirectional blocks must always return a uniform `404 NOT_FOUND`.
- **CSP-Safe Zod v4**: Every file in `src/` importing `{ z } from 'zod'` must place `import '@/core/validation/zod-config';` on an earlier line (`config({ jitless: true })`).
- **100% Jargon-Free Bilingual UI (`vi` Default / `en`)**: All end-user UI copy must remain natural Vietnamese (`vi`, default) and natural English (`en`) via `src/lib/i18n/messages/{vi,en}/` with 0% technical jargon — never expose technical terms (_E2EE, AES-256-GCM, ECDH, WebRTC, BOLA, RLS, Milestones M0–M13..._), raw browser `DOMException` strings (e.g., `NotReadableError`), or developer debug controls in user-facing UI.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
