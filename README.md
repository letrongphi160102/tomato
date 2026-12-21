# TOMATO — Nền tảng Mạng Xã Hội Bảo mật & Giải trí Tương tác

[![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-black)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6_Strict-3178C6)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16_%2B_RLS_%2B_Drizzle-4169E1)](https://orm.drizzle.team/)
[![Redis](https://img.shields.io/badge/Redis-Upstash_%2F_ioredis-DC382D)](https://upstash.com/)
[![E2EE](https://img.shields.io/badge/E2EE-Chat_%26_Diary_WebCrypto-0F766E)](#3-luồng-mã-hóa-đầu-cuối-e2ee--mã-pin-6-số-khóa-đồng-bộ)
[![WebRTC](https://img.shields.io/badge/WebRTC-P2P_Calls_%26_Cinema_Voice-7C3AED)](#4-luồng-gọi-thoạivideo-1-1-webrtc-p2p--signaling-chống-bola)
[![i18n](https://img.shields.io/badge/i18n-Tiếng_Việt_%2F_English-2563EB)](#1-tổng-quan-tính-năng-10-module-miền)
[![Budget](https://img.shields.io/badge/Production_Cost-0%C4%91_Free_Tier-16A34A)](#5-bảng-quyết-định-công-nghệ-0đ-trọn-đời)

**TOMATO** là nền tảng mạng xã hội cá nhân chuẩn sản phẩm được xây dựng theo kiến trúc **Modular Monolith** (10 module miền, 30 bảng PostgreSQL 16 với 21 bảng bật RLS, 17 migration `0000`–`0016`), ưu tiên tuyệt đối **Security-First (OWASP Top 10:2025, Deny-by-Default, Zero-Knowledge E2EE, PostgreSQL RLS, BOLA Defense-in-Depth)**, trải nghiệm song ngữ Việt/Anh sạch đẹp (0% thuật ngữ kỹ thuật trên giao diện) và vận hành thực tế **0đ trọn đời** (không thẻ tín dụng, không gói dùng thử giới hạn thời gian).

> **Tài liệu bàn giao kỹ thuật & khởi tạo phiên AI mới:** Xem [`docs/HANDOVER.md`](docs/HANDOVER.md) (bản tổng hợp chuẩn đối chiếu trực tiếp từ mã nguồn) và [`docs/HANDOVER_PROMPT.md`](docs/HANDOVER_PROMPT.md).

---

## Mục lục

1. [Tổng quan Tính năng (10 Module Miền)](#1-tổng-quan-tính-năng-10-module-miền)
2. [Kiến trúc Tổng thể (Modular Monolith — 0đ)](#2-kiến-trúc-tổng-thể-modular-monolith--0đ)
3. [Luồng Mã hóa Đầu cuối (E2EE) & Mã PIN 6 số Khóa Đồng bộ](#3-luồng-mã-hóa-đầu-cuối-e2ee--mã-pin-6-số-khóa-đồng-bộ)
4. [Luồng Gọi Thoại/Video 1-1 (WebRTC P2P & Signaling Chống BOLA)](#4-luồng-gọi-thoạivideo-1-1-webrtc-p2p--signaling-chống-bola)
5. [Bảng Quyết định Công nghệ (0đ Trọn Đời)](#5-bảng-quyết-định-công-nghệ-0đ-trọn-đời)
6. [Danh sách Cơ chế Bảo mật đã Triển khai](#6-danh-sách-cơ-chế-bảo-mật-đã-triển-khai)
7. [Chạy Local trong 3 Bước](#7-chạy-local-trong-3-bước)
8. [Danh sách Biến Môi trường (Bao gồm Ably, Vercel Blob & Metered TURN)](#8-danh-sách-biến-môi-trường-bao-gồm-ably-vercel-blob--metered-turn)
9. [Kiểm thử Tự động, Ma trận BOLA & CI/CD](#9-kiểm-thử-tự-động-ma-trận-bola--cicd)
10. [Triển khai Production (0đ Trọn Đời)](#10-triển-khai-production-0đ-trọn-đời)

---

## 1. Tổng quan Tính năng (10 Module Miền)

### Giai đoạn 1 (M0–M5): Danh tính, Xác thực & Quản lý Phiên (`auth`)

- **Đăng ký & Xác minh Email (OTP 6 số):** Kiểm tra tuổi 13+, cụm mật khẩu 12–128 ký tự (NFKC, **không `.trim()`, không cho phép dấu tiếng Việt và `đ`/`Đ`**, chặn mật khẩu phổ biến), Cloudflare Turnstile fail-closed, Argon2id + Pepper Rotation đa phiên bản.
- **Đăng nhập & Chống Brute-Force thông minh:** Rate Limit IP, Exponential Backoff (`1s → 2s → 4s → 8s`) và bắt buộc Turnstile theo cặp `(email + IP)` chống DoS tài khoản chủ; tự khóa nguyên tử ở mốc 50 lần sai kèm email cảnh báo.
- **Xoay vòng Refresh Token & Phát hiện Tái sử dụng:** Access Token JWT 15 phút + Refresh Token opaque 256-bit theo `family_id`, khóa đồng bộ bằng `pg_advisory_xact_lock`, thu hồi toàn bộ chuỗi phiên ngay khi phát hiện token reuse.
- **Quản lý Thiết bị & Đổi/Đặt lại mật khẩu 2 bước (`/settings/security`, `/settings/devices`):** Liệt kê thiết bị theo lịch sử, thu hồi từng thiết bị (trả `404` chống IDOR), đổi mật khẩu có OTP + ticket cookie HttpOnly (`__Host-tomato_pwd_ticket`).

### Giai đoạn 2 (M6–M13): Kết nối Xã hội, Nhắn tin E2EE & Gọi Thoại/Video 1-1 (`profile`, `social`, `notifications`, `presence`, `chat`, `calls`)

- **Hồ sơ `@user_id`, Tìm kiếm & Ảnh đại diện (M6):** Chuẩn hóa NFKC + lowercase, chặn từ khóa dành riêng, giữ chỗ handle cũ 14 ngày; tìm kiếm siêu tốc bằng `pg_trgm` + `varchar_pattern_ops` (không tìm theo email); cắt ảnh đại diện (`react-easy-crop`) + pipeline `sharp` (kiểm magic bytes, cấm SVG, giới hạn 25M pixel, xóa EXIF/GPS, nén WebP 512×512); cài đặt múi giờ IANA cá nhân (`/api/v1/users/me/timezone`).
- **Mạng lưới Follow, Tài khoản Riêng tư & Chặn 2 chiều (M7):** Máy trạng thái `none → requested → following` trong 1 transaction đồng bộ bộ đếm; duyệt/từ chối yêu cầu follow, gỡ follower; chặn hai chiều ẩn hoàn toàn trên Search/Profile/Lists/Chat/Calls/Cinema và trả đồng nhất `404 Not Found` (im lặng tuyệt đối).
- **Thông báo Realtime & Trạng thái Hoạt động Đối xứng (M8):** Hạ tầng Realtime `subscribe-only` trên kênh cá nhân `user:{publicId}` (Ably Free ở Production / SSE cục bộ ở Local & CI); Presence lưu Redis `presence:{userId}` với TTL 7 ngày (`604.800s`), nhịp tim 60s, ngưỡng trực tuyến 105s (`105_000ms`), làm tròn mốc thời gian thô và cưỡng chế đối xứng 100% ở Server.
- **Nhắn tin 1-1 Zero-Knowledge E2EE, Mã PIN 6 số, Ảnh HD/Voice & Tương tác M13 (M9–M11, M13):**
  - Mã hóa đầu cuối chuẩn Web Crypto API (`ECDH P-256` + `ECDSA P-256` + `HKDF-SHA256` + `AES-256-GCM` + `AAD`), khóa riêng `extractable: false` trong IndexedDB, Mã an toàn (Safety Number), **Mã PIN 6 số dùng Khóa Đồng bộ (`is_sync_key`)** (`PBKDF2-SHA256 >= 600.000` vòng + `AES-256-GCM`) và khôi phục/đặt lại PIN qua email OTP.
  - Tin nhắn đang chờ (`pending`): Server cưỡng chế chỉ văn bản, tối đa 3 tin, tối đa 5 người lạ mới/ngày, không lộ Đã xem/Hoạt động.
  - Sửa tin nhắn văn bản (tối đa 5 lần) và Thu hồi mọi loại tin nhắn trong **5 phút đầu theo đồng hồ PostgreSQL**; Xóa phía mình (`message_user_deletions`); Xóa đoạn chat phía mình (`cleared_before_seq`); Trả lời trích dẫn (`reply`), thả cảm xúc emoji đơn (`message_reactions`), ghim tin nhắn (`message_pins`), chuyển tiếp (`forward`), ghim/tắt thông báo hội thoại; Trạng thái Đã xem đối xứng.
  - Ảnh HD & Tin nhắn thoại E2EE: Đọc & nén ảnh vào bộ nhớ ngay khi chọn (`readBlobBytesSafely` + fallback `FileReader`, an toàn trên Android Chrome `content://`), mã hóa tệp `AES-256-GCM` + kiểm tra toàn vẹn `SHA-256` phía Client; tải thẳng lên Vercel Blob bằng client upload token; thu hồi tin nhắn tự xóa tệp bản mã trên Storage. Khung `Thông tin đoạn chat` dùng bố cục slide-over gọn gàng trên desktop / toàn khung không lộ nền trên di động với nút thao tác nhanh và Mã an toàn thu gọn.
- **Gọi Thoại & Gọi Video 1-1 WebRTC (M12):**
  - Cuộc gọi P2P mã hóa bắt buộc **DTLS-SRTP**, signaling qua REST API + `RealtimeProvider` (chỉ gọi trong hội thoại `primary`, chặn Block 2 chiều trả `404`, rate limit 5 cuộc/phút + cooldown sau khi bị từ chối).
  - Cấp phát **TURN credential ngắn hạn (TTL ≤ 15 phút)** từ Metered phía Server (fallback êm sang STUN công khai), heartbeat 30s + `pagehide` `keepalive` + auto-sweep 120s chống kẹt `CALL_BUSY`, ngắt cuộc gọi tức thì khi Block giữa cuộc gọi, tự timeout `missed` sau 45s, nâng cấp thoại → video giữa cuộc gọi, tắt đèn camera phần cứng ngay khi tắt cam, và ghi thẻ lịch sử `call_event` nhất quán trên mọi thiết bị.

### Mở rộng Sản phẩm: Song ngữ, Trò chơi, Nhật ký E2EE, Rạp phim, Bảo tàng Khoa học 3D & Mùa lễ hội (`games`, `diary`, `cinema`, `science-museum`, `i18n`, `seasonal`)

- **Song ngữ Tiếng Việt (`vi`, mặc định) / Tiếng Anh (`en`) & Giao diện Sci-Fi Liquid-Glass Sáng/Tối/Hệ thống:** Chuyển ngôn ngữ tức thì không chớp màn hình qua SSR cookie `tomato_locale` (12 namespace dịch đầy đủ trong `src/lib/i18n/messages/{vi,en}/`), dịch mã lỗi backend phía client, font tự lưu trữ cục bộ (`Space Grotesk`, `Be Vietnam Pro`, `JetBrains Mono` qua `@fontsource/*`, chuẩn `font-src 'self'`), hệ thống nút thủy tinh trong suốt (Light) / không gian tối (Dark) với thanh điều hướng nổi gọn trên Header (`MENU` tập trung Tin nhắn, Phòng chiếu chung, Trò chơi, Nhật ký, Bảo tàng Khoa học, Cài đặt, Đăng xuất; nhấn logo để về trang chủ) và chuyển đổi Sáng/Tối/Hệ thống zero-FOUC qua cookie `tomato_ui_prefs` (`/settings/display`).
- **Bảo tàng Khoa học Tomato (`/science_museum`, `/science_museum/human` — `science-museum`):** Phòng trưng bày 3D tương tác **Tiến hóa Loài người** tách khỏi `AppShell` để hiển thị toàn màn hình WebGL với 1 `<Canvas>` bền bỉ (`Three.js` / `R3F v9`, `THREE.AgXToneMapping` đồng bộ Blender 5.3 Cycles `AgX`, `RoomEnvironment` PMREM ngoại tuyến, Selective HDR Bloom bằng `EffectComposer` + `UnrealBloomPass` + `OutputPass`), mở màn **Cosmic Intro 5 chặng ~25 giây** (Thiên hà → Dải Ngân Hà 3D → Hệ Mặt Trời 3D → Mặt Trăng & Trái Đất có vỏ mây 3D → xuyên mây vào đại dương kỷ Cambri), **11 diorama PBR màu sắc chân thực** (bake PBR 1K + `NumPy` ORM + WebP lossless cho data map + nén `EXT_meshopt_compression` giải nén bằng `MeshoptDecoder` tự lưu trữ nội bộ) kèm **34 điểm khám phá** có `hoverTeaser` song ngữ, 11 bầu trời/ánh sáng điện ảnh + môi trường sống `BiomeEnvironment` + chuyển động `DioramaAnimator`, chuyển cảnh **Strata-Weave** (~3.2s) Dual-Slot không nháy placeholder, `TelemetryHUD` không khung tự ẩn khi phóng cận cảnh, **Bản đồ Tiến hóa phân nhánh** (11 trưng bày + 5 nhánh họ hàng), kết màn **Trái Đất về đêm** từ quỹ đạo, âm thanh thiên nhiên 100% Web Audio thủ tục (`0` file audio tĩnh), bản đọc 2D tự động khi thiếu/mất WebGL và hộp thoại Ghi công minh bạch (`credits.json`).
- **Trung tâm Trò chơi (`/games` — `games`):**
  - **Sudoku (`/games/sudoku`):** Bộ sinh/giải Sudoku tích hợp công cụ gợi ý ghi chú tự động (**Auto Note**), lưu tiến trình, kỷ lục cá nhân và bảng xếp hạng có RLS.
  - **Flappy Orbs (`/games/flappy-orbs`):** Đồ họa **PixiJS v8 WebGL2** với custom GLSL shaders (bầu trời, mặt nước, quả cầu), **11 bản đồ/bối cảnh** (`city` → `christmas`), **10 giao diện orb** (`rainbow_prism` → `holiday_ornament`), âm thanh Web Audio sinh theo thủ tục, mô phỏng vật lý tất định **120Hz** kèm **xác thực replay chống gian lận phía Server** và chạy sạch dưới strict CSP (không `'unsafe-eval'`).
- **Nhật ký Riêng tư Zero-Knowledge E2EE (`/diary` — `diary`):** Chia sẻ chung hạ tầng Khóa Đồng bộ/PIN 6 số của người dùng; nén & xóa EXIF ảnh bằng Web Worker + tạo ảnh xem trước ThumbHash phía Client; bản nháp an toàn trong IndexedDB chống mất dữ liệu; tìm kiếm nội bộ phía Client; lịch theo múi giờ người dùng, cho phép chỉnh sửa linh hoạt và hàng đợi outbox xóa blob mồ côi chạy định kỳ mỗi đêm qua `@vercel/schedules`.
- **Rạp phim Xem chung Đồng bộ (`/cinema`, `/cinema/[roomPublicId]` — `cinema`):** Xem YouTube đồng bộ thời gian thực không tốn chi phí hosting video (`sync-engine.ts` + YouTube IFrame API), hàng đợi phát chung & kéo thả sắp xếp, mã mời phòng (xoay mã / tham gia bằng mã), **phòng thoại WebRTC dạng lưới (`VoiceMeshEngine`)**, khung chat trực tiếp + chữ bay Canvas (`danmaku-engine.ts`) + cảm xúc, quyền chủ phòng (mời/đuổi/kết thúc), tự động đẩy người bị chặn khỏi phòng và dọn phòng rảnh/hết hạn mỗi đêm qua `@vercel/schedules`.
- **Cảnh Tàu Giáng sinh 2.5D trên Trang chủ (`/`):** Cảnh tràn toàn màn hình (`fixed inset-0`) tách biệt hoàn toàn dưới `src/components/seasonal/christmas-train/` (Canvas 2D mùa đông + tàu SVG chuyển động + hộp nhạc Web Audio), tắt trong 5 giây bằng `ENABLE_CHRISTMAS_HOME_SCENE = false` tại `src/components/seasonal/config.ts` hoặc gỡ sạch hoàn toàn theo `REMOVE_ME.md`.

---

## 2. Kiến trúc Tổng thể (Modular Monolith — 0đ)

```mermaid
flowchart TD
    Browser["Trình duyệt Web (React 19 + Next.js 16 App Router)<br/>WebCrypto E2EE + WebRTC P2P/Mesh + PixiJS v8 + Three.js/R3F v9 AgX + i18n (vi/en)"]
    Proxy["Next.js Proxy (src/proxy.ts)<br/>CSP Nonce + Permissions-Policy + Security Headers + No-Store Guard"]
    API["REST API v1 (/api/v1/*) & Vercel Schedules (/api/schedules/*)<br/>Node.js Runtime + CSRF 3 lớp + Zod .strict() (jitless) + DTO Allowlist"]
    Services["10 Domain Modules (src/modules/*)<br/>auth | profile | social | notifications | presence | chat | calls | games | diary | cinema"]
    Policy["ReBAC Policy Engine (Deny-by-Default -> 404)<br/>*.policy.ts + core/realtime/policy.ts"]

    PG[("PostgreSQL 16 + RLS (30 bảng, 21 RLS)<br/>Local Docker / Neon Free<br/>(pg_trgm + WITH RLS Context)")]
    Redis[("Redis 7<br/>Local ioredis / Upstash REST<br/>(Rate Limit + Presence + Cooldown + PIN OTP)")]
    Realtime["RealtimeProvider Port<br/>Ably Free WSS (subscribe-only) | Local SSE"]
    Storage["MediaStorageProvider Port<br/>Vercel Blob Free | Local FS"]
    Turn["TurnCredentialProvider Port<br/>Metered Ephemeral (TTL<=15m) -> API Key -> STUN"]
    CinemaMeta["VideoMetadataProvider Port<br/>YouTube oEmbed | Offline Adapter"]
    Email["EmailProvider Port<br/>Mailpit | Gmail SMTP | Brevo"]
    Obs["Pino Redact + Sentry Free<br/>(Lọc sạch PII, E2EE, SDP, TURN keys)"]

    Browser -->|"HTTPS + HttpOnly Cookies + X-CSRF-Token"| Proxy
    Proxy --> API
    API --> Services
    Services --> Policy
    Services -->|"Drizzle ORM + SET LOCAL app.current_user_id"| PG
    Services -->|"Atomic Lua Scripts + TTL"| Redis
    Services -->|"Push to user:{publicId}"| Realtime
    Realtime -.->|"WSS TLS 1.3 (subscribe-only)"| Browser
    Services --> Storage
    Browser -.->|"Upload/Download Ciphertext Blob"| Storage
    Services -->|"Server-to-Server REST (Ẩn toàn bộ key)"| Turn
    Services --> CinemaMeta
    Services --> Email
    API -.->|"Redacted Logs & Alerts"| Obs
```

---

## 3. Luồng Mã hóa Đầu cuối (E2EE) & Mã PIN 6 số Khóa Đồng bộ

```mermaid
sequenceDiagram
    participant A as Thiết bị A (WebCrypto + IndexedDB)
    participant API as Tomato API (/api/v1/e2ee & /conversations)
    participant DB as PostgreSQL (RLS)
    participant RT as RealtimeProvider (Ably / SSE)
    participant B as Thiết bị B (WebCrypto + IndexedDB)

    Note over A: Khóa riêng ECDH/ECDSA P-256 tạo với extractable=false.<br/>Sao lưu Khóa Đồng bộ (is_sync_key) mã hóa bằng PIN 6 số (PBKDF2 >= 600k + AES-256-GCM).<br/>Nhật ký riêng tư (/diary) cũng tái sử dụng Khóa Đồng bộ này phía Client.
    A->>API: GET /api/v1/e2ee/users/:B/keys
    API-->>A: Public Key Bundle của B (ưu tiên Khóa Đồng bộ + thiết bị active)
    A->>A: Sinh Message Key 256-bit -> AES-256-GCM(plaintext, IV, AAD=conv|sender|clientMsgId)<br/>Ký ECDSA P-256 + Key-Wrap cho mọi thiết bị đích & Khóa Đồng bộ của A
    A->>API: POST /api/v1/conversations/:id/messages { ciphertext, cryptoHeader }
    API->>DB: withRlsContext(A) -> INSERT messages (Server KHÔNG thể giải mã)
    API->>RT: publish user:{B} -> chat.message.created (chỉ metadata, 0% ciphertext)
    RT-->>B: chat.message.created
    B->>API: GET /api/v1/conversations/:id/messages?afterSeq=...
    API-->>B: { ciphertext, cryptoHeader }
    B->>B: Xác minh chữ ký ECDSA -> Unwrap Message Key -> Giải mã AES-256-GCM trong RAM
```

---

## 4. Luồng Gọi Thoại/Video 1-1 (WebRTC P2P & Signaling Chống BOLA)

```mermaid
sequenceDiagram
    participant A as Người gọi (Browser A)
    participant API as Tomato API (/api/v1/calls/*)
    participant DB as PostgreSQL (call_sessions + messages + RLS)
    participant TURN as Metered TURN (Server-only)
    participant RT as RealtimeProvider (Ably / SSE)
    participant B as Người nhận (Browser B)

    A->>A: Xin quyền micro/camera (getUserMedia)
    A->>API: POST /api/v1/calls { conversationPublicId, callType }
    API->>DB: ReBAC (Block/Stranger->404, Pending->403) + Auto-sweep (45s/120s) + Busy check
    API->>DB: INSERT call_sessions(status='ringing')
    API->>RT: publish user:{B} -> call.incoming
    RT-->>B: Hiển thị Hộp thoại Cuộc gọi đến toàn cục (z-[70])

    par Lấy ICE/TURN ngắn hạn (ẩn toàn bộ key Metered ở Server)
        A->>API: POST /api/v1/calls/ice-servers
        API->>TURN: Tạo ephemeral credential (TTL <= 900s) -> fallback API Key -> STUN
        API-->>A: 200 { iceServers, ttlSeconds } (Cache-Control: no-store)
    and
        B->>B: Bấm "Trả lời" -> getUserMedia()
        B->>API: POST /api/v1/calls/ice-servers
        API-->>B: 200 { iceServers, ttlSeconds }
    end

    B->>API: POST /api/v1/calls/:id/action { action: "accept" }
    API->>DB: UPDATE status='connected', connected_at=NOW(), last_heartbeat_at=NOW()
    API->>RT: publish call.accepted -> A & B
    A<<->>API: POST /api/v1/calls/:id/signal (offer / answer / ice-candidate, SDP <= 32KB)
    API->>RT: Chuyển tiếp call.signal (chỉ caller/callee & không Block)
    RT-->>B: Xả hàng đợi Offer/ICE đã đệm -> Thiết lập kênh P2P DTLS-SRTP

    Note over A,B: Duy trì heartbeat mỗi 30s + keepalive end khi pagehide.<br/>Nếu A chặn B giữa cuộc gọi -> DB kết thúc ngay và phát call.ended trung tính cho cả 2 phía.
```

---

## 5. Bảng Quyết định Công nghệ (0đ Trọn Đời)

| Lớp                       | Công nghệ lựa chọn                                                                                                                                                                                                                                    | Lý do chọn & Trade-off (0đ trọn đời)                                                                                                                                                                                                                                                                                                                                                              |
| :------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Framework & Hosting**   | Next.js 16 (`16.4.6`), React 19 (`19.3.1`), TypeScript 6 `strict` trên **Vercel Hobby (`sin1`)**                                                                                                                                                      | HTTPS miễn phí tại Singapore, CI preview tự động. Toàn bộ API cần native/socket dùng `runtime = 'nodejs'`.                                                                                                                                                                                                                                                                                        |
| **Database & ORM**        | PostgreSQL 16 (**Neon Free**) + **Drizzle ORM (`0.45.4`)** + **RLS**                                                                                                                                                                                  | ACID Transaction, `pg_trgm`, `FOR UPDATE`, `pg_advisory_xact_lock`, và Row-Level Security trên 21/30 bảng làm lớp phòng thủ thứ hai độc lập với mã ứng dụng.                                                                                                                                                                                                                                      |
| **Cache & Anti-Abuse**    | Redis (**Upstash Free** REST / Local `ioredis`)                                                                                                                                                                                                       | HTTP REST không tốn kết nối TCP trên Serverless; chạy chung Lua script Rate Limit nguyên tử, Presence TTL, Call Cooldown và PIN Reset OTP.                                                                                                                                                                                                                                                        |
| **Realtime WSS**          | **Ably Free Tier** (6M tin/tháng, 200 kết nối) qua `RealtimeProvider`                                                                                                                                                                                 | Server cấp Token Request 15 phút chỉ có quyền `subscribe` trên `user:{publicId}`. Local/CI dùng `InMemoryRealtimeAdapter` + SSE hoàn toàn offline.                                                                                                                                                                                                                                                |
| **Media & Avatar**        | **Vercel Blob Hobby Free** + `sharp` + `LocalFsStorageAdapter`                                                                                                                                                                                        | Avatar re-encode WebP xóa EXIF; Ảnh HD/Voice chat & ảnh Nhật ký mã hóa `AES-256-GCM` phía Client trước khi upload bằng client upload token.                                                                                                                                                                                                                                                       |
| **E2EE & WebRTC**         | **Web Crypto API** (`ECDH/ECDSA P-256` + `AES-256-GCM`) & **RTCPeerConnection** (`DTLS-SRTP`) + **Metered TURN Free** (20GB/tháng)                                                                                                                    | Chuẩn mật mã gốc trình duyệt, khóa `extractable: false` trong IndexedDB; phục vụ cả Nhắn tin, Nhật ký, Gọi 1-1 và Thoại nhóm Cinema; fallback STUN công khai khi dev/CI.                                                                                                                                                                                                                          |
| **Graphics, UI & Lịch**   | **PixiJS v8 WebGL2** (`pixi.js/unsafe-eval`), **Three.js / R3F v9** (`AgXToneMapping` + Selective Bloom + `MeshoptDecoder` nội bộ), Tailwind CSS v4 (OKLCH + Liquid-Glass HUD), `@fontsource/*`, SSR Cookie i18n (`vi`/`en`), **`@vercel/schedules`** | Flappy Orbs chạy WebGL2 shader mượt dưới strict CSP không `'unsafe-eval'`; Bảo tàng Khoa học 3D dùng 11 diorama PBR nén Meshopt/WebP (Blender 5.3 + `NumPy` ORM) và âm thanh Web Audio thủ tục 0 CDN ngoài; font tự lưu trữ offline (`Space Grotesk` / `Be Vietnam Pro` / `JetBrains Mono`, chuẩn `font-src 'self'`); tác vụ dọn dẹp Nhật ký & Cinema chạy định kỳ miễn phí qua Vercel Schedules. |
| **Email, Bot & Giám sát** | Gmail SMTP / Brevo Free, Cloudflare Turnstile, Pino Redact + Sentry Free                                                                                                                                                                              | Gửi email thật không cần domain riêng; lọc sạch PII, token, E2EE, SDP và khóa TURN trước khi log/gửi cảnh báo.                                                                                                                                                                                                                                                                                    |

---

## 6. Danh sách Cơ chế Bảo mật đã Triển khai

1. **Chống BOLA / IDOR 2 lớp (OWASP API1):** Policy ReBAC tập trung (`auth`, `profile`, `social`, `notification`, `presence`, `chat`, `call`, `games`, `diary`, `cinema`, `realtime`) trả `404 Not Found` đồng nhất + **PostgreSQL Row-Level Security (RLS)** kích hoạt trên **21 bảng** (E2EE Chat, Attachments, Interactions, Calls, Sudoku, Flappy Orbs, Diary, Cinema — đã kiểm chứng bằng role `NOBYPASSRLS`).
2. **Không lộ khóa nội bộ (`UUIDv7`):** Mọi khóa chính là UUIDv7; toàn bộ API/URL/JWT/Realtime chỉ chấp nhận và trả về `public_id` (UUIDv4) hoặc `@handle`.
3. **Zero-Knowledge E2EE & Mã PIN 6 số:** Server không bao giờ nhìn thấy plaintext tin nhắn, nội dung/ảnh nhật ký, khóa riêng, mã PIN hay `fileKey`/`fileIv`.
4. **Cưỡng chế luật nghiệp vụ & Chống gian lận 100% ở Server:** Giới hạn 5 phút sửa/thu hồi tin nhắn theo đồng hồ PostgreSQL `NOW()`, giới hạn 3 tin nhắn chờ & 5 người lạ/ngày, đối xứng Active Status & Read Receipts, cấm gọi trong `pending`, ngắt cuộc gọi & đuổi khỏi phòng Cinema tức thì khi Block, timeout 45s & auto-sweep 120s, và xác thực mô phỏng replay 120Hz phía Server cho Flappy Orbs.
5. **Chống CSRF 3 lớp & Cookie `__Host-`:** `SameSite=Lax` + `Origin`/`Sec-Fetch-Site` + Double-Submit `X-CSRF-Token` (`timingSafeEqual`).
6. **Strict CSP & Bộ kiểm tra Tĩnh (Static Guards):** Không `'unsafe-eval'` trên Production; chỉ mở `'wasm-unsafe-eval'` + `connect-src blob:` độc quyền theo tuyến `/science_museum/**` (điều hướng toàn trang qua ranh giới CSP) cho `MeshoptDecoder` nội bộ & texture GLB; `zod-jitless-csp-guard` bắt buộc `zod-config` trước mọi `zod`; `pixi-csp-runtime-guard` cô lập `pixi.js/unsafe-eval` trong `pixi-runtime.ts`; `three-csp-runtime-guard` cô lập hoàn toàn Three.js/R3F/Meshopt/Postprocessing trong `science-museum`; React `#441` client-boundary guard; `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`, `X-Frame-Options: DENY`, `HSTS`, `worker-src 'self' blob:`, và `Cache-Control: no-store`.
7. **Redaction Đa tầng & Chống rò rỉ bí mật:** Pino `redact`, Sentry `beforeSend`/`beforeBreadcrumb`, Audit Log sanitizer lọc sạch mật khẩu, JWT, cookie, khóa E2EE, SDP, ICE candidate, `METERED_SECRET_KEY`, `METERED_TURN_API_KEY`; CI quét toàn lịch sử Git bằng `gitleaks` và ghim toàn bộ GitHub Actions theo commit SHA 40 ký tự.

---

## 7. Chạy Local trong 3 Bước

**Yêu cầu:** Node.js `>= 24.0.0`, npm và Docker Desktop.

```bash
# Bước 1: Cài đặt phụ thuộc & tạo file môi trường cục bộ
npm install
cp .env.example .env.local   # PowerShell: Copy-Item .env.example .env.local

# Bước 2: Khởi động PostgreSQL 16, Redis 7, Mailpit & chạy toàn bộ migration (0000 -> 0016)
docker compose up -d
npm run db:migrate

# Bước 3: Khởi động ứng dụng (chạy mượt 100% offline không cần Ably/Blob/Metered key)
npm run dev
```

- Ứng dụng TOMATO: `http://localhost:3000`
- Kiểm tra sức khỏe hạ tầng: `http://localhost:3000/api/health`
- Hộp thư Mailpit cục bộ: `http://localhost:8025`

---

## 8. Danh sách Biến Môi trường (Bao gồm Ably, Vercel Blob & Metered TURN)

Mọi biến môi trường được kiểm tra **fail-fast bằng Zod** tại `src/core/config/env.ts` (mẫu đầy đủ tại `.env.example`). Sinh bí mật 256-bit:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

| Biến môi trường                                                                             | Bắt buộc             | Mô tả & Lưu ý bảo mật                                                                                                                         |
| :------------------------------------------------------------------------------------------ | :------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`, `APP_URL`, `ALLOWED_ORIGINS`, `LOG_LEVEL`                                       | `APP_URL` bắt buộc   | Production bắt buộc `APP_URL=https://...` cho cookie `__Host-` và HSTS.                                                                       |
| `DATABASE_URL`, `DB_POOL_MAX`                                                               | `DATABASE_URL`       | PostgreSQL 16 (Prod dùng Neon Pooled `?sslmode=require`, `DB_POOL_MAX=5`).                                                                    |
| `REDIS_PROVIDER`, `REDIS_URL` / `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN`       | Có                   | `local` (Docker TCP) hoặc `upstash` (Production HTTP REST).                                                                                   |
| `JWT_SECRET`, `OTP_SECRET`, `CURRENT_PEPPER_VERSION`, `PASSWORD_PEPPER_SECRETS`             | Có (Secret)          | Độc lập, mỗi secret ≥ 32 ký tự (256-bit), tuyệt đối không dùng chung.                                                                         |
| `EMAIL_PROVIDER`, `EMAIL_FROM`, `SMTP_*` / `BREVO_API_KEY`                                  | Có                   | `mailpit` (chỉ dev/test) \| `gmail` (App Password 16 ký tự) \| `brevo` \| `smtp`.                                                             |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`                                    | Có                   | Cloudflare Turnstile (tự động chặn dummy key trên Production).                                                                                |
| `STORAGE_PROVIDER`, `LOCAL_STORAGE_DIR`, `BLOB_READ_WRITE_TOKEN`                            | Prod dùng Blob       | Tự chọn `vercel_blob` khi có `BLOB_READ_WRITE_TOKEN`, mặc định `local` khi dev/CI.                                                            |
| `REALTIME_PROVIDER`, `ABLY_API_KEY`                                                         | Prod dùng Ably       | **Server-only** (không dùng `NEXT_PUBLIC_`). Tự chọn `local` SSE khi dev/test.                                                                |
| `METERED_DOMAIN`                                                                            | Tùy chọn (Prod)      | **Server-only** — hostname workspace Metered (ví dụ `tomato-social.metered.live`, không kèm `https://`).                                      |
| `METERED_SECRET_KEY`                                                                        | Tùy chọn (Ưu tiên 1) | **Server-only** — khóa bí mật cấp workspace để Server tạo ephemeral TURN credential ngắn hạn (TTL ≤ 15 phút).                                 |
| `METERED_TURN_API_KEY`                                                                      | Tùy chọn (Ưu tiên 2) | **Server-only** — khóa TURN API dự phòng khi không cấu hình `METERED_SECRET_KEY`. Bỏ trống cả 3 biến sẽ tự fallback sạch sang STUN công khai. |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | Khuyến nghị Prod     | Tự tắt nếu để trống ở local.                                                                                                                  |
| `CRON_SECRET`                                                                               | Tùy chọn (Local)     | Chỉ dùng để kiểm thử thủ công `/api/schedules/*` ngoài môi trường Vercel (`Authorization: Bearer <CRON_SECRET>`, ≥ 16 ký tự).                 |

---

## 9. Kiểm thử Tự động, Ma trận BOLA & CI/CD

```bash
npm run db:migrate        # Chạy toàn bộ Drizzle migrations (0000 -> 0016)
npm run lint              # ESLint (Next Core Web Vitals + TypeScript strict)
npm run format:check      # Prettier
npm run typecheck         # TypeScript 6 strict (noEmit)
npm run test              # 84 bộ Unit + Security Tests / 509 tests (không cần Docker)
npm run museum:validate   # Kiểm định GLB (<= 6 MB, <= 120k tris, <= 48 prims), poster <= 220 KB & 100% credits.json
npm run test:integration  # 21 bộ Integration + PostgreSQL RLS (NOBYPASSRLS) Tests trên Postgres + Redis thật
npm run build             # Kiểm tra đóng gói Production Next.js (không cần .env.local)
```

- **105 bộ kiểm thử Vitest / 571 test cases (61 Unit · 23 Security · 21 Integration):** Bao phủ toàn bộ 5 nhân vật BOLA `{User A, User B, User C bị chặn, User D người lạ/ngoài cuộc, Anon}` trên Profile, Search, Social, Notifications, Realtime, Presence, Chat/Media/Interactions, Calls, Sudoku, Flappy Orbs, Diary và Cinema; 14 bộ kiểm thử Bảo tàng Khoa học 3D (bao gồm cổng Release Gate kiểm tra 11/11 GLB & poster, WCAG 2.1 AA, 0% từ cấm kỹ thuật, 0 file âm thanh tĩnh, 100% `credits.json`); kèm các bộ kiểm thử RLS thực tế dưới role `NOBYPASSRLS` và các guard tĩnh CSP/Zod/PixiJS/Three.js/React `#441`.
- **Pipeline GitHub Actions (`.github/workflows/ci.yml`):** Ghim 100% action theo **commit SHA 40 ký tự**, dùng `npm ci`, dựng service container `postgres:16-alpine` + `redis:7-alpine` + `mailpit`, chạy toàn bộ `lint` → `format:check` → `typecheck` → `test` → `db:migrate` → `test:integration` → `build`, cùng job bảo mật độc lập `npm audit --audit-level=high` và `gitleaks` (kiểm tra SHA-256).

---

## 10. Triển khai Production (0đ Trọn Đời)

1. **Neon PostgreSQL Free (Singapore):** Tạo database, bật pooled connection (`DATABASE_URL`), chạy `npm run db:migrate` (Direct connection cho DDL).
2. **Upstash Redis Free (Singapore):** Tạo Redis database, điền `REDIS_PROVIDER=upstash`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.
3. **Ably Free Tier:** Tạo App mới, lấy Root/Publish+Subscribe API key gán vào biến Server `ABLY_API_KEY` (tuyệt đối không có `NEXT_PUBLIC_`).
4. **Vercel Blob Hobby Free:** Gắn Blob Store vào dự án Vercel để tự động bơm `BLOB_READ_WRITE_TOKEN`.
5. **Vercel Schedules (`vercel.json`):** Tự động đăng ký 2 lịch chạy định kỳ trên vùng `sin1`: `diary-cleanup` (`0 3 * * *` UTC) và `cinema-cleanup` (`0 4 * * *` UTC).
6. **Metered TURN Free (20GB/tháng, không cần thẻ):** Đăng ký tại [metered.ca](https://www.metered.ca), cấu hình 3 biến Server `METERED_DOMAIN`, `METERED_SECRET_KEY`, `METERED_TURN_API_KEY` trên Vercel Project Settings.
7. **Cloudflare Turnstile + Email (Gmail App Password / Brevo) + Sentry Free:** Xem thêm hướng dẫn triển khai chi tiết tại [`docs/phase1/04-production-deployment-guide.md`](docs/phase1/04-production-deployment-guide.md) và bản tổng hợp kỹ thuật đầy đủ tại [`docs/HANDOVER.md`](docs/HANDOVER.md).
