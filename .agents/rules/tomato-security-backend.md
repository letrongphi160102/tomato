---
trigger: glob
globs: 'src/app/api/**, src/modules/**, src/core/**, src/proxy.ts'
description: 'OWASP 2025 backend security standards, Proxy/CSP headers, Auth/CSRF, two-layer ReBAC policy, Realtime/Storage/TURN, and multi-layer redaction'
---

# Backend Security & Architecture Standards (TOMATO)

## 1. Runtime, Next.js 16 Proxy & Security Headers

- Route Handlers relying on native/socket packages (`@node-rs/argon2`, `sharp`, `nodemailer`, `pg`) must declare `export const runtime = 'nodejs'` (Edge runtime is forbidden) and stay listed under `serverExternalPackages` in `next.config.ts`.
- HTTP gateway at `src/proxy.ts` (`export function proxy`) + `src/core/security/headers.ts` (`generateCspNonce`, `buildSecurityHeaders`, `buildContentSecurityPolicy`):
  - Production enforces `'nonce-...'` + `'strict-dynamic'` CSP, **forbids `'unsafe-eval'`**, splits `style-src-elem`/`style-src-attr`, sets `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`, and applies `API_CSP_VALUE` on `/api/*`.
  - `/reset-password` enforces `Referrer-Policy: no-referrer` + `Cache-Control: no-store, max-age=0`; `?next=` redirects must pass through `sanitizeRedirectPath()` (`src/lib/auth-client.ts`).

## 2. `__Host-` Cookies, 3-Layer CSRF & HTTP Contracts

- Manage cookies exclusively via `src/core/security/cookies.ts` (`getCookieNames`, `setAuthCookies`, `clearAuthCookies`, `setPasswordChangeTicketCookie`): Production uses `__Host-tomato_at`, `__Host-tomato_rt`, `__Host-tomato_csrf`, and `__Host-tomato_pwd_ticket` (`Secure; Path=/; SameSite=Lax`, **never set `domain`**); `development`/`test` omit the `__Host-` prefix.
- Every state-changing `POST`/`PUT`/`PATCH`/`DELETE` handler must call `enforceCsrfAndOrigin(request)` (`src/core/security/csrf.ts`): validate `Sec-Fetch-Site`, verify `Origin` against `ALLOWED_ORIGINS`, and compare `x-csrf-token` via `timingSafeEqualUtf8` (`403 CSRF_VALIDATION_FAILED`).
- Return responses via `createAuthJsonResponse`, `createErrorResponse`, and `formatZodErrorDetails` (`src/core/security/http-response.ts`) with `Cache-Control: no-store, max-age=0`, never echoing failed passwords/OTPs; parse byte-bounded JSON bodies via `parseAuthJsonBody` (`src/app/api/v1/auth/_utils.ts`).
- **Turbopack Cross-Chunk Domain Error Guard**: Because Next.js 16 Turbopack dev mode compiles each API route into a separate server chunk while `globalThis.__tomato*Service` singletons are instantiated in the first chunk loaded, `error instanceof *DomainError` can return `false` across chunks and convert expected `401`/`404`/`409` responses into `500`. Always brand custom `*DomainError` classes with `Symbol.for('tomato.<module>.<ErrorName>')` and check via an exported cross-chunk `is*DomainError()` guard in route `_utils.ts`.

## 3. Input Validation, Anti-Mass-Assignment & `UUIDv7` Protection (BOPLA)

- Import `import '@/core/validation/zod-config';` before `import { z } from 'zod';`; enforce `.strict()` on input schemas; read environment configuration through `getEnv()` (`src/core/config/env.ts`).
- URLs and request bodies accept only UUIDv4 (`PUBLIC_ID_UUID_V4_REGEX`, `chatPublicIdParamSchema`) or `@handle` (`src/modules/profile/handle.ts`), rejecting internal UUIDv7 values. Return only allowlisted DTOs (`toPublicUserProfile`, `toUserProfileDto`, etc.) — never serialize raw `UserRow`, `SessionRow`, or `AuthenticatedPrincipal`.

## 4. ReBAC Policies, Server-Side Domain Rules & Query Optimization

- Resolve `AuthenticatedPrincipal` from the verified Access Token; run `getRateLimiter()`, `LoginBruteForceGuard`, and `PinResetOtpStore` (`src/core/redis/`) **before** expensive DB queries or Argon2id hashing.
- Gate every resource access through centralized `.policy.ts` modules (`auth`, `profile`, `social`, `notification`, `presence`, `chat`, `call`, `games` [`sudoku`, `flappy-orbs`], `diary`, `cinema`, and `src/core/realtime/policy.ts`) under **Deny-by-default**: verify `active` account status, membership, and `isBidirectionallyBlocked`; return a **uniform `404 NOT_FOUND`** (`assertSocialAuthorized`, `assertChatAuthorized`, `assertCallAuthorized`, `assertCanReadProfile`, `assertCanRevokeSession`, and domain equivalents). Scheduled cleanup endpoints (`/api/schedules/diary-cleanup`, `/api/schedules/cinema-cleanup`) run via `@vercel/schedules` with `Cache-Control: no-store` (`src/proxy.ts` enforces `no-store` on listed prefixes, and route handlers including `/api/v1/cinema/*` apply it via `createAuthJsonResponse`).
- **Server-Side Domain Rules**: Message edit (`text` only, ≤5 edits) and unsend are allowed strictly within **5 minutes (`300_000ms`)** of server/PG time (unsend wipes `ciphertext = NULL`, `crypto_header = NULL`); `pending` conversations allow `text` only, ≤3 messages, ≤5 strangers/day, and forbid media/calls/pins/reactions/forwarding; enforce symmetric `canViewTargetPresence` and `canExposeSymmetricReadReceipt`; blocking immediately severs bidirectional follows/requests, notifications, and active calls.
- **Anti-N+1, `FOR UPDATE` Locking & Drizzle Subquery Safety**:
  - Never issue N+1 loops inside `runInRlsTx`; batch conversation list previews (`listConversationsForUser`) with `DISTINCT ON (m.conversation_id)` preserving `m.seq > cp.cleared_before_seq` and `NOT EXISTS message_user_deletions`.
  - Inside batched `FOR UPDATE` transactions (`updateOwnPrivacySettings`), restrict work to batched `INSERT ... ON CONFLICT`; defer `GROUP BY recipient_id` unread counts (`countUnreadForRecipients`) and Realtime fan-out until **after commit**.
  - In `.select().from(users)` queries **without `.innerJoin()`**, never interpolate `${users.id}` inside subqueries against `blocks`/`follows` (Drizzle emits unqualified `"id"`, shadowed by the subquery table's `"id"`) — always pass an explicit parameter `${targetUserId}` or table-qualified column reference.

## 5. Side Channels (Realtime, Media, TURN) & Multi-Layer Redaction

- **Realtime (`src/core/realtime/channel.ts`)**: `/api/v1/realtime/token` grants `subscribe`-only capability on `buildUserRealtimeChannel(actor.user.publicId)` (`buildSubscribeOnlyCapability`); validate all outbound events through `assertRealtimePayloadSafe` (blocking `id`, `user_id`, `email`, `token`, `ciphertext`, `crypto_header`, `wrapped_keys`).
- **Media (`src/core/media/avatar-pipeline.ts`, `src/core/storage/`)**: `processAvatarImage` verifies magic bytes via `file-type` (JPEG/PNG/WebP only, rejecting SVG), enforces `AVATAR_MAX_INPUT_PIXELS = 25_000_000`, and re-encodes to 512×512 WebP via `sharp` stripping EXIF/GPS metadata; chat attachments store encrypted ciphertext only and delete underlying blobs on unsend.
- **TURN (`src/core/webrtc/turn-credential-provider.ts`)**: `MeteredTurnCredentialProvider` keeps secrets strictly server-side (TTL ≤900s, falling back to `StunFallbackTurnProvider`), filters candidates via `sanitizeIceServers`, and never logs URLs containing API keys.
- **Redaction**: Keep sensitive field names synchronized across `SENSITIVE_KEYS` (`src/core/logger/index.ts`), `SENSITIVE_KEY_PATTERN` / `scrubSentryEvent` (`src/core/monitoring/sentry-scrub.ts`), and `AuditLogService`. Report only `5xx` server errors to Sentry.
