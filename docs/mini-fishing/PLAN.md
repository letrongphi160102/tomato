# Kế hoạch triển khai Mini Fishing (`PLAN.md`)

> **Trạng thái:** **HOÀN TẤT Giai đoạn 5 (Vòng 1 — Đoạn bờ mẫu Cozy Anime & Sửa mục 7, 9, 10; chờ chủ dự án duyệt trước khi áp dụng toàn cảnh ở Vòng 2)** *(31/12/2026 — Đã cập nhật đồng bộ đặc tả bỏ bàn tay/giữ máy câu, xây đoạn bờ mẫu đất thấp + 1 lũy tre lá mảnh + 1 cây tán rộng có thân/cành/rễ + 2 lớp rặng cây xa Canvas + billboard mức Thấp + phao 1,5× + giảm méo bóng lau sậy + bỏ đường sáng bờ xa + lau sậy thưa 1/3 + icon mồi 24px; full CI 77/77 file · 428/428 test xanh, build `VERCEL_ENV=preview` OK, bundle `304,9 KB gzip`, `leakedInRoot: []`, dev `53/55/55` DC & `24k/30k/33k` tam giác)*. Xem chi tiết tại `docs/mini-fishing/HANDOVER.md`.  
> **Cập nhật lần cuối:** 2026-12-31  
> **Nhánh triển khai:** `feature/mini-fishing` (định kỳ merge `main` vào)  
> **Đường dẫn:** `/games/mini-fishing`  
> **Nguồn sự thật:** `docs/mini-fishing/00-mo-ta-goc.md`, quyết định của chủ dự án trong hội thoại, và bộ đặc tả `01`–`06`.  
> **Nguyên tắc bất biến:** Tuân thủ tuyệt đối luật **R1–R7** (`README.md` mục 5) và các quy chuẩn bảo mật/kiểm thử của Tomato (`AGENTS.md`, `tests/security/*`, `tests/unit/i18n.test.ts`).

---

## 1. Các quyết định đã chốt

### 1.1. Quyết định sản phẩm & kỹ thuật (`[CẦN CHỐT]` Q1–Q9)

| Mã | Chủ đề | Quyết định | Ghi chú thực tế từ codebase |
|---|---|---|---|
| **Q1** | Ai được chơi? | Chỉ người đã đăng nhập Tomato (`PR-40`, `PR-41`). | Dùng `resolveServerAuthState()` + `SilentSessionGate` + redirect `/login?next=%2Fgames%2Fmini-fishing` (luồng `/login` đã hỗ trợ sẵn `?next=`). |
| **Q2** | Toàn màn hình hay giữ header? | **Toàn màn hình — Đã chốt `2b-fullscreen`** (giữ trong `(dashboard)` + ẩn `AppTopBar`/padding/`FloatingMessagesLauncher` qua `AppShellChrome`). | Kiểm chứng code cho thấy rời `(dashboard)` (2a) làm unmount `CallProvider` (`src/components/calls/call-provider.tsx#L730-L742`) → ngắt âm thầm cuộc gọi đang mở. Phương án `2b-fullscreen` cho toàn màn hình `100dvh` thật sự, giữ nguyên cuộc gọi, giữ đúng VI/EN và quay về `/games` không cần reconnect. |
| **Q3** | Lối vào game | Giai đoạn 0–3: ẩn lối vào, mở qua URL trực tiếp (**B11**). Giai đoạn 4 (sau khi duyệt): thêm 1 card song ngữ **"Mini Fishing"** vào trang `/games` (`GamesHubView`), **không đụng `[☰ MENU]`**. | Tránh phá thứ tự menu bị khóa bởi `tests/unit/ui-layout-and-notification-cache.test.ts`. |
| **Q4** | Lưu nhật kí đi câu | **IndexedDB trên thiết bị** (`tomato-mini-fishing`, v1), tách theo `userKey = authState.user.public_id` (UUIDv4, không dùng UUIDv7), **không thêm API/DB** (`TK-33`). | Tạo `catchId` (`crypto.randomUUID()`) đúng lúc chuyển `HOOKED → SHOWING` và lưu bằng `store.put()` để bảo đảm ghi đúng 1 lần (idempotent). |
| **Q5** | Khi cá thoát | Phao bật nổi lại (0,5 s), dây giữ nguyên dưới nước, chờ tiếp ở tick kế, **không mất mồi, không thông báo** (đúng R3/R4). | — |
| **Q6** | Xác suất & cửa sổ cắn | Giữ **`0,5%/giây`** (TB 3 phút 20 giây) và cửa sổ **`4–6 giây`** trong `config/balance.ts`, đánh giá lại sau khi chơi thử thực tế. | Không pity timer (`GP-12`), RNG truyền vào được để test tất định (`GP-13`). |
| **Q7** | Định hướng điện thoại | **Màn hình dọc trước**, desktop/tablet tự thích ứng. | Kèm B13 nhắc xoay dọc & tạm dừng khi điện thoại xoay ngang. |
| **Q8** | Nguồn model 3D | **100% dựng bằng code**, chỉ bổ sung asset **CC0** (tải về repo, không hotlink). | Không dùng WASM decoder (Draco/KTX2/meshopt) → giữ nguyên CSP production chặt của Tomato. Nếu sau này cần GLB nén sẽ hỏi lại trước khi chạm CSP. |
| **Q9** | Thời điểm lên production | **Sau khi hoàn tất và duyệt Giai đoạn 4**. Toàn bộ GĐ 0–4 phát triển trên `feature/mini-fishing` và duyệt qua Preview. | Không tự đẩy `main`, không sửa biến môi trường/cấu hình Vercel. |

### 1.2. Duyệt danh sách đề xuất `[BỔ SUNG]` (B1–B13)

**Giữ trọn toàn bộ 13/13 đề xuất (không bỏ mục nào):**

- **Giữ:** B1 (tạm dừng khi ẩn tab/khóa màn hình), B2 (Screen Wake Lock khi đang câu), B3 (tách nhật kí theo `public_id`), B4 (theo ngôn ngữ VI/EN của Tomato), B5 (phao dạ quang ban đêm), B6 (*đã điều chỉnh theo yêu cầu chủ dự án tại GĐ 1:* giữ nguyên bối cảnh hồ quê Việt Nam — tre, lau sậy, hoa súng, núi xa — nhưng **bỏ hoàn toàn bàn tay/tay áo**, dùng **cần câu tre/gỗ có máy câu tròn cổ điển, 5 khoen dẫn dây kim loại, đầu cần ruby & dây luồn liên tục qua khoen**), B7 (chuyển buổi mượt 10 phút), B8 (bật/tắt âm thanh trong Cài đặt), B9 (tham số debug chỉ bật ở dev & Preview, vô hiệu ở Production), B10 (phím Space/Enter trên desktop), B11 (ẩn lối vào đến khi duyệt GĐ 4), B12 (cá nặng làm cần cong hơn), B13 (điện thoại xoay ngang thì nhắc xoay dọc & tạm dừng).
- **Bỏ:** *Không có.*

### 1.3. Các quyết định kỹ thuật bổ sung đã chốt

- **Âm thanh (`C1`):**
  - **8 SFX** (`ui_tap`, `cast`, `float_plop`, `bite`, `line_tension`, `retrieve`, `fish_out`, `fish_flap`): **Web Audio API tổng hợp theo thủ tục** (0 KB tải mạng, 100% offline, không lo giấy phép, đồng bộ chặt animation).
  - **5 âm nền** (`amb_water`, `amb_dawn`, `amb_day`, `amb_dusk`, `amb_night`): Giai đoạn 1–3 dùng **âm nền tổng hợp tạm**; Giai đoạn 4 thay bằng **bản thu CC0 thật** (từ nguồn không cần login như Wikimedia Commons / OpenGameArt, hoặc gửi link CC0 để chủ dự án tải). `audioManager` tách interface `AudioTrackSource` để chuyển đổi giữa nguồn tổng hợp và file MP3/AAC chỉ bằng thay đổi manifest cấu hình, không sửa logic game.
- **Font (`C2`):** Thêm `@fontsource/baloo-2@6.0.1` chỉ **1 độ đậm `700`** gồm 2 subset `latin-700.css` + `vietnamese-700.css`, **chỉ import trong chunk game** (không nhập ở `RootLayout`), tải xong ngay trong màn tải (`document.fonts.load('700 16px "Baloo 2"')`). Nội dung dùng `Be Vietnam Pro` sẵn có của Tomato.
- **Kiểm thử & Harness (`C3–C4`):**
  - Chưa cài Playwright. Dùng **Vitest** (`tests/unit/mini-fishing-*.test.ts`) + **trình duyệt điều khiển trực tiếp** để chụp 390×844, 360×800, 1440×900 và kiểm chứng cuối mỗi giai đoạn 4 luồng: (1) thả → cắn → kéo → có trong nhật kí; (2) thu sớm; (3) cá thoát; (4) tải lại trang nhật kí vẫn còn.
  - Dùng song song:
    1. **Route harness dev-only** (`/dev/mini-fishing-harness`): chỉ chạy khi `process.env.NODE_ENV === 'development'` (trả `notFound()` 404 ở cả Vercel Preview lẫn Production, có unit test khóa cứng) để soi nhanh cảnh 3D và `mf_gallery=1`.
    2. **Luồng đăng nhập thật** qua Docker local + tài khoản test đặt trong `.env.local` (gitignored) với 2 biến:
       - `MF_TEST_EMAIL` — email tài khoản test local (đã xác minh)
       - `MF_TEST_PASSWORD` — mật khẩu tài khoản test local (12–128 ký tự, không dấu tiếng Việt / `đ`)
- **Phản chiếu & bóng phao (`D`):** Dùng planar reflection nửa độ phân giải tự viết cho mức **Cao**, reflection map dựng sẵn cho **Trung bình**, gradient + nhiễu cho **Thấp**; **cả 3 mức đồ họa đều có bóng phản chiếu phao** (thật ở mức Cao, giả theo thời gian thực trong water shader ở mức Trung bình & Thấp).
- **Nút quay về & cờ debug (`D`):**
  - Nút quay về đưa về `/games`, dùng cùng nhãn với Sudoku và Flappy Orbs (`Trò chơi` / `Games`).
  - `allowDebug = process.env.NODE_ENV !== 'production' || process.env.VERCEL_ENV === 'preview'` tính trên Server Component và truyền qua prop (Production luôn `false`, không thêm env var mới).
- **Thư mục `skills/` (`C5`):** Đã đối chiếu SHA-256 — **448/448 file trong `skills/` trùng khớp từng byte với `.agents/skills/`** (0 file khác, 0 file chỉ có ở `skills/`, `.agents/skills/` còn có thêm 304 file mới hơn). Kế hoạch **không xóa và không sửa `.gitignore`/ESLint/Prettier**; chủ dự án tự dọn `skills/`.
- **Kiểm chứng đăng nhập Vercel Preview (`E` — Đã chốt phương án `E1`):**
  - **Phát hiện từ code:** Cookie `__Host-tomato_*` hoạt động tốt trên HTTPS Preview, nhưng `POST /api/v1/auth/login` và mọi `POST` sẽ trả `403 CSRF_VALIDATION_FAILED (ORIGIN_MISMATCH)` trên Preview nếu `ALLOWED_ORIGINS` không chứa URL nhánh Preview.
  - **Đã triển khai `E1`:** Trong `src/core/config/env.ts`, *duy nhất khi `process.env.VERCEL_ENV === 'preview'`*, tự động chuẩn hóa & bổ sung `https://${VERCEL_BRANCH_URL}` và `https://${VERCEL_URL}` vào `ALLOWED_ORIGINS` (kèm unit test trong `tests/unit/env.test.ts` khẳng định Production không đổi 1 byte nào và hostname sai định dạng bị bỏ qua). *(Lưu ý: cần push nhánh lên GitHub để nghiệm thu thực tế trên link Vercel Preview.)*

---

## 2. Kiến trúc, cây thư mục & danh sách file

### 2.1. Phân tầng kiến trúc (`TK-03`, `TK-10`–`TK-13`)

```text
Next.js Route (Server Component: auth, userKey=public_id, locale, allowDebug)
  └─ MiniFishingClientLoader ('use client': dynamic(..., { ssr: false }))
       └─ <MiniFishingGame userKey locale allowDebug />
            ├─ config/   (balance, species, baits, palettes, quality, audio — 100% thông số ở đây)
            ├─ core/     (pure TS: stateMachine, bite, catch, timeOfDay, rng, dateKey, debugParams)
            │             ↳ 0 import React / Three / DOM; tất định theo (state, event | dt, rng)
            ├─ store/    (Zustand store: cầu nối sự kiện; R3F đọc getState() trong useFrame)
            ├─ data/     (diaryRepo trên idb + RAM fallback; settingsStorage bọc try/catch)
            ├─ audio/    (audioManager: SynthAudioBackend + FileAudioBackend, crossfade 3s)
            ├─ scene/    (R3F v9 Canvas + NeutralToneMapping + 6 lớp cảnh + planar reflection + mf_gallery)
            └─ ui/       (IdleHud, PullButton bất biến DOM, BaitPicker, DiaryPanel, SettingsPanel,
                          LoadingScreen, ErrorFallback, RotateOverlay, DebugHud)
```

**Tuân thủ bắt buộc các guard tĩnh của Tomato:**
1. **0 lệnh `console.*`** trong toàn bộ `src/` (`tests/security/m5-brute-force-and-monitoring.test.ts`). Mọi lỗi thực tế gửi qua `Sentry.captureException(..., { tags: { game: 'mini-fishing' } })`.
2. **Không export hàm chữ thường (`export function foo`) từ bất kỳ file `'use client'` nào** (`tests/security/m6-product-upgrade-security.test.ts` — guard chống React `#441`). Mọi helper thuần nằm trong file `.ts` không có `'use client'`.
3. **0% từ kỹ thuật** (`WebGL`, `WebGL2`, `Shader`, `FPS`, `GPU`, `DPR`, `IndexedDB`...) trong mọi giá trị chuỗi của `src/lib/i18n/messages/{vi,en}/` (`tests/unit/i18n.test.ts`).
4. Không dùng `zod` bên trong `src/games/mini-fishing/` (dùng type guard TypeScript thuần — không kéo runtime Zod vào chunk game).
5. Không dùng `dangerouslySetInnerHTML`, không dùng inline `<style>` không có nonce (`style-src-elem` production khóa chặt).

### 2.2. Cây thư mục file tạo mới

```text
src/app/(dashboard)/games/mini-fishing/
  page.tsx                              # Server Component: resolveServerAuthState(), truyền userKey/locale/allowDebug
  mini-fishing-client-loader.tsx        # 'use client': next/dynamic(..., { ssr: false }) + LoadingScreen

src/app/dev/mini-fishing-harness/
  page.tsx                              # Dev-only harness: NODE_ENV !== 'development' -> notFound() (404)
  harness-gate.ts                       # Helper thuần để unit test khóa cứng 404 ở Preview & Production

src/components/layout/
  app-shell-chrome.tsx                  # 'use client': ẩn AppTopBar & padding khi pathname === '/games/mini-fishing'

src/games/mini-fishing/
  index.tsx                             # Entry ('use client'): <MiniFishingGame userKey locale allowDebug />
                                        # + import '@fontsource/baloo-2/{latin,vietnamese}-700.css'
  mini-fishing.css                      # Scoped CSS: 100dvh, safe-area, touch-action: none, overscroll-behavior: none
  config/
    balance.ts                          # BALANCE (biteCheckIntervalS, baseBiteChance, biteWindowS, timingS, ...)
    baits.ts                            # 4 mồi (trun_dat, cam, tep, bap)
    species.ts                          # 10 loài sinh vật nước ngọt Việt Nam (FishPreset, trọng số, cân nặng, giờ)
    palettes.ts                         # Bảng màu & ánh sáng 4 buổi (dawn, day, dusk, night)
    quality.ts                          # 3 preset (low, medium, high) + heuristic đoán mức ban đầu cho 'auto'
    audio.ts                            # Manifest 13 track (8 SFX synth + 5 ambient synth/file switchable)
  core/
    types.ts                            # FishingPhase, FishingState, FishingEvent, CatchDraft, DebugOverrides
    rng.ts                              # Mulberry32 seeded PRNG + crypto/Math.random default adapter
    timeOfDay.ts                        # Xác định PeriodId + hệ số nội suy chuyển buổi 10 phút đầu
    dateKey.ts                          # 'YYYY-MM-DD' theo giờ địa phương (DT-01) + format cân nặng theo locale
    bite.ts                             # Bộ tích lũy 1s (độc lập FPS), xác suất cắn, chọn cửa sổ 4–6s
    catch.ts                            # Chọn loài theo trọng số (mồi × buổi), cân nặng lệch nhỏ, làm tròn 5g/10g, chiều dài L
    stateMachine.ts                     # Pure reducer (state, event | tick(dt), ctx) -> { state, effects }
    debugParams.ts                      # Parse mf_time/mf_bite/mf_seed/mf_species/mf_debug/mf_gallery (bị khóa khi !allowDebug)
    waterWave.ts                        # Hàm sampleWaterHeight(x, z, t) dùng chung giữa CPU (phao) và hằng số GLSL
  store/
    fishingStore.ts                     # Zustand store (state máy trạng thái, settings, diary status, quality tier, paused)
  data/
    diaryRepo.ts                        # Lớp truy cập IndexedDB ('tomato-mini-fishing', v1, put idempotent) + RAM fallback
    settingsStorage.ts                  # localStorage 'tomato.miniFishing.settings' bọc try/catch
  audio/
    audioTypes.ts                       # Interface AudioBackend, SoundId, AmbientId
    synthBackend.ts                     # Web Audio API tổng hợp 8 SFX + 5 âm nền tạm
    fileBackend.ts                      # Bộ phát file MP3/AAC crossfade vòng lặp mượt (GĐ 4)
    audioManager.ts                     # Điều phối unlock-on-tap, mute, pause-on-hidden, crossfade 3s theo buổi
  scene/
    FishingCanvas.tsx                   # R3F <Canvas> (NeutralToneMapping, DPR, PerformanceMonitor, context-lost)
    SceneController.tsx                 # useFrame loop: dt clamp <= 0.25s, gọi store.tick, kích hiệu ứng/âm thanh
    CameraRig.tsx                       # Camera góc nhìn thứ nhất cố định, FOV thích ứng dọc/ngang, rung <= 0.3°
    LightingAndSky.tsx                  # Skydome shader, mặt trời/trăng, mây mềm, sao, Directional + Hemisphere + Fog
    MountainsAndShore.tsx               # 3 lớp núi khí quyển, bờ cong tự nhiên, InstancedMesh tre/lau/cỏ, hoa súng
    WaterSurface.tsx                    # Water shader (Fresnel, 2 lớp nhiễu, gợn sóng, bóng phao 3 mức) + planar reflection (Cao)
    PlanarReflectionPass.ts             # Helper thuần quản lý WebGLRenderTarget nửa độ phân giải & camera phản chiếu
    HandAndRod.tsx                      # Tay phải (tay áo + găng hở ngón) & cần tay VN cong theo tham số bend trong camera space
    FishingLine.tsx                     # drei <Line> cập nhật Float32Array không cấp phát mỗi frame
    FishingFloat.tsx                    # Phao VN thân dài, đầu cam đỏ #FF5A36, phát sáng dạ quang đêm, khớp sóng nước
    FishRig.tsx                         # Cá đang kéo & pha SHOWING (AV-30: chiều dài màn hình, con lắc tắt dần, quẫy)
    AtmosphereEffects.tsx               # Đom đóm ban đêm (20/40/60), sương mặt nước bình minh, hạt nước bắn khi kéo
    procedural/
      toonMaterial.ts                   # Gradient DataTexture 4 bậc + factory MeshToonMaterial màu ấm/lạnh
      handGeometry.ts                   # Dựng khối tay áo + găng hở ngón + ngón ôm cán cần
      rodAndFloatGeometry.ts            # Dựng thân cần đốt + đầu nối + phao VN
      fishBuilder.ts                    # Bộ dựng 6 phom thân + 4 kiểu đuôi + râu + càng tôm + CanvasTexture hoa văn 10 loài
      foliageGeometry.ts                # Dựng khóm tre, bông lau, cỏ bờ, lá & hoa súng
    gallery/
      ModelGalleryScene.tsx             # Chế độ mf_gallery=1: xem xoay riêng tay, cần, phao và 10 loài cá
  ui/
    MiniFishingHud.tsx                  # Khung điều phối hiển thị theo trạng thái (R2, R3, R4)
    PullButton.tsx                      # Nút KÉO CẦN đơn nhất (bất biến DOM/style/vị trí giữa WAITING và BITING)
    IdleHud.tsx                         # Cụm IDLE: chọn 4 mồi (SVG), THẢ CÂU, Nhật kí, Cài đặt, nút quay về /games
    BaitIcons.tsx                       # 4 biểu tượng SVG tự vẽ (trùn đất, cám, tép, bắp — không emoji)
    DiaryPanel.tsx                      # Panel nhật kí nhóm theo ngày địa phương, Hôm nay/Today, g/kg, Esc/chạm ngoài
    SettingsPanel.tsx                   # Panel cài đặt: Đồ họa (Auto/Low/Med/High), Âm thanh (Bật/Tắt)
    LoadingScreen.tsx                   # Màn chờ tải có tiến độ & nút quay về /games
    ErrorScreen.tsx                     # Màn lỗi không hỗ trợ 3D / mất ngữ cảnh / lỗi tải có nút thử lại
    RotateOverlay.tsx                   # Lớp phủ B13 nhắc xoay dọc & tạm dừng trên điện thoại xoay ngang
    DebugOverlay.tsx                    # Chỉ mount khi allowDebug && mf_debug=1 (FPS, draw calls, phase, species)

public/games/mini-fishing/              # (Bổ sung file thật ở Giai đoạn 4)
  audio/                                # amb_water, amb_dawn, amb_day, amb_dusk, amb_night (.mp3/.m4a, CC0, tổng <= 1.5 MB)
  CREDITS.md                            # Danh mục đầy đủ file, nguồn, tác giả, giấy phép CC0 (AV-40)

tests/unit/
  mini-fishing-state-machine.test.ts    # Toàn bộ chuyển trạng thái, GP-01..GP-04, input trước timer, idempotent catchId
  mini-fishing-probability.test.ts      # Xác suất 0,5%/s với seeded RNG, không pity timer, tích lũy dt, lag clamp 0.25s
  mini-fishing-species-data.test.ts     # Toàn bộ ràng buộc 03 mục 6, 3 mốc đối chiếu tỉ lệ loài, cân nặng, làm tròn 5g/10g
  mini-fishing-time-and-date.test.ts    # 8 mốc giờ (04:59..19:00), nội suy 10 phút, dateKey lúc 00:30 TZ=Asia/Ho_Chi_Minh
  mini-fishing-debug-and-harness.test.ts# Khóa cứng mf_* ở production (allowDebug=false) & harness trả 404 ở Preview/Prod
  mini-fishing-diary-repo.test.ts       # put() không ghi trùng, tách theo userKey, tên dự phòng loài xóa, RAM fallback
```

### 2.3. File hiện có phải sửa (`TK-04` — tối thiểu & tường minh)

| File hiện có | Thay đổi dự kiến | Giai đoạn | Lý do |
|---|---|---|---|
| `package.json`, `package-lock.json` | Thêm 7 package mục 3. | GĐ 0 | Stack Three.js / R3F v9 / drei v10 / Zustand / idb / Baloo 2. |
| `AGENTS.md` | Thêm 1 dòng trỏ tới `docs/mini-fishing/README.md`. | GĐ 0 (sau duyệt) | Theo yêu cầu mục Nguyên tắc của chủ dự án. |
| `src/components/layout/app-shell.tsx` | Bọc phần khung `AppTopBar` + `<main>` bằng `AppShellChrome` (ẩn top bar & padding khi ở `/games/mini-fishing`). | GĐ 0 | Toàn màn hình `100dvh` mà không unmount `CallProvider`/`RealtimePresenceProvider` (2b-fullscreen). |
| `src/components/messages/chat-store-context.ts` | Thêm `/games/mini-fishing` trả `false` trong `shouldRenderFloatingMessagesWidget()`. | GĐ 0 | Ẩn nút chat nổi góc dưới phải (cùng mẫu `/games/flappy-orbs`). |
| `src/proxy.ts` | Cập nhật `config.matcher` bỏ qua tài sản tĩnh có đuôi `.glb`, `.gltf`, `.ktx2`, `.wasm`, `.mp3`, `.m4a`, `.ogg`, `.webp` nằm dưới `games/mini-fishing/` (nhưng **vẫn áp proxy + CSP** cho chính route `/games/mini-fishing`). | GĐ 0 | Tránh gắn thừa header CSP trang / chặn redirect lên file âm thanh hoặc mô hình tĩnh. |
| `src/lib/i18n/messages/vi/games.ts`, `en/games.ts`, `vi/common.ts`, `en/common.ts`, `src/lib/i18n/formatters.ts` | Thêm key song ngữ `games.miniFishing.*`, `common.titles.miniFishing` và nhánh `/games/mini-fishing` trong `getLocalizedRouteTitle()`. | GĐ 0 & GĐ 3 | Tích hợp trực tiếp i18n VI/EN của Tomato (B4) và tự đổi tiêu đề tab; vượt qua `tests/unit/i18n.test.ts`. |
| `src/core/config/env.ts` *(chỉ nếu chốt E1)* | Khi `VERCEL_ENV === 'preview'`, bổ sung `https://${VERCEL_BRANCH_URL}` & `https://${VERCEL_URL}` vào `ALLOWED_ORIGINS` + thêm unit test trong `tests/unit/env.test.ts`. | GĐ 0 | Cho phép đăng nhập thật trên link Vercel Preview để duyệt trên điện thoại (mục E). |
| `src/components/games/games-hub-view.tsx` *(+ ảnh bìa)* | Thêm 1 card "Mini Fishing" song ngữ vào lưới `/games`. | GĐ 4 (sau duyệt) | Chỉ mở lối vào sau khi chủ dự án duyệt (Q3, B11). |

---

## 3. Package thêm mới

Đã xác minh phiên bản và `peerDependencies` trực tiếp qua `npm view` (ngày 30/12/2026). Tất cả đều khớp thẳng `react@19.3.1` / `react-dom@19.3.1` hiện có của Tomato — **không nâng/hạ React hay Next**, **không dùng `--force` hay `--legacy-peer-deps`**.

| Package | Phiên bản chính xác | Loại | Lý do | Kích thước unpacked (`npm view`) | Ước tính vào chunk game (gzip) |
|---|---|---|---|---|---|
| `three` | `0.182.0` | dep | Engine đồ họa WebGL2 3D. Đã hạ từ `0.187.0` xuống `0.182.0` theo quyết định chủ dự án để triệt tiêu cảnh báo `THREE.Clock deprecated` do `@react-three/fiber@9.8.2` gọi nội bộ từ r183+ (console đạt 0 lỗi, 0 cảnh báo). | 19,2 MB *(tree-shake mạnh)* | ~175 KB |
| `@types/three` | `0.182.0` | devDep | Kiểu TypeScript khớp `three@0.182.0` (cho `typescript@6.0.2` strict). | 2,1 MB | 0 KB *(chỉ compile-time)* |
| `@react-three/fiber` | `9.8.2` | dep | Tích hợp Three.js vào React 19 (`peer: react >=19 <19.4`, hỗ trợ chính thức React 19.3). | 2,40 MB | ~48–55 KB |
| `@react-three/drei` | `10.7.9` | dep | Chỉ import đúng 2 helper cần thiết (`Line` cho dây câu dày >1px & `PerformanceMonitor` cho TK-21); tương thích `react ^19` & R3F `^9`. | 1,75 MB *(nhưng tree-shake chỉ lấy 2 module)* | ~18–26 KB |
| `zustand` | `5.1.1` | dep | Trạng thái game tách khỏi vòng render React (`getState()` trong `useFrame` theo TK-12). | 112 KB | ~3 KB |
| `idb` | `8.0.4` | dep | Wrapper Promise gọn, typed cho IndexedDB nhật kí đi câu (`03` mục 7). | 83 KB | ~1,5 KB |
| `@fontsource/baloo-2` | `6.0.1` | dep | Font nút cozy có đủ dấu tiếng Việt; chỉ import `latin-700.css` + `vietnamese-700.css` trong chunk game. | 596 KB *(chỉ nạp 2 file `.woff2` weight 700)* | ~22 KB `.woff2` *(không tính vào JS)* |

- **Tổng ước tính JS chunk `/games/mini-fishing`:** **~250–290 KB gzip** (mã game + shader ~15–25 KB), nằm thoải mái dưới ngân sách **≤ 500 KB gzip** (`TK-20`).
- **Tác động lên các route khác của Tomato:** **0 KB** (toàn bộ 7 gói chỉ được import phía sau `next/dynamic(..., { ssr: false })` trong route game; kiểm chứng bằng so sánh `.next/static/chunks/` trước và sau ở GĐ 0).
- **Cảnh báo peer dependency có sẵn khi cài:** Repo đang dùng `eslint@10.15.0` trong khi `eslint-config-next@16.4.6` khai báo peer `eslint <=9` (đã thấy cảnh báo ERESOLVE ở `npm ci`). Trước khi chạy `npm install`, mình sẽ thử chạy kiểm chứng không dùng `--force`; nếu npm 11 chặn do xung đột ESLint có sẵn này, mình sẽ dừng báo bạn ngay trước khi quyết định.

---

## 4. Phương án hình ảnh, bố cục & tự phê bình mỹ thuật

### 4.1. Bố cục màn hình dọc (Mobile-first) & Desktop

**A. Điện thoại dọc (`390×844` và `360×800`) — FOV dọc `66–68°`, mắt cao `1,2 m`, camera chúc xuống `8°`:**

```text
┌──────────────────────────────┐   0%  (env(safe-area-inset-top))
│ [← Trò chơi]       [📖] [⚙]  │   6%  (chỉ hiện ở IDLE; ẩn hoàn toàn khi câu)
│      trời gradient, mây      │
│    ▲      núi xa 2–3 lớp  ▲  │
│ ▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲ │
│ ~~~~~~~~~ chân trời ~~~~~~~~ │  38%  ← AV-01 (mục tiêu 33–42%)
│ khóm tre         ╲ ngọn cần  │  42%
│ lau sậy         ┊ ╲          │
│ (đóng khung     ┊  ╲  dây    │
│  mép trái)      ┊   ╲        │
│                ●     ╲       │  62%  ← AV-02 (phao: 58–68%, giữa ngang)
│ ≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈‖≈≈≈≈≈≈╲≈≈≈≈≈ │       ← bóng phản chiếu phao (cả 3 mức)
│ hoa súng      gợn      ╲▓▓▓  │  78%  ← AV-03 (bàn tay găng hở ngón)
│                        ▓▓▓▓▓▓│       ← tay áo thoát ra MÉP PHẢI
│  [Trùn][Cám][Tép][Bắp]       │  83%  (chỉ hiện ở IDLE)
│     [   THẢ CÂU / KÉO CẦN   ]│  92%  ← AV-04 (≥56px, ≥200px, trên safe-area)
└──────────────────────────────┘ 100%  (env(safe-area-inset-bottom))
```

**B. Desktop (`1440×900`) — FOV dọc `52°`, cùng thứ tự 6 lớp chiều sâu:**

```text
┌──────────────────────────────────────────────────────────────────────┐   0%
│ [← Trò chơi]                                          [📖 Nhật kí] [⚙]│   5% (IDLE)
│            mây mềm, mặt trời / trăng, trời 3 tầng màu                │
│     ▲▲▲           dãy núi xa nhạt dần theo sương          ▲▲▲▲       │
│ ▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲ │
│ ~~~~~~~~~~~~~~~~~~~~~~~~~~~~ chân trời ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~ │  37% ← AV-01
│ tre, bụi lau bờ trái                   ╲ ngọn cần        tre bờ phải │  41%
│                                       ┊ ╲                            │
│                                      ┊   ╲  dây câu                  │
│                                     ┊     ╲                          │
│                                    ●       ╲                         │  62% ← AV-02
│ ≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈‖≈≈≈≈≈≈≈≈╲≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈ │
│   hoa súng tiền cảnh                         ╲  ▓▓▓▓                 │  79% ← AV-03
│                                               ▓▓▓▓▓▓▓▓▓ (ra mép phải)│
│                     [   THẢ CÂU / KÉO CẦN   ]                        │  91% ← AV-04
└──────────────────────────────────────────────────────────────────────┘ 100%
```

- **Quy tắc đặt tay & cần (`AV-05`):** Gắn `<HandAndRod>` trong hệ tọa độ camera (`cameraSpaceRig`), tính vị trí neo tay và chiều dài hiển thị theo `viewport` (`aspect`, `fov`) để mọi tỷ lệ từ `360×800` (9:20) tới `1440×900` (16:10) đều giữ cẳng tay thoát ra mép phải, đầu ngọn cần ở vùng 40–44% chiều cao, tuyệt đối không che phao hay nút đáy.
- **Định luật nút (`R2`, `R3`, `GP-01`, `GP-02`):** Ở `WAITING` và `BITING`, `PullButton` là **cùng một phần tử `<button>` cố định**, không đổi key/class/text/animation/focus.

### 4.2. Kỹ thuật dựng từng lớp cảnh (Cozy Stylized 3D — Anime Fishing)

1. **Quản lý màu & ánh sáng (`AV-10`–`AV-12`):**
   - Đặt tường minh `gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.0 }}` và `outputColorSpace = THREE.SRGBColorSpace` (tránh `ACESFilmicToneMapping` mặc định của R3F làm bạc màu anime).
   - Toàn bộ màu đọc từ `config/palettes.ts`; ở GĐ 4 nội suy mượt (`smoothstep`) trong 10 phút đầu mỗi buổi mới (`B7`).
   - Vật liệu cảnh dùng `MeshToonMaterial` với gradient map `DataTexture` 4 bậc mềm (LinearFilter có chuyển nhẹ ở rìa để tránh bậc màu cứng) kết hợp `HemisphereLight` (bóng đổ có sắc xanh/vàng tự nhiên thay vì xám chết) + `DirectionalLight` (chỉ bật 1 shadow map 1024 ở mức **Cao**).
2. **Lớp 6 — Bầu trời & Thiên thể:**
   - Skydome custom GLSL shader 3 điểm dừng màu (`skyTop → skyMid → skyHorizon`), đĩa mặt trời/trăng với quầng phát sáng mềm (`pow(max(dot(dir, sunDir), 0.0), ...)`), 6–8 cụm mây thể tích mềm cách điệu (trôi chậm), sao & đom đóm (`Points` `#E6FF8F`, 20/40/60 hạt theo mức đồ họa) vào ban đêm.
3. **Lớp 5 — Núi xa (3 lớp khí quyển):**
   - 3 vòng cung núi mềm xếp lùi xa (`r = 42 m`, `65 m`, `95 m`), độ cao dựng từ tổng các sóng sin mềm (không góc nhọn low-poly), màu sắc pha dần về màu chân trời và hòa vào sương (`THREE.Fog`), tạo chiều sâu tranh màu nước anime.
4. **Lớp 4 — Bờ hồ quê Việt Nam (`B6`):**
   - Đường bờ hình móng ngựa lệch (`z = -14..-28 m`, ôm vòng sang hai bên tiền cảnh), độ cao bờ dốc thoai thoải từ `y = -0.45 m` dưới mặt nước lên `+0.65 m` để mặt nước ôm tự nhiên vào bờ mà không hở mép.
   - **Tre, lau sậy, cỏ ven bờ:** dựng geometry thân tre cong có đốt + cụm tán lá mềm, cụm lau có bông lau ngả theo gió; render bằng `InstancedMesh` kèm `onBeforeCompile` vertex sway đồng bộ theo hướng gió (giảm draw calls xuống 4–6 cho toàn bộ thảm thực vật).
   - **Tiền cảnh:** 2–3 khóm hoa súng (lá tròn khuyết + nụ/bông hồng phấn & trắng) ở góc dưới trái và vài ngọn lau sát hai mép khung dọc để đóng khung thị giác mà giữ thoáng hoàn toàn vùng quanh phao (`x ≈ 0`, `z ≈ -4 m`).
5. **Lớp 3 — Mặt nước & Phản chiếu (`AV-20`, `AV-21`, `AV-22` + bóng phao 3 mức):**
   - Custom GLSL `ShaderMaterial` nhẹ trên mặt phẳng lưới mịn vùng gần phao:
     - 2 lớp nhiễu value/simplex với bước sóng phi tỷ lệ (`1.0` và `1.618`), hướng trôi chéo nhau để không bao giờ thấy lặp tiling.
     - Fresnel pha mượt `waterShallow → waterDeep` + màu bầu trời phản chiếu; đốm lấp lánh mặt trời/vệt ánh trăng tính từ góc phản xạ specular.
     - Bộ đệm uniform `uRipples[6]` (tâm, thời điểm phát, biên độ) vẽ sóng vòng tròn lan tỏa đúng tâm phao khi tõm, nhúng, giật và kéo lên.
   - **Phản chiếu theo mức đồ họa:**
     - **Cao:** `PlanarReflectionPass` render 1 pass phụ nửa độ phân giải (`0.5×`) bằng camera phản chiếu qua `y = 0` (chỉ render trời, núi, bờ/tre, và phao), lấy mẫu UV bị làm méo bởi normal sóng.
     - **Trung bình:** Texture bóng trời & bờ dựng sẵn (cập nhật theo màu buổi) méo theo sóng **+ bóng phản chiếu phao giả theo thời gian thực ngay trong fragment shader** (dải màu cam-đỏ/trắng/dạ quang in dưới `uFloatPos.xz`, kéo dài và rung theo biên độ sóng).
     - **Thấp:** Gradient Fresnel + nhiễu nhẹ **+ bóng phản chiếu phao giả trong fragment shader** (đảm bảo phao luôn có bóng phản chiếu ở cả 3 mức như đã chốt).
6. **Lớp 2 — Phao & Dây câu:**
   - **Phao VN:** Thân bầu dài dựng bằng `LatheGeometry` mượt (24 cạnh vòng), chân chì mảnh, ăng-ten phân vạch cam đỏ `#FF5A36` (điểm rực màu nhất khung hình) + vạch trắng kem. Ban đêm (B5) đầu phao bật emissive dạ quang + hào quang sprite dịu để nhìn rõ ngay trong 1 giây. Độ cao và độ nghiêng phao lấy từ cùng hàm `sampleWaterHeight(x, z, t)` với water shader.
   - **Dây câu:** `Line` của `@react-three/drei` (`Line2`, độ dày 1.5–2 px chống răng cưa), 24 điểm trên đường cong Bezier bậc 2 từ ngọn cần tới phao, cập nhật trực tiếp qua buffer `Float32Array` tái sử dụng (0 allocation/frame). Chùng mềm ở `IDLE`/`WAITING`, căng thẳng và rung vi mô khi `BITING`/`HOOKED`.
7. **Lớp 1 — Bàn tay & Cần câu tay (`B6`, `B12`):**
   - **Cần câu tay không máy quay dây:** Ống thuôn dài 24 đốt (`Tube`/custom tapered cylinder) có vạch đốt tre/carbon nhẹ, cán quấn dây màu nâu ấm. Cong mượt theo tham số `bend ∈ [0, 1]` bằng đường cong phi tuyến ưu tiên uốn phần ngọn ($y(s) \propto -bend \cdot s^{2.3}$); ở pha `HOOKED`, `bend` tỷ lệ theo cân nặng tương đối của con cá (`B12`).
   - **Bàn tay phải cách điệu:** Thiết kế **tay áo vải lanh màu be ấm + găng câu hở ngón xanh rêu đậm**, quan sát từ góc mu bàn tay ôm quanh cán cần: mu bàn tay bo cong mềm, 4 ngón quấn chặt sang phía sau cán (hở đốt đầu ngón da ấm), ngón cái tì lên trên cán. Dựng hoàn toàn bằng hình học trơn liên kết khít (capsule + metaball-like tapered segments) và tinh chỉnh cận cảnh trong `mf_gallery=1`.
8. **10 loài sinh vật nước ngọt Việt Nam (`03` mục 2.3 & `AV-30`):**
   - Dựng bằng `ProceduralFishBuilder` hỗ trợ 6 phom thân (`oval`, `elongated`, `cylindrical`, `knife`, `bulky`, `prawn`), 4 kiểu đuôi (`forked`, `rounded`, `continuous`, `fan`), hệ vây đặc trưng (vây lưng gai rô đồng, vây lưng dài rô phi, vây bụng dạng sợi dài sặc rằn, vây hậu môn liền đuôi thát lát), râu (0/2/4 đôi), và phom riêng cho `tom_cang_xanh` (đầu-ngực, đốt bụng cong, chủy cong, 2 càng xanh lam dài `#2F5FA8`, đuôi quạt).
   - **Hoa văn da:** Vẽ thủ tục lên `CanvasTexture` (`256×128`, cache theo `speciesId`, giải phóng khi unmount) để tạo sọc đứng, sọc xiên, vằn chữ V cá lóc, chấm trắng cá trê, vân đá cẩm thạch cá bống tượng, chấm đen gốc đuôi cá rô đồng, ánh vảy cá chép/diếc.
   - **Pha khoe cá (`AV-30`):** Cá treo đầu hướng lên ở cuối dây trước camera, xoay nghiêng ~18° cho thấy rõ mặt hông, tỷ lệ trên màn hình bằng `clamp(L / 60, 0.2, 0.5) × viewportHeight`, lắc theo con lắc tắt dần + uốn thân quẫy sinh động.

### 4.3. Nguồn asset & giấy phép (`AV-40`–`AV-44`)

| Nhóm asset | GĐ 1–3 | GĐ 4 | Giấy phép & lưu trữ |
|---|---|---|---|
| Mô hình 3D (tay, cần, phao, cây, 10 loài cá) | Dựng 100% bằng code + procedural texture | Dựng 100% bằng code (hỗ trợ mở rộng `glb` qua config) | Code nội bộ dự án (MIT/repo), 0 tải ngoài |
| 8 SFX tương tác/cá | Web Audio tổng hợp theo thủ tục | Web Audio tổng hợp theo thủ tục | Code nội bộ, 0 KB mạng |
| 5 âm nền (nước, bình minh, ngày, hoàng hôn, đêm) | Web Audio tổng hợp tạm *(ghi rõ placeholder tạm theo AV-43)* | Bản thu **CC0 thật** từ nguồn tải trực tiếp không cần login (Wikimedia Commons `CC0` / OpenGameArt `CC0`) hoặc link CC0 gửi chủ dự án tải | Kiểm chứng giấy phép từng file, lưu cục bộ tại `public/games/mini-fishing/audio/` (tổng ≤ 1,5 MB), liệt kê đầy đủ trong `CREDITS.md`, không hotlink |
| Font nút | `@fontsource/baloo-2@6.0.1` (`latin-700`, `vietnamese-700`) | Giữ nguyên | SIL Open Font License 1.1 (tự host trong bundle game) |

### 4.4. Tự phê bình (Technical Artist): Chỗ nào dễ trông như "demo Three.js mặc định" & cách xử lý

1. **Màu sắc xỉn/bạc do tone mapping mặc định:** R3F mặc định bật `ACESFilmicToneMapping`, khiến bầu trời xanh trong và cam hoàng hôn kiểu anime bị kéo xám. → *Xử lý:* Ép `NeutralToneMapping`, so mã màu thực render trên ảnh chụp với bảng hex ở `04` mục 3.
2. **Bề mặt nhựa xám của `MeshStandardMaterial`:** Vật liệu PBR mặc định thiếu chất hội họa và bóng đổ đen xỉn. → *Xử lý:* Dùng `MeshToonMaterial` 4 bậc mềm + `HemisphereLight` đổ bóng có màu lạnh/ấm + rim light dịu theo hướng nắng.
3. **Mặt nước phẳng hoặc lộ hoa văn lặp (tiling):** Dùng 1 texture/noise đơn lẻ nhìn ra ngay lưới vuông lặp. → *Xử lý:* Pha trộn 2 lớp nhiễu tỷ lệ tần số vô tỷ (`1.0` & `1.618`) trôi lệch hướng + Fresnel góc nhìn + đốm nắng lấp lánh + sóng vòng tròn quanh phao + bóng phản chiếu phao ở cả 3 mức đồ họa.
4. **Đường cắt cứng giữa mặt nước và bờ đất:** Mặt phẳng nước cắt ngang khối đất tạo viền sắc lạnh rất "đồ họa thô". → *Xử lý:* Tạo bờ thoai thoải ngập dưới `y = 0`, hòa nước nông gần bờ + che ranh giới bằng cỏ thấp, lau sậy và hoa súng.
5. **Bầu trời phẳng & chân trời đứt gãy:** `scene.background = color` tạo cảm giác hộp kín. → *Xử lý:* Skydome gradient 3 tầng + 3 lớp núi mờ dần vào sương trùng màu chân trời.
6. **Tay dựng bằng code lộ mối ghép hình học cơ bản:** Hình trụ và hình cầu đặt cạnh nhau dễ trông như hình nhân gỗ. → *Xử lý:* Thiết kế tay áo + găng câu hở ngón nhìn từ mu bàn tay, các ngón vòng ôm khít cán cần, kiểm tra cận cảnh nhiều góc trong `mf_gallery=1` và sửa đến khi mượt trước khi ghép vào cảnh.
7. **Dây câu 1px bị răng cưa / đứt nét trên màn hình dọc:** `THREE.Line` WebGL bị kẹt độ dày 1px. → *Xử lý:* Dùng `Line` (`Line2`) của `drei` có độ rộng theo pixel, màu dây cước trong sáng nhẹ phản nắng.
8. **Bố cục màn hình dọc bị trống trải hoặc tay che nút:** Khung dọc chỉ rộng ~35° ngang, cảnh dàn rộng kiểu desktop sẽ mất hết hai bên. → *Xử lý:* Dựng cảnh cho 390×844 trước, đóng khung hai mép bằng tre/lau/hoa súng, cẳng tay đi ra **mép phải** ở ~78% chiều cao để dải dưới cùng hoàn toàn thoáng cho nút `KÉO CẦN`.

---

## 5. Đầu việc chi tiết theo Giai đoạn 0–4

> Danh sách dưới đây đóng vai trò bảng theo dõi tiến độ xuyên suốt các phiên làm việc. Hết mỗi giai đoạn dừng lại báo cáo theo mẫu (*Đã làm / Bằng chứng / Chưa kiểm chứng được / Cần bạn quyết định*) và chờ duyệt.

### Giai đoạn 0: Khung tích hợp, bảo vệ route & kiểm chứng Preview

- [x] **0.1** Tạo nhánh `feature/mini-fishing` từ `main`; cập nhật 1 dòng trỏ `docs/mini-fishing/README.md` trong `AGENTS.md`. *(TK-05)*
- [x] **0.2** Cài đặt 7 package ở mục 3 bằng `npm install --save-exact` (không dùng `--force`/`--legacy-peer-deps`; `npm audit --audit-level=high` exit 0). *(TK-02)*
- [x] **0.3** Cập nhật `src/components/layout/app-shell.tsx` (+ `app-shell-chrome.tsx`, `app-shell-routes.ts`) và `src/components/messages/chat-store-context.ts` theo phương án **2b-fullscreen** (ẩn `AppTopBar`, padding `<main>`, `FloatingMessagesLauncher` tại `/games/mini-fishing`, giữ sống `CallProvider`/`RealtimePresenceProvider`). *(PR-40, TK-04, R7)*
- [x] **0.4** Tạo `src/app/(dashboard)/games/mini-fishing/page.tsx` (Server Component: truyền `userKey={authState.user.public_id}`, `locale`, `allowDebug`) và `mini-fishing-client-loader.tsx` (`dynamic(..., { ssr: false })`). *(PR-40, PR-41, TK-01, TK-03, TK-06, B3, B4, B9)*
- [x] **0.5** Tạo route harness `/dev/mini-fishing-harness` chỉ chạy khi `NODE_ENV === 'development'` (trả 404 ở Preview & Production) + unit test `tests/unit/mini-fishing-debug-and-harness.test.ts`. *(B9, TK-05)*
- [x] **0.6** Cập nhật `src/proxy.ts` matcher loại trừ file tài sản tĩnh game (`.glb/.mp3/.m4a/.webp/...`) dưới `games/mini-fishing/` mà vẫn bảo vệ/gắn CSP cho trang `/games/mini-fishing`. *(TK-04, TK-06)*
- [x] **0.7** Thêm bản khung `<MiniFishingGame />`: màn tải (pre-load `Baloo 2` 700), màn lỗi không có 3D / `webglcontextlost` / lỗi tải có nút thử lại, `MiniFishingErrorBoundary` báo lỗi Sentry tag `game: mini-fishing`, canvas R3F rỗng `NeutralToneMapping`, CSS `100dvh` + `safe-area` + `touch-action: none` + `overscroll-behavior: none`, từ điển i18n nền + `getLocalizedRouteTitle`. *(AV-12, TK-30, TK-31, TK-34, B4)*
- [x] **0.8a (Code + Local):** Cài đặt **E1** trong `src/core/config/env.ts` + unit test; đo bundle `TK-02` (**239,8 KB gzip** cho chunk game tách riêng, `leakedInRoot: []`); qua sạch `eslint src tests`, `prettier --check src tests AGENTS.md`, `typecheck`, `test` (**71/71 file, 393/393 test**), `build`; xác minh trình duyệt thực tế `/games/mini-fishing` → `/login?next=%2Fgames%2Fmini-fishing` và `/dev/mini-fishing-harness` ở `390×844` & `1440×900`. *(TK-02, R7)*
- [ ] **0.8b (Vercel Preview):** Commit & push `feature/mini-fishing` (chờ lệnh chủ dự án) để nghiệm thu đăng nhập thật trên link Vercel Preview và điện thoại thật. *(TK-05, E)*

*Ghi nhận kỹ thuật GĐ 0:* Trên trình duyệt phát hiện 1 cảnh báo từ thư viện bên ngoài: `[warn] THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.` (do `three@0.187.0` bỏ `THREE.Clock` từ r183 trong khi `@react-three/fiber@9.8.2` vẫn gọi `new THREE.Clock()` nội bộ). Có thể hạ `three`/`@types/three` về `0.182.0` nếu muốn console đạt tuyệt đối 0 cảnh báo.

*Kiểm chứng GĐ 0:* Ảnh/log truy cập `/games/mini-fishing` (chưa đăng nhập → `/login?next=%2Fgames%2Fmini-fishing`, đã đăng nhập → vào màn tải/canvas), xác nhận tài sản tĩnh không redirect, xác nhận cuộc gọi đang mở không rớt khi vào game, kết quả đăng nhập trên Vercel Preview, bảng so sánh kích thước bundle gốc vs mới.

---

### Giai đoạn 1: Cảnh câu góc nhìn thứ nhất *(Ưu tiên cao nhất)*

- [x] **1.1** Viết logic thuần `core/` phần máy trạng thái cơ bản (`IDLE → CASTING (1.5s) → WAITING → RETRIEVING (1.2s) → IDLE`), toán học camera `cameraProjection.ts` (`AV-01`..`AV-05`), `config/balance.ts`, `store/fishingStore.ts` (zero re-render trong `useFrame`) + unit test `tests/unit/mini-fishing-state-machine.test.ts`. *(GP-01, TK-10, TK-11, TK-12, TK-13)*
- [x] **1.2 [Điểm duyệt sớm 1a — Bố cục thô]:** Dựng khối đơn giản 6 lớp (`BlockoutSky`, `BlockoutEnvironment`, `BlockoutWater`, `BlockoutHandAndRod`, `BlockoutLineAndFloat`) + `CameraRig` + nút `THẢ CÂU` và `KÉO CẦN` (đúng 1 nút khi phao dưới nước, Space/Enter `B10`, dừng render khi tab ẩn `TK-22`). Chụp & tự soi `390×844`, `360×800`, `1440×900` (vòng 1 sửa 4 lỗi thị giác: tách tay áo khỏi găng, nâng dải bờ cỏ cho cây đứng trên bờ, bỏ cây cọc mảnh giữa hồ, mây liền khối; vòng 2 chỉnh theo góp ý chủ dự án: căn thẳng cẳng tay desktop gần song song dọc trục cần ~15° và thu chuôi gọn trong gót găng để sạch hoàn toàn khớp cổ tay áo, giữ nguyên 100% khung mobile), console đạt **0 lỗi, 0 cảnh báo** — **dừng xin duyệt bố cục thô** trước khi sang 1.3–1.7. *(R1, R2, AV-01..AV-05)*
- [x] **1.3** Dựng mô hình chi tiết bằng code theo quyết định mới (bỏ tay hoàn toàn): **cần câu tre/gỗ + máy câu tròn cổ điển (bản ốp đỏ mận/đồng, ống cước trắng ngà, tay quay vàng xoay khi thu dây, 5 khoen dẫn dây kim loại, đầu cần ruby)**, **phao thân dài VN (`LatheGeometry`)** và **hoa súng 2 tầng cánh**, kiểm chứng riêng từng mô hình trong `mf_gallery=1` (`ModelGalleryScene.tsx`). *(AV-44)*
- [x] **1.4** Hoàn thiện 6 lớp cảnh buổi **ngày** đọc từ `config/palettes.ts`: skydome 3 tầng + mặt trời + mây shader vẽ mềm (`SkyLayer.tsx`), 3 lớp núi khí quyển thoáng qua thung lũng giữa, bờ cong chuyển sắc cát ẩm→cỏ, `InstancedMesh` lũy tre & lau sậy lay gió bằng vertex shader (`LakeEnvironment.tsx`), hoa súng tiền cảnh nổi theo sóng (luôn giữ trên mặt nước `y > 0`), vật liệu toon mềm + 1 shadow map (1024 ở mức Cao). *(PR-01, AV-12)*
- [x] **1.5** Hoàn thiện mặt nước (`WaterSurface.tsx` + `renderPlanarWaterReflection`): 3 tầng nhiễu phi tỷ lệ, Fresnel, ánh lấp lánh nắng anime giữa hồ, bọt mép bờ nhẹ, bộ đệm 6 gợn tròn động + tia nước bắn khi phao rơi (`AV-21`), phản chiếu 3 mức đồ họa (**Cao** planar FBO lọc mềm 5-tap, **Trung bình** ảnh bầu trời/bờ dựng sẵn, **Thấp** gradient Fresnel + nhiễu) và **bóng phản chiếu phao ở cả 3 mức**. *(PR-08, AV-20, AV-21, AV-22)*
- [x] **1.6** Hoàn thiện dây câu `drei` `<Line>` luồn liên tục từ ống cước máy câu qua đủ 5 khoen dẫn dây đến ngọn cần cong phi tuyến (`s^2.3`) xuống phao (zero-allocation), hoạt ảnh quăng (1,5 s) + phao bập bềnh theo `sampleWaterWaveHeight` + thu dây (1,2 s, tay quay & ống cước xoay thật), rung camera nhẹ ≤ 0,3° (tắt khi `prefers-reduced-motion`), 3 mức đồ họa `config/quality.ts` + `PerformanceMonitor` (`TK-21`, không tự hạ khi `BITING`), dừng render khi tab ẩn & kiểm chứng `dispose` 5 vòng rời/vào trang (`TK-22`). *(TK-12, TK-21, TK-22)*
- [x] **1.7** Chụp & tự soi 2 vòng `mf_gallery=1` và `390×844`, `360×800`, `1440×900` (đủ 3 mức Cao/Trung bình/Thấp), sửa hết 6 lỗi mỹ thuật vòng 1 + căn lại dáng cần thẳng chéo cao hơn, góc máy cân bằng (`PREFERRED_ROD_UP = (-0.11, 0.993, 0.02)`), núm tay quay vàng hướng ~45° lên phải và thoáng nút mobile theo góp ý chủ dự án — **chủ dự án đã duyệt Giai đoạn 1 (31/12/2026)**; qua sạch `eslint`, `prettier`, `typecheck`, `test`, `build`, console **0 lỗi, 0 cảnh báo**. *(AV-01..AV-05, `04` mục 11)*

*Kiểm chứng GĐ 1:* Ảnh chụp `mf_gallery` (tay, cần, phao), ảnh/video 3 độ phân giải cho `IDLE`, `CASTING`, `WAITING`, `RETRIEVING`, kết quả kiểm checklist `04` mục 11, bằng chứng không tăng bộ nhớ khi rời/vào lại trang, xác nhận không có lỗi/cảnh báo console.

---

### Giai đoạn 2: Cơ chế câu

- [x] **2.1** Viết logic thuần `core/` phần xác suất (`core/rng.ts` Mulberry32 seeded PRNG, `core/bite.ts`: kiểm mỗi 1 s bằng bộ tích lũy độc lập FPS, `p = 0.005 × bait × period × location`, không pity timer, clamp `dt <= 0.25s`), cửa sổ cắn `4–6 s`, nhánh `WAITING → BITING → HOOKED (4.5s) → SHOWING (3s, sinh catchId) → IDLE` và `BITING → WAITING` (cá thoát, `escapeBounceElapsedS = 0.5s`, giữ mồi), `stepFishingFrame` ưu tiên input trước timer cùng frame (`GP-04`), chống bấm lặp (`GP-03`), `resolveHudMode` gom `WAITING`/`BITING` về cùng `'pull'`. *(PR-04, GP-01..GP-13, TK-10)*
- [x] **2.2** Viết unit test Vitest đầy đủ (`tests/unit/mini-fishing-bite-and-mechanics.test.ts`, 11 test mới; tổng 73/73 file, 408/408 test xanh) cho máy trạng thái, xác suất seeded RNG, độc lập 60fps vs 15fps, biên cửa sổ cắn `4–6 s`, `GP-04`, cá thoát `Q5`, tạm dừng `B1`, bất biến selector `GP-02` và khóa cứng `mf_*` ở Production (`B9`). *(B9, TK-10)*
- [x] **2.3** Triển khai tín hiệu cá cắn 100% trong thế giới 3D: cú nhúng rõ `~11,5 cm` trong `0,6 s` đầu kèm vòng sóng & tia nước (`GP-20`), phao chìm dần + giật ngang, dây căng thẳng & rung nhẹ, cần cong `0,15–0,25` (`GP-21`), âm thanh 8 SFX + nền nước tạm bằng `SynthSfxBackend`/`SynthAmbientBackend` phía sau interface `AmbientSourceBackend` (`C1`). `PullButton` (`React.memo`) + `resolveHudMode` bất biến 100% DOM/style/chữ/focus giữa `WAITING` và `BITING` (`R3`, `GP-02`). *(R3, GP-20, GP-21)*
- [x] **2.4** Triển khai kéo cá tự động **`4,5 s`** (tinh chỉnh theo góp ý chủ dự án: **`3,6 s`** giằng co 3 nhịp dưới mặt nước với cần cong sâu `0,42–0,85` theo cỡ cá `B12`, tay quay máy câu xoay nhanh, sóng & tia nước liên hoàn + **`0,9 s`** cá phá mặt nước vọt lên), chuyển mượt liên tục sang pha `SHOWING` (`3 s` chuẩn Steam: cần né gọn sang phải vẫn nâng cao ngọn đúng trọng lực, cá lướt sát vào chính giữa ~`0,98 m`, xoay khoe hai bên hông, 10 giọt nước rỏ từ vây/đuôi cá, phao giữ khoảng cách vật lý cố định trên dây không dịch chuyển phi logic, không popup kết quả `R4`), và cá thoát (`0,5 s` phao bật nổi lò xo tắt dần, dây chùng êm, chờ tiếp). *(R4, GP-03, B12)*
- [x] **2.5** Triển khai xử lý tình huống biên: tạm dừng toàn bộ tick/cửa sổ/animation/âm thanh khi ẩn tab (`B1`), `ScreenWakeLockController` (`core/wakeLock.ts`, `B2`), phím `Space`/`Enter` (`B10`, `TK-32`), `DebugOverlay` chỉ mount khi `allowDebug && mf_debug=1` (`B9`). *(B1, B2, B9, B10, TK-32)*
- [x] **2.6** Tự kiểm thử trực tiếp trên Chrome (`390×844` & `1440×900`, mức Cao): xác nhận đủ luồng thu sớm + tắt tiếng, cắn → móc → kéo → khoe cá tạm → nghỉ, cá thoát `Q5`, phím `Space` (`B10`), `MutationObserver` (`mutCount: 0`, `sameDomNode: true`, `sameRect: true`, `focusPreserved: true`, duy nhất 1 nút `KÉO CẦN` ở `WAITING`/`BITING`), nhận biết cá cắn < 1 s khi tắt tiếng (`Window 0,46 s`, `RodBend 0,24`), sửa lỗi lộn mặt `LatheGeometry` cá tạm & căn góc phao trên dây qua vòng soi ảnh, console **0 lỗi, 0 cảnh báo** + full CI xanh — **dừng báo cáo chờ chủ dự án duyệt GĐ 2**. *(GP-02, R3, R4)*

*Kiểm chứng GĐ 2:* Kết quả unit test Vitest, ảnh so sánh DOM & giao diện nút giữa `WAITING` và `BITING`, ảnh/video pha cá cắn (không tiếng) và kéo cá/cá thoát, log sạch console.

---

### Giai đoạn 3: Bộ sưu tập cá & Nhật kí đi câu

- [x] **3.1** Cài đặt dữ liệu thuần `config/baits.ts` (4 mồi) và `config/species.ts` (10 loài nước ngọt VN đủ bảng `03` mục 2.1–2.3), `core/catch.ts` (trọng số `spawnWeight × baitAffinity × periodActivity`, cân nặng lệch `rng() ** 2`, làm tròn 5g/10g, chiều dài căn bậc ba), `core/dateKey.ts` (`YYYY-MM-DD` giờ địa phương `DT-01`, định dạng `g`/`kg` & tiêu đề ngày VI/EN) và `core/timeOfDay.ts`. *(PR-02, PR-03, DT-01)*
- [x] **3.2** Viết unit test Vitest `tests/unit/mini-fishing-species-and-data.test.ts` (6 test) kiểm đủ ràng buộc `03` mục 6 (mọi tổ hợp mồi × buổi > 0, không trùng id, `min < max`, hệ số ≥ 0, cân nặng trong khoảng, 3 mốc đối chiếu: Trùn/ngày, Bắp/bình minh, Tép/đêm, và `dateKey` lúc `00:30` với `TZ=Asia/Ho_Chi_Minh`). *(DT-01)*
- [x] **3.3** Dựng `ProceduralFishBuilder` (`fishGeometry.ts`, `fishTextures.ts`, `ProceduralFishMesh.tsx`: 6 phom thân gồm giáp xác cho tôm càng xanh + nội suy Catmull-Rom 3×, 4 kiểu đuôi, râu, càng tôm + `CanvasTexture` hoa văn 10 loài). **Đã chụp lưới 2×5 & 10 ảnh cận từng loài trong `mf_gallery=1` và được chủ dự án duyệt sớm (3a).** *(PR-03, AV-44)*
- [x] **3.4** Gắn cá thật vào `FishRig.tsx` (thay thế và xóa `PlaceholderFishRig.tsx`, pre-warm ngay khi `BITING`) ở pha `HOOKED` (độ cong cần theo cân nặng `B12`, 3,6 s giằng co + 0,9 s phá nước) và pha `SHOWING` (`AV-30`: chiều dài thân `clamp(L/60, 0.2, 0.5)` chiều cao màn hình ở `~0,98 m`, đầu hướng lên, quay nghiêng, con lắc tắt dần + quẫy + 10 giọt nước rỏ, **không popup kết quả** `R4`). *(R4, AV-30, B12)*
- [x] **3.5** Xây `data/diaryRepo.ts` (`idb`, DB `tomato-mini-fishing` v1, index `byUserDate` & `byUserTime`, tách theo `userKey = public_id`, tạo `catchId` tại `HOOKED → SHOWING` và ghi bằng `put()`, gọi `navigator.storage.persist()` `DT-03`, tên dự phòng `Loài chưa rõ`/`Unknown catch` `DT-04`, fallback RAM + cảnh báo 1 lần khi IndexedDB bị chặn) + `data/settingsStorage.ts` (`localStorage` bọc `try/catch`) + unit test `tests/unit/mini-fishing-diary-repo.test.ts` (5 test). *(PR-05, DT-01..DT-04, B3)*
- [x] **3.6** Hoàn thiện UI chọn 4 mồi (`BaitIcons.tsx` 4 SVG tự vẽ 0 emoji + `BaitPicker.tsx`, nhớ lựa chọn `GP-30`, chỉ đổi ở `IDLE`), `DiaryPanel.tsx` (nhóm theo ngày địa phương, `"Hôm nay (n)"`/`"Today (n)"`, g/kg theo locale, đóng nút/chạm ngoài/Esc kèm trả focus `PR-20..PR-24`), hoàn chỉnh từ điển song ngữ `vi`/`en` (pass `tests/unit/i18n.test.ts` 16/16 test, 0% từ kỹ thuật). *(PR-10, PR-20..PR-24, GP-30, GP-31, B4)*
- [x] **3.7** Chạy đủ 4 luồng trình duyệt Chrome (thả→cắn→kéo→có trong nhật kí; thu sớm; cá thoát; tải lại trang giữ nguyên mồi & nhật kí) ở cả `vi` (`390×844`) và `en` (`1440×900`, 0 lỗi/cảnh báo console) + full CI xanh (75/75 file, 419/419 test, build OK, `284,3 KB gzip`, `leakedInRoot: []`) — **dừng báo cáo chờ chủ dự án duyệt GĐ 3**. *(PR-05, R4)*

*Kiểm chứng GĐ 3:* Bộ ảnh `mf_gallery=1` 10 loài, ảnh cá thật ở pha `SHOWING`, ảnh `DiaryPanel` (trống + có cá theo ngày + VI/EN), kết quả unit test dữ liệu & `i18n.test.ts`, bằng chứng 4 luồng trình duyệt.

---

### Giai đoạn 4: Không khí 4 buổi, âm thanh CC0, tối ưu & hoàn thiện

- [x] **4.1** Kích hoạt hệ thống 4 buổi theo giờ thiết bị (`core/atmosphere.ts`: `dawn 05–07`, `day 07–17`, `dusk 17–19`, `night 19–05`) đọc lại mỗi tick + nội suy mượt 10 phút đầu (`B7`, `AV-11`) + sương bình minh + trăng, vệt trăng, sao, đom đóm (`20/40/60`) + phao dạ quang ban đêm (`B5`, `AV-10`) + phản chiếu mức Trung bình thích ứng 4 buổi + unit test `tests/unit/mini-fishing-atmosphere.test.ts` (6 test, đủ 8 mốc giờ biên). *(PR-06, AV-10, AV-11, B5, B7)*
- [x] **4.2** Tìm, kiểm chứng giấy phép từng file và biên tập 5 bản thu **CC0 / Public Domain** thật (`amb_water`, `amb_dawn`, `amb_day`, `amb_dusk`, `amb_night` từ Wikimedia Commons / PDsounds.org & OpenGameArt, tổng **`921,4 KB`** ≤ `1,5 MB`, lặp mượt equal-power crossfade, đã nghe duyệt trực tiếp). Nạp qua `FileAmbientBackend` crossfade `3 s` + tự fallback êm sang `SynthAmbientBackend` khi offline và ghi đầy đủ `public/games/mini-fishing/CREDITS.md`. *(PR-07, AV-40..AV-43)*
- [x] **4.3** Hoàn thiện `SettingsPanel.tsx` (nút bánh răng tròn gọn cạnh Nhật kí ở `IDLE`, Đồ họa Tự động/Thấp/Trung bình/Cao + Âm thanh Bật/Tắt `B8`, lưu `localStorage` bọc `try/catch`, đóng bằng X/nền/`Esc` trả focus) và `RotateOverlay.tsx` (nhắc xoay dọc & tạm dừng toàn diện khi `(orientation: landscape) and (pointer: coarse) and (max-height: 500px)` `B13`). *(PR-08, B8, B13)*
- [x] **4.4** Tối ưu giảm draw calls `153 → 53` ở cả 3 mức (instancing mây/hoa súng + gộp hình học tĩnh cần/máy câu), đo hiệu năng (`53` DC · `55k/74k/94k` tam giác, `293,4 KB gzip`, `leakedInRoot: []`), kiểm tra bộ nhớ 10 vòng thả câu & 10 vòng vào/ra trang (`TK-22`, luôn đúng 1 `<canvas>`), xác nhận `allowDebug=false` ở production, chụp đủ 4 buổi + giao buổi `17:05` trên `360×800`, `390×844`, `1440×900` (0 lỗi/cảnh báo console) + full CI xanh (76/76 file, 425/425 test, build OK) — **dừng báo cáo chờ chủ dự án duyệt GĐ 4** *(phần test máy thật Android/iOS Safari & Vercel Preview thực hiện sau khi bạn duyệt/push)*. *(TK-20..TK-22, `06` GĐ 4)*
- [x] **4.5 [Sau khi chủ dự án duyệt GĐ 4]:** Thêm card **"Mini Fishing"** song ngữ vào `src/components/games/games-hub-view.tsx` (`Q3`, `B11`, không đụng `[☰ MENU]`) kèm ảnh bìa `src/assets/images/games/minifishing.webp` (`512×512`, `69,8 KB`) và 4 key i18n `hub.miniFishing*` VI/EN; kiểm chứng Chrome luồng thật đã đăng nhập `/games` (VI `1440×900`, EN `390×844`) → `/games/mini-fishing` (toàn màn hình) → `/games` (0 lỗi/cảnh báo console); full CI xanh (76/76 file, 425/425 test, build OK, `293,4 KB gzip`, `leakedInRoot: []`). Sẵn sàng merge lên `main` khi có lệnh (`Q9`).

---

### Giai đoạn 5: Nâng chất lượng cây cối, bờ hồ Cozy Anime vẽ tay & Tinh chỉnh hình ảnh

**Quyết định đã chốt với chủ dự án (31/12/2026):**
- **Giữ nguyên cần câu có máy cổ điển ở góc dưới phải, KHÔNG làm bàn tay** (và không làm tay trái nắm dây khi khoe cá). Giữ nguyên hoạt ảnh máy câu và tiếng thu dây.
- Đã cập nhật đồng bộ đặc tả (`README.md` B6, `04-hinh-anh-am-thanh.md` AV-03/mục 2/6/7/10, `06-lo-trinh-nghiem-thu.md` tiêu chí số 3) thành *"cần câu có máy ở góc dưới phải, không có bàn tay"* (không sửa `00-mo-ta-goc.md`).
- Triển khai theo **2 vòng** (bỏ Vòng 2 bàn tay): **Vòng 1** làm đoạn bờ mẫu + sửa mục 7, 9, 10 → chờ duyệt → **Vòng 2** áp dụng cho toàn cảnh (thêm dừa nghiêng, liễu rủ, chuối, nhiều lũy tre đa dạng).
- **Đoạn bờ mẫu phải thấy rõ trên cả điện thoại dọc (`390×844`, `360×800`) lẫn desktop (`1917×949`)**, giữ R1–R7, không đụng logic game, giữ ngân sách `05` mục 5; mức **Thấp** chỉ dùng billboard cho cây.

#### Vòng 1: Đoạn bờ mẫu & Sửa mục 7, 9, 10 *(Đã hoàn tất — Chờ duyệt trước khi sang Vòng 2)*
- [x] **5.1** Cập nhật đặc tả (`README.md`, `04`, `06`, `PLAN.md`) & chụp ảnh đối chiếu **trước** ở `1917×949`, `390×844`, `360×800` kèm số đo draw calls / tam giác / FPS (`48` DC · `55k/74k/94k` tam giác).
- [x] **5.2** Xây hình học đường bờ chung `core/shorelineCurve.ts` (dùng đồng nhất giữa CPU đặt cây/đá/rễ/cỏ và shader mặt nước), dựng đoạn bờ đất thấp uốn lượn + cỏ rủ xuống nước + đá & rễ + mép nước sẫm màu và bóng phản chiếu sát bờ; bỏ toàn bộ tán khối cầu và bụi cây nổi trên nước; thêm unit test `tests/unit/mini-fishing-foliage-and-shore.test.ts` (3 test) khẳng định 0 vật thể đứng trên nước và cả lũy tre lẫn cây tán rộng đều nằm gọn trong khung `390×844`, `360×800`, `1917×949`.
- [x] **5.3** Dựng 3 lớp chiều sâu cây phong cách tranh nền Cozy Anime vẽ tay (`foliageTextures.ts`, `foliageGeometry.ts`, `LakeEnvironment.tsx`, bổ sung đầy đủ key màu 4 buổi trong `config/palettes.ts` & `core/atmosphere.ts`):
  - Xa dưới chân núi: 2 lớp rặng cây vẽ Canvas (`1024×256`), viền ngọn cây không đều, càng xa càng nhạt và ngả lam theo sương.
  - Giữa (bờ đối diện, thấy rõ cả trên `390×844` lẫn `1917×949`): 1 cây tán rộng thấy rõ thân, cành chạc chữ V, rễ bám bờ; tán ghép từ thẻ lá vẽ code (`InstancedBufferGeometry`, `alphaTest`, pháp tuyến hướng ra từ tâm tán, đỉnh sáng ngả vàng, phần khuất ngả xanh lam).
  - Gần (mép trái-giữa, thấy rõ trên cả `390×844` lẫn `1917×949`): 1 lũy tre với thân tre đốt uốn xòe + thẻ lá tre mảnh lay gió bằng vertex shader.
  - Mức **Thấp**: chỉ dùng billboard vẽ Canvas mã hóa ánh sáng theo 4 buổi (`53` DC, `24k` tam giác).
- [x] **5.4** Sửa mục 7, 9, 10: phao to gấp ~1,5 lần (`floatModel.ts`, `LineAndFloat.tsx`) với đầu phao cam đỏ `#FF5A36` rõ hơn; giảm độ méo bóng phản chiếu lau sậy ở gần camera & bỏ hoàn toàn đường sáng mảnh gần bờ xa thay bằng mép nước sẫm màu theo đúng đường bờ thực (`WaterSurface.tsx`); giảm lau sậy ~1/3 (`25/43/64`) với cao thấp và độ nghiêng đa dạng; phóng to icon mồi lên `24px` vẫn giữ gọn 1 hàng trên `360×800` (`BaitPicker.tsx`).
- [x] **5.5** Kiểm chứng đầy đủ trên trình duyệt Chrome (`390×844`, `360×800`, `1917×949`, `844×390` chạm cảm ứng; `06:00`, `07:05`, `12:00`, `18:00`, `22:00`; 3 mức Thấp/Trung bình/Cao; đủ 5 luồng E2E gồm cắn không tiếng + `MutationObserver` nút `KÉO CẦN` bất biến 100%, thu sớm, cá thoát, ẩn tab, cài đặt + tải lại; soi phóng to 2 vòng sửa hết hướng mặt bờ đất, độ xòe lũy tre, mép rặng xa, billboard tre xanh và hàng mồi 360px; 0 lỗi/cảnh báo console; full CI `77/77` file · `428/428` test xanh, `VERCEL_ENV=preview npm run build` OK `304,9 KB gzip`, `leakedInRoot: []`) → gửi bảng báo cáo trước/sau chờ duyệt. *(Lưu ý: `npm run start` local bị chặn bởi fail-fast `env.ts` yêu cầu HTTPS/SMTP/Turnstile thật — báo cáo rõ ở mục chưa kiểm chứng được.)*

#### Vòng 2: Áp dụng toàn cảnh *(Chỉ làm sau khi duyệt Vòng 1)*
- [ ] **5.6** Mở rộng toàn bộ đường bờ hồ với nhiều lũy tre, dừa nghiêng ra mặt nước, liễu rủ, chuối — không hai cụm nào giống hệt (đổi cỡ, góc xoay, sắc xanh), giữ ngân sách hiệu năng 3 mức và mức Thấp chỉ dùng billboard.
- [ ] **5.7** Kiểm chứng đầy đủ tương tự Vòng 1 trên trình duyệt & bản build local + full CI xanh → báo cáo hoàn tất.

---

## 6. Rủi ro và cách giảm thiểu

| Rủi ro | Mức độ | Cách giảm thiểu |
|---|---|---|
| **Rớt cuộc gọi WebRTC âm thầm** nếu đặt game ngoài `(dashboard)` (2a) | Cao | Dùng **2b-fullscreen**: giữ route trong `(dashboard)` để `CallProvider` & `RealtimePresenceProvider` không bị unmount; chỉ ẩn `AppTopBar`/padding/`FloatingMessagesLauncher` bằng `AppShellChrome`. |
| **Chặn đăng nhập `403 ORIGIN_MISMATCH` trên Vercel Preview** do `ALLOWED_ORIGINS` không chứa URL nhánh Preview | Cao | Chọn phương án **E1** (chỉ mở `VERCEL_BRANCH_URL`/`VERCEL_URL` khi `VERCEL_ENV === 'preview'` trong `env.ts`, giữ nguyên 100% Production), hoặc E2/E3 theo quyết định của chủ dự án. |
| **Xung đột peer dependency có sẵn của `eslint@10.15.0`** khi chạy `npm install` thêm gói | Trung bình | Kiểm tra trước khi cài (không dùng `--force`/`--legacy-peer-deps`). Nếu npm 11 chặn do `eslint-config-next`, báo dừng và thống nhất hướng xử lý trước khi chạm `package.json`. |
| **Vượt ngân sách 500 KB gzip (`TK-20`)** do import rộng `@react-three/drei` hoặc asset | Trung bình | Chỉ import đích danh `Line` và `PerformanceMonitor` (kiểm tree-shaking trong `.next/static/chunks/`); không dùng WASM decoder; chỉ nạp 1 weight `Baloo 2 700`; đo kích thước chunk thực tế từ GĐ 0. |
| **Vi phạm các test guard bảo mật của Tomato** (`console.*`, export hàm chữ thường trong `'use client'`, từ kỹ thuật trong i18n, CSP `style-src-elem`) | Trung bình | Đưa vào checklist từng giai đoạn và chạy `npm test` toàn repo sau mỗi mốc; dùng `Sentry.captureException` thay `console.error`; dùng Tailwind/CSS file thay vì inline `<style>`. |
| **Hiệu năng & planar reflection trên Safari iOS / Android tầm thấp** | Trung bình | Planar reflection 0.5× chỉ bật ở mức **Cao** (có kiểm FBO fallback mượt xuống mức Trung bình nếu thiết bị không hỗ trợ); `PerformanceMonitor` tự hạ mức khi FPS < 27 kéo dài (trừ khi `BITING`); dừng render khi ẩn tab; bắt buộc test thực tế trên iPhone + Android ở GĐ 4. |
| **Rò rỉ bộ nhớ GPU / `AudioContext` khi vào/ra trang nhiều lần** | Trung bình | Quản lý vòng đời tập trung: gọi `.dispose()` cho mọi geometry, material, `CanvasTexture`, `WebGLRenderTarget` và đóng `AudioContext` khi unmount; kiểm chứng 10 chu kỳ vào/ra ở GĐ 1 & GĐ 4 (`TK-22`). |
| **Nguồn âm thanh nền CC0 thật ở GĐ 4 khó đồng nhất âm sắc hoặc yêu cầu login** | Thấp–TB | `audioManager` tách rõ `SynthAudioBackend` và `FileAudioBackend` từ đầu; ưu tiên Wikimedia Commons & OpenGameArt gắn nhãn CC0 rõ ràng, kiểm từng file và gửi link dự phòng cho chủ dự án nếu nguồn bị chặn tải tự động; mọi bản tạm ghi rõ theo `AV-43`. |
| **Thư mục `skills/` untracked ở máy local làm fail `lint` & `format:check`** | Thấp | Đã diff xác nhận 448/448 file trùng `.agents/skills/`; chủ dự án tự xóa trước khi triển khai để lệnh CI local xanh sạch 100%. |
