---
trigger: glob
globs: 'src/app/(auth)/**, src/app/(dashboard)/**, src/components/**, src/lib/e2ee/**, src/lib/webrtc/**'
description: 'Commercial UI/UX standards with 0% technical jargon in Vietnamese UI copy, AppShell/ChatStore/FloatingMessagesWidget, WebCrypto E2EE, and WebRTC P2P'
---

# Commercial UI/UX, Client E2EE & WebRTC Standards (TOMATO)

## 1. Commercial UI Invariant (Natural Vietnamese Copy & 0% Technical Jargon)

- Keep layouts clean, spacious, and responsive with instant Optimistic UI inspired by Instagram & Messenger; never render developer debug buttons or GDPR banners.
- **All end-user UI copy and `aria-label`s MUST remain natural, friendly Vietnamese with 0% technical jargon** — **NEVER display cryptographic, protocol, infrastructure-vendor, or internal milestone terms** (_E2EE, AES-256-GCM, ECDH, ECDSA, PBKDF2, ciphertext, WebRTC, DTLS-SRTP, STUN/TURN, Cloudflare Turnstile, anti-bot, Ably, Upstash, Vercel Blob, BOLA, IDOR, RLS, Drizzle, Phase 1/2, M0–M13..._). Use plain Vietnamese phrasing instead (e.g., _"Xác nhận bảo mật"_, _"Tin nhắn được bảo vệ riêng tư"_, _"Mã PIN đồng bộ tin nhắn"_, _"Mã an toàn"_).

## 2. `AppShell`, `100dvh` Viewport, Chat Scrolling & `ChatStoreProvider`

- Place all authenticated pages (including Homepage `src/app/(dashboard)/page.tsx`; never recreate `src/app/page.tsx`) under `src/app/(dashboard)/layout.tsx` (`resolveServerAuthState()` wrapped in `React.cache`, `SilentSessionGate`, unauthenticated `/` redirected straight to `/login` without `?next=%2F`) so route transitions never drop Realtime connections or active calls.
- Provider hierarchy inside `AppShell` (`flex min-h-dvh flex-col` + `flex-1` body): `RealtimePresenceProvider` → `ChatStoreProvider` → `CallProvider`, paired with `AppTopBar`, `AppLeftSidebar` (`w-[72px]` desktop rail), and `FloatingMessagesLauncher` (`next/dynamic` split for `FloatingMessagesWidget`).
- **`100dvh` Framing, `z-index` Scale & Auto-Scroll**:
  - Full-bleed `/messages` (`MessagesView`) must use `min-h-0` + `100dvh` minus the exact `AppTopBar` height (including `border-b`) and `<main>` padding at each breakpoint — **never hardcode `min-h-[540px]`**, which triggers outer vertical scrollbars on `125%–150%` scaled laptop screens.
  - 5-tier `z-index` scale: `z-30` (sidebar/floating widget) → `z-40` (`AppTopBar`) → `z-50` (standard modals) → `z-[60]` (portaled dropdowns/tooltips/confirm dialogs/lightboxes/`EmojiPickerPopover` clamped within `360px` viewports) → `z-[70]` (active/incoming call overlays). Lazy-load heavy modals/editors via `next/dynamic(..., { ssr: false })`; keep keystroke state local inside `ChatComposerWithMedia`.
  - Drive message list scrolling through `evaluateConversationAutoScroll` (`src/components/messages/scroll-position.ts`): reset when `convId = null` and compare **both `convId` and the DOM `container`** so navigating Back (`<-`) and reopening the same thread always scrolls to the bottom; gate `loadOlderMessages` until the initial bottom scroll completes.
- Share state through `useChatStore()` (with dedicated `ChatUnreadContext` for unread badges) and `authFetch` (`src/lib/auth-client.ts`; never store tokens or PII in `localStorage`/`sessionStorage` beyond `tomato_auth_at_freshness_v1` and non-sensitive UI preferences). Re-check `getChatRamCacheEpoch()` after every async data/media `await`; on logout or current-session revocation (`SecuritySessionsPanel`), invoke `call.cleanupOnLogout()`, `chatStore.clearAllChatCache()`, `realtime.disconnectAll()`, and `clearE2eeClientBootstrapState()`.

## 3. Forms, Accessibility, XSS Prevention & Memory Cleanup

- Implement all 4 form states (`Idle`, `Loading` with disabled submit, `Success`, `Error` with `429` countdown), bind `<label>` elements, support `Tab`/`Enter`/`Escape` keyboard flows and `role="alert"`, and allow paste in `PasswordInput`.
- **DevTools-Clean Form Controls**: Give every `<input>` element an explicit `id` and `name` (plus `autoComplete="off"` on non-autofill inputs like chat, search, URLs, and invite codes) so Chrome DevTools emits zero form/autofill Issues (`⚑`).
- **React 19 Strict Mode Safe Mount/Teardown**: Guard async mount `useEffect`s with a local `cancelled` flag and `AbortController` (never rely solely on a shared `mountedRef`). Never fire destructive server teardown requests (such as `POST /leave`) unconditionally on `useEffect` cleanup before join/init completes; reserve immediate `keepalive` teardown for `pagehide` and defer SPA-unmount teardown briefly (~200ms) with remount cancellation so React 19 Strict Mode's synthetic mount→cleanup→remount cycle never self-evicts users.
- **Embedded Third-Party Player Ergonomics**: When embedding native-control players (e.g., YouTube IFrame with `controls: 1, fs: 0`), never overlay floating status badges over corners occupied by native player controls (`🔊`, `CC`, `⚙️`), avoid duplicating native play/pause, seek, or subtitle buttons in a separate custom toolbar, keep chat/overlay settings inside the chat area, and hide custom toolbars when entering fullscreen (retaining only a minimal exit-fullscreen trigger for touch/mobile browsers).
- **Forbid `dangerouslySetInnerHTML`** and un-nonced inline scripts. Strip BiDi/control characters via `sanitizeChatPlaintext` and `sanitizeReplyTextExcerpt`; validate single-grapheme emojis via `normalizeAndValidateSingleEmoji` (`src/lib/chat/emoji.ts`).
- Revoke both `mediaObjectUrlsByMsgId` and `localPreviewUrl` (`URL.revokeObjectURL`, `revokeThreadLocalPreviewUrls`, `revokeMediaObjectUrlsByConversationId`) on LRU eviction (`putLruConversationThreadCache`), send failure, message deletion, decline, or block; cancel stale requests with `AbortController` when switching threads/search queries and release `<canvas>` / `AudioContext` resources on unmount.

## 4. Client-Side End-to-End Encryption (`src/lib/e2ee/`)

- Use the native **Web Crypto API**, storing `ECDH`/`ECDSA P-256` private keys with `extractable: false` in `src/lib/e2ee/keystore.ts` (reusing a single `IDBDatabase` handle + read-through `memoryKeystore` and ECDSA key LRU cache, cleared via `clearInMemoryKeystore()` / `clearCachedE2eeCryptoHelpers()` on logout).
- Messages (`cipher.ts`): `encryptDirectMessage`, `decryptDirectMessage`, `reEncryptEditedDirectMessage` (`AES-256-GCM`) bound to `buildMessageAadString` AAD + `buildMessageSignatureTranscript` signature, wrapping keys for all active devices plus `is_sync_key`.
- PIN Backup (`pin-backup.ts`): `createPinProtectedKeyBackup` (`PBKDF2-SHA256` with `MIN_PIN_PBKDF2_ITERATIONS = 600_000`), wiping temporary JWK material from RAM after import. Media (`media-cipher.ts`): `prepareHdImageForEncryption`, `validateVoiceBinaryInput`, `encryptMediaBinary`/`decryptMediaBinary` (verifying `SHA-256` integrity).

## 5. 1-on-1 Voice & Video Calls via WebRTC (`src/lib/webrtc/`, `src/components/calls/`)

- Orchestrate `DTLS-SRTP` calls via `PeerCallEngine` (`call-engine.ts`), `IncomingCallDialog`, `ActiveCallScreen`, and `GlobalCallOverlay`: fetch ephemeral `iceServers`, buffer ICE candidates prior to `remoteDescription`, run 30s heartbeats, send `keepalive` teardown on `pagehide`, and map hardware errors to friendly Vietnamese copy via `mapMediaDeviceErrorToFriendlyVi`.
- When toggling camera off (`setCameraEnabled(false)`), call `sender.replaceTrack(null)` + `track.stop()` strictly on the video track (preserving audio) and switch direction to `recvonly` so the hardware camera LED turns off immediately and the peer view falls back to the user's avatar. After every `await` in `CallProvider`, verify `mountedRef` + `callAttemptSeqRef` and call `stopAllMediaStreamTracks` if the attempt was cancelled; keep the elapsed-seconds timer local inside `ActiveCallScreen` (paused while the tab is hidden).
