# Mini Fishing — Tài liệu bàn giao dự án (Handover Guide)

> **Cập nhật lần cuối:** 2026-12-31  
> **Nhánh Git đang làm việc:** `feature/mini-fishing` *(đang có thay đổi chưa commit — **TUYỆT ĐỐI KHÔNG** chạy `git commit`, `git push`, `git tag` khi chưa có lệnh rõ ràng từ chủ dự án)*  
> **Mốc hiện tại:** **ĐÃ HOÀN TẤT Giai đoạn 0–4.5 & Giai đoạn 5 Vòng 1 (Đoạn bờ mẫu Cozy Anime vẽ tay + Sửa mục 7, 9, 10; chờ chủ dự án duyệt trước khi mở rộng toàn cảnh Vòng 2)** — full CI 77/77 file · 428/428 test, `VERCEL_ENV=preview` build OK, bundle `304,9 KB gzip`, `leakedInRoot: []`, dev `53/55/55` DC & `24k/30k/33k` tam giác (`-58%` đến `-67%` tam giác so với GĐ 4).  
> **Bước tiếp theo:** Chờ chủ dự án duyệt đoạn bờ mẫu Vòng 1 → áp dụng toàn cảnh Vòng 2 (thêm nhiều lũy tre, dừa nghiêng, liễu rủ, chuối) → commit/push Preview trên điện thoại thật khi có lệnh.

---

## 1. Thứ tự đọc bắt buộc cho Agent mới

Trước khi đề xuất hay viết bất kỳ dòng code nào, Agent tiếp nhận **phải** đọc:

1. `AGENTS.md` — Toàn bộ bất biến kiến trúc, bảo mật, UI song ngữ và quy chuẩn CI của Tomato.
2. `docs/mini-fishing/README.md` — 7 luật bất biến (**R1–R7**), thứ tự ưu tiên khi mâu thuẫn, danh sách B1–B13.
3. **`docs/mini-fishing/HANDOVER.md`** *(file này)* — Hiện trạng thực tế từng file, các quyết định đã thay đổi so với đặc tả gốc, các bẫy CI ẩn của Tomato và bản thiết kế chi tiết cho Giai đoạn 2–4.
4. `docs/mini-fishing/PLAN.md` — Kế hoạch chi tiết & bảng kiểm tiến độ từng đầu việc GĐ 0–4.
5. Các file đặc tả tương ứng giai đoạn sắp làm:
   - Giai đoạn 2: `docs/mini-fishing/02-gameplay.md`, `04-hinh-anh-am-thanh.md` (mục 6, 7, 9), `05-ky-thuat.md`, `06-lo-trinh-nghiem-thu.md`.
   - Giai đoạn 3: `docs/mini-fishing/01-san-pham.md`, `03-du-lieu.md`, `04-hinh-anh-am-thanh.md` (mục 7, 10).
   - Giai đoạn 4: `docs/mini-fishing/04-hinh-anh-am-thanh.md` (mục 3, 9, 10), `05-ky-thuat.md` (mục 5), `06-lo-trinh-nghiem-thu.md`.

---

## 2. Toàn bộ quyết định đã chốt (Không hỏi lại)

### 2.1. Quy tắc làm việc với chủ dự án
- **Làm tuần tự từng giai đoạn**, hết mỗi giai đoạn dừng lại báo cáo theo đúng 4 mục:
  1. **Đã làm**
  2. **Bằng chứng** (lệnh đã chạy & kết quả, ảnh/test, link Preview nếu có)
  3. **Chưa kiểm chứng được** (báo cáo trung thực)
  4. **Cần bạn quyết định**
- **KHÔNG** `git commit`, `git push`, `git tag`, **KHÔNG** đẩy production, **KHÔNG** sửa biến môi trường/cấu hình Vercel, **KHÔNG** nâng/hạ React hay Next.js khi chưa được đồng ý.
- **KHÔNG** xóa thư mục `skills/` ở root và **KHÔNG** sửa `.gitignore` / `eslint.config.mjs` / `.prettierignore` để bỏ qua `skills/` (đã đối chiếu SHA-256: 448/448 file trong `skills/` trùng từng byte với `.agents/skills/`; chủ dự án sẽ tự dọn).
- **Không tự thêm tính năng ngoài đặc tả.** Khi chủ dự án bảo tự kiểm tra trên trình duyệt thì không cần mở trình duyệt kiểm tra thay; còn ở cổng chốt cuối mỗi giai đoạn cần đảm bảo đầy đủ bằng chứng theo yêu cầu.
- Ngôn ngữ trao đổi: **tiếng Việt tự nhiên, súc tích**. UI end-user song ngữ `vi` (mặc định) / `en`, **0% từ kỹ thuật**.

### 2.2. Quyết định sản phẩm & kỹ thuật (Q1–Q9, B1–B13, C1–C5, D, E1)
| Nhóm | Quyết định đã chốt |
|---|---|
| **Q1 (Auth)** | Chỉ người đã đăng nhập Tomato (`resolveServerAuthState()` → redirect `/login?next=%2Fgames%2Fmini-fishing`). |
| **Q2 (Layout)** | **Toàn màn hình `100dvh` theo phương án `2b-fullscreen`**: giữ route BÊN TRONG `src/app/(dashboard)/` để **không** unmount `CallProvider` / `RealtimePresenceProvider` / `ChatStoreProvider` (tránh rớt cuộc gọi WebRTC âm thầm); `AppShellChrome` ẩn `AppTopBar`, padding `<main>` và `FloatingMessagesLauncher` tại `/games/mini-fishing`. |
| **Q3 (Lối vào)** | Ẩn ở GĐ 0–3 (**B11**). Chỉ sau khi chủ dự án **duyệt GĐ 4** mới thêm 1 card song ngữ `"Mini Fishing"` vào `/games` (`src/components/games/games-hub-view.tsx`). **Không đụng `[☰ MENU]`**. |
| **Q4 (Nhật kí)** | Client-only **IndexedDB** (`tomato-mini-fishing`, v1, thư viện `idb`), tách theo `userKey = authState.user.public_id` (UUIDv4, tuyệt đối không UUIDv7), **không thêm API/DB**. Sinh `catchId = crypto.randomUUID()` ngay lúc chuyển `HOOKED → SHOWING` và ghi bằng `store.put()` (idempotent, không bao giờ ghi trùng). |
| **Q5 (Cá thoát)** | Hết cửa sổ cắn: phao bật nổi lại (0,5 s), dây giữ nguyên dưới nước, chờ tiếp ở tick kế; **không mất mồi, không thông báo**. |
| **Q6 (Cân bằng)** | Giữ `0,5%/giây` (`BALANCE.baseBiteChance = 0.005`) và cửa sổ `4–6 giây` (`BALANCE.biteWindowS = [4, 6]`), không pity timer (`GP-12`). |
| **Q7 (Màn hình)** | Thiết kế **điện thoại màn hình dọc trước** (`390×844`, `360×800`), desktop (`1440×900`) tự thích ứng. |
| **Q8 (Model 3D)** | 100% dựng bằng code + asset ngoài chỉ **CC0** (tải về repo, không hotlink). **Không dùng WASM decoder** (Draco/KTX2/meshopt) để giữ nguyên CSP production chặt của Tomato. |
| **Q9 (Release)** | Phát hành lên `main` chỉ sau khi duyệt GĐ 4. |
| **B1–B13** | **Giữ đủ 13/13**, riêng **B6 đã cập nhật theo quyết định mới của chủ dự án ở GĐ 1**: giữ bối cảnh hồ quê Việt Nam (lũy tre, lau sậy, hoa súng, núi xa) và phao thân dài VN, nhưng **BỎ HOÀN TOÀN BÀN TAY/CÁNH TAY**, thay bằng **cần câu tre/gỗ có máy câu tròn cổ điển (bản ốp đỏ mận/đồng, ống cước trắng ngà, tay quay vàng xoay thật), 5 khoen dẫn dây kim loại, đầu cần đỏ ruby và dây câu luồn liên tục qua khoen**. |
| **C1 (Âm thanh)** | **8 SFX** (`ui_tap`, `cast`, `float_plop`, `bite`, `line_tension`, `retrieve`, `fish_out`, `fish_flap`) dùng **Web Audio API tổng hợp thủ tục** (`SynthAudioBackend`). **5 âm nền** (`amb_water`, `amb_dawn`, `amb_day`, `amb_dusk`, `amb_night`): GĐ 1–3 dùng tổng hợp tạm; **GĐ 4** đổi sang **bản thu CC0 thật** (≤ 1,5 MB tổng, từ nguồn không cần login như Wikimedia Commons / OpenGameArt hoặc gửi link CC0 cho chủ dự án tự tải, ghi đủ `public/games/mini-fishing/CREDITS.md`). `audioManager` phải chuyển qua lại được giữa nguồn tổng hợp và file mà không sửa logic game. |
| **C2 (Font)** | `@fontsource/baloo-2@6.0.1` duy nhất weight `700` (`latin-700.css` + `vietnamese-700.css`), chỉ import trong chunk lazy của game, preload ở màn tải (`LoadingScreen`). Nội dung dùng `Be Vietnam Pro` sẵn có. |
| **C3–C4 (Test)** | Không cài Playwright. Dùng **Vitest** (`tests/unit/mini-fishing-*.test.ts`) + kiểm thử trình duyệt. Có route harness dev-only **`/dev/mini-fishing-harness`** trả `404` (`notFound()`) ở cả Preview & Production (`NODE_ENV !== 'development'`). Test đăng nhập thật ở local dùng Docker + 2 biến trong `.env.local`: `MF_TEST_EMAIL` và `MF_TEST_PASSWORD`. |
| **D (Phản chiếu & nút)** | Planar reflection nửa độ phân giải tự viết cho mức **Cao**, ảnh dựng sẵn cho **Trung bình**, gradient Fresnel cho **Thấp**; **cả 3 mức đều có bóng phản chiếu phao**. Nút quay về đưa về `/games`, nhãn giống Sudoku/Flappy Orbs (`Trò chơi` / `Games`). |
| **E1 (Preview login)** | Đã triển khai trong `src/core/config/env.ts`: chỉ khi `VERCEL_ENV === 'preview'` mới tự bổ sung `VERCEL_BRANCH_URL` và `VERCEL_URL` vào `ALLOWED_ORIGINS` (Production không đổi 1 byte nào). |

---

## 3. Công nghệ, phiên bản gói & kiến trúc đã triển khai

### 3.1. Stack của Tomato (host app)
- **Next.js `16.4.6`** (App Router, Turbopack, dùng `src/proxy.ts` thay `middleware.ts`)
- **React `19.3.1`** (bật React Compiler trong ESLint!)
- **TypeScript `6.0.2`** (`strict: true`, `noUncheckedIndexedAccess`, `noImplicitOverride`)
- **Tailwind CSS `4.3.5`**, **Vitest `5.1.1`**, **`@sentry/nextjs@11.16.0`**, **`@fontsource/be-vietnam-pro`**

### 3.2. Các package đã cài thêm cho Mini Fishing (phiên bản chính xác)
| Package | Phiên bản | Mục đích & lưu ý quan trọng |
|---|---|---|
| `three` | `0.182.0` | **Đã chốt hạ từ `0.187.0` xuống `0.182.0`** để loại bỏ cảnh báo `[warn] THREE.Clock: This module has been deprecated` từ `@react-three/fiber@9.8.2` (giữ console đạt tuyệt đối 0 cảnh báo). **Không tự nâng lên `>= 0.183` khi R3F chưa bỏ `THREE.Clock`.** |
| `@types/three` *(devDep)* | `0.182.0` | Khớp đúng phiên bản `three`. |
| `@react-three/fiber` | `9.8.2` | R3F v9 tương thích React 19. |
| `@react-three/drei` | `10.7.9` | **Chỉ import đích danh** `{ Line, PerformanceMonitor }` để tree-shaking gọn nhẹ. |
| `zustand` | `5.1.1` | Store sự kiện game; `useFrame` đọc `useFishingStore.getState().runtime` (0 re-render/frame). |
| `idb` | `8.0.4` | Wrapper nhẹ cho IndexedDB (dùng ở GĐ 3 cho `diaryRepo.ts`). |
| `@fontsource/baloo-2` | `6.0.1` | Chỉ import `latin-700.css` + `vietnamese-700.css` trong `src/games/mini-fishing/index.tsx`. |

### 3.3. Hiện trạng kích thước bundle & hiệu năng (đã đo sau GĐ 5 Vòng 1)
- Tổng chunk tải lười riêng của game (so với `/games/sudoku`): **`304,9 KB gzip`** (`+11,5 KB` so với GĐ 4 sau khi thêm đường bờ chung, toàn bộ bộ vẽ Canvas 3 lớp cây/lá/vỏ cây/billboard và hình học thân/cành/rễ/đá/cỏ; ngưỡng `TK-20`: ≤ `500 KB gzip` — còn dư `195,1 KB`).
- Rò rỉ vào `rootMainFiles` của Tomato: **`leakedInRoot: []`** (0 byte ảnh hưởng route khác, đạt `TK-02` & `R7`).
- Tổng dung lượng 5 tệp âm thanh CC0 / Public Domain tĩnh (`public/games/mini-fishing/audio/`): **`921,4 KB`** (`0,90 MB` ≤ ngưỡng `1,5 MB`).
- **Số đo 3 mức đồ họa ở dev (`1917×949`, `day 12:00`, Chrome trên máy Windows — sau khi thay tán khối cầu bằng thẻ lá `InstancedBufferGeometry` & billboard mức Thấp):**
  - **Thấp (`low`, 100% billboard cho cây):** `53` draw calls (≤ 60), `24k` tam giác (≤ 60k, giảm từ `55k`), `20` đom đóm, `DPR max 1`.
  - **Trung bình (`medium`):** `55` draw calls (≤ 90), `30k` tam giác (≤ 120k, giảm từ `74k`), `40` đom đóm, `DPR max 1.5`, phản chiếu baked thích ứng 4 buổi.
  - **Cao (`high`):** `55` draw calls (≤ 130), `33k` tam giác (≤ 220k, giảm từ `94k`), `60` đom đóm, `DPR max 2`, phản chiếu planar FBO trực tiếp (giảm độ méo lau sậy gần camera).
- **Kiểm chứng vòng đời bộ nhớ (`TK-22`, `1440×900`, mức Cao):**
  - 10 vòng thả → chờ → thu sớm: hoàn tất 10/10, luôn đúng 1 `<canvas>`, heap `37,31 MB → 53,49 MB` (tăng ban đầu do giải mã AudioContext + MP3 lần đầu rồi ổn định).
  - 10 vòng rời/vào lại `/dev/mini-fishing-harness?mf_quality=high`: luôn đúng 1 `<canvas>`, 0 lỗi WebGL, heap dạng răng cưa thu hồi GC đều (`37,06 MB → 37,88 MB → 36,80 MB → 45,28 MB → 54,70 MB → 95,61 MB`).
- **Kiểm chứng trình duyệt GĐ 4 (`360×800`, `390×844`, `1440×900`, `844×390` touch):** đủ 4 buổi + giao buổi `17:05 (50%)`, 5 MP3 trả HTTP `200`, `SettingsPanel` lưu & khôi phục sau reload + `Esc` trả focus, `RotateOverlay` hiện/ẩn động khi xoay ngang/dọc, **0 lỗi & 0 cảnh báo console**.

### 3.4. Kiến trúc vòng lặp 3D & thứ tự `useFrame` (rất quan trọng!)
R3F sẽ **TẮT auto-render** nếu có bất kỳ `useFrame` nào dùng priority **dương (`> 0`)**. Hiện tại toàn bộ pipeline dùng priority `<= 0` chạy chặt theo thứ tự:

1. **`CameraRig.tsx` (`priority: -3`):** Gọi `useFishingStore.getState().tick(delta)`, thu thập thụ động `fps`/`drawCalls`/`triangles` vào `runtime.debugMetrics` (0 cấp phát/render), áp dụng rung camera nhẹ `<= 0,3°` (tắt khi `prefers-reduced-motion`), cập nhật `camera.updateMatrixWorld()`.
2. **`FishingRodRig.tsx` (`priority: -2`):** Khóa cần + máy câu vào tọa độ camera, cập nhật `runtime.rodBend` (gồm `0,15–0,25` ở `BITING` và `0,42–0,85` theo cân nặng tuyệt đối `B12` ở `HOOKED`), quay `crankGroupRef` & `spoolMeshRef` theo `runtime.reelSpinRad`, biến dạng đỉnh thân cần tại chỗ (`updateFlexibleRodBlankGeometry`), căn 5 khoen + đầu cần ruby dọc spline cong, xuất 7 tọa độ thế giới `[spoolExit, guide0..4, tipTop]` vào `runtime.rodLineWorld` và `runtime.rodTipWorld`.
3. **`LineAndFloat.tsx` + `FishRig.tsx` (`priority: -1`, theo thứ tự mount):** `LineAndFloat` di chuyển phao VN (`LatheGeometry`) theo pha (`CASTING`/`WAITING` + nảy `0,5 s` khi cá thoát/`BITING` nhúng rõ `0,6 s` đầu + chìm + giật/`HOOKED` `3,6 s` dưới nước + `0,9 s` phá nước/`SHOWING`/`RETRIEVING`), xuất tọa độ miệng cá `runtime.fishMouthWorld`, cập nhật bộ đệm `Line2` **tại chỗ với 0 cấp phát/frame**, cập nhật 14 giọt nước bắn. `FishRig` gắn đúng loài thật (`ProceduralFishMesh`, pre-warm ngay từ lúc `BITING`) vào `runtime.fishMouthWorld` với tỷ lệ `AV-30` + 10 giọt nước rỏ từ vây/đuôi cá, ẩn khỏi planar reflection khi ở `SHOWING` (`userData.inWater = false`).
4. **`WaterSurface.tsx` (`priority: 0`, mặc định):** Trên mức **Cao**, gọi `renderPlanarWaterReflection` (ẩn `layer-1-fishing-rod`, `layer-3-water`, ẩn `layer-2-line-and-float` và `layer-2b-fish` khi `userData.inWater !== true`, phản chiếu camera qua mặt phẳng `y = 0`, cắt `y < -0.012`, render ra FBO tỷ lệ `0.62×` có lọc mềm 5-tap); cập nhật đồng bộ uniform `uTime`, `uFloatPos`, `uRipples[6]` và `uReflectionMode` (`0=low`, `1=medium`, `2=high`). Sau đó R3F tự thực hiện pass render chính.

---

## 4. Danh sách đầy đủ toàn bộ file đã sửa / tạo mới (Verified `git status`)

### 4.1. File có sẵn của Tomato đã sửa (15 file)
- `AGENTS.md` — Thêm 1 dòng trỏ tới `docs/mini-fishing/README.md`, `PLAN.md`, `HANDOVER.md`.
- `package.json`, `package-lock.json` — Thêm 7 gói nêu ở mục 3.2.
- `src/core/config/env.ts` + `tests/unit/env.test.ts` — Mở `ALLOWED_ORIGINS` cho `VERCEL_BRANCH_URL`/`VERCEL_URL` duy nhất khi `VERCEL_ENV === 'preview'` (`E1`).
- `src/components/layout/app-shell.tsx` — Giữ nguyên `<div className="flex min-h-dvh flex-col">` (bắt buộc cho test tĩnh) và bọc `<AppShellChrome>`.
- `src/components/messages/chat-store-context.ts` — `shouldRenderFloatingMessagesWidget` trả `false` cho `/games/mini-fishing`.
- `src/proxy.ts` — Matcher bỏ qua file tĩnh dưới `games/mini-fishing/.+\.(glb|gltf|ktx2|wasm|mp3|m4a|ogg|wav|webp|png|jpg|jpeg|svg|md)$`, vẫn giữ nguyên CSP/nonce cho trang `/games/mini-fishing`.
- `src/lib/i18n/messages/{vi,en}/{common,games}.ts`, `src/lib/i18n/formatters.ts`, `tests/unit/i18n.test.ts` — Bộ từ điển song ngữ đầy đủ (0% từ kỹ thuật) & tiêu đề tab `Mini Fishing · Tomato` (GĐ 4.5 thêm `hub.miniFishingOpenAria/ImageAlt/Title/Subtitle`).
- `src/components/games/games-hub-view.tsx` — *(GĐ 4.5)* Thêm card thứ 3 "Mini Fishing" dẫn tới `/games/mini-fishing` (không đụng `[☰ MENU]`).

### 4.2. File tạo mới
**Ảnh bìa hub (GĐ 4.5):**
- `src/assets/images/games/minifishing.webp` — Ảnh bìa `512×512` (`69,8 KB`) cho card `/games` (ghi chú nguồn trong `public/games/mini-fishing/CREDITS.md`).

**Tích hợp shell & route:**
- `src/components/layout/app-shell-routes.ts` — `isFullscreenAppRoute(pathname)`.
- `src/components/layout/app-shell-chrome.tsx` — Ẩn header & padding trên route toàn màn hình.
- `src/app/(dashboard)/games/mini-fishing/page.tsx` — Server Component xác thực (`resolveServerAuthState`), truyền `userKey={authState.user.public_id}`, `locale`, `allowDebug`, `copy`.
- `src/app/(dashboard)/games/mini-fishing/mini-fishing-client-loader.tsx` — `next/dynamic(..., { ssr: false })` tải lười `MiniFishingGame`.
- `src/app/dev/mini-fishing-harness/page.tsx` — Harness dev-only (`isDevHarnessEnabled(process.env.NODE_ENV)` → `notFound()` ở Preview/Prod).

**Module game `src/games/mini-fishing/` (59 file) & tài nguyên tĩnh `public/games/mini-fishing/` (6 file):**
- *(GĐ 5 Vòng 1 — 3 file mới)* `core/shorelineCurve.ts` (đường bờ uốn lượn dùng chung giữa CPU và shader nước, bố cục bờ mẫu thấy rõ cả `390×844` lẫn `1917×949`), `scene/procedural/foliageTextures.ts` (toàn bộ texture thẻ lá tán rộng, lá tre mảnh, vỏ cây, đốt tre, 2 lớp rặng cây xa & billboard mức Thấp vẽ bằng Canvas có giãn màu chống viền đen), `scene/procedural/foliageGeometry.ts` (bờ đất thấp, rặng cây xa cong, thân/cành/rễ cây tán rộng, thân tre đốt có cành mảnh, cỏ rủ, đá rêu và `InstancedBufferGeometry` thẻ lá với pháp tuyến tâm tán).
- `public/games/mini-fishing/audio/amb_{water,dawn,day,dusk,night}.mp3` (`921,4 KB` tổng) + `public/games/mini-fishing/CREDITS.md` — 5 vòng lặp thiên nhiên CC0 / Public Domain liền mạch.
- `index.tsx` — Component gốc `<MiniFishingGame />`, tải font `Baloo 2 700`, khởi tạo & dọn sạch `FishingAudioManager` (`FileAmbientBackend` crossfade `3 s` theo `period`) + `ScreenWakeLockController`, khôi phục mồi/đồ họa/âm thanh (`settingsStorage`), đọc/ghi nhật kí IndexedDB theo `userKey` (`diaryRepo`), hợp nhất tạm dừng theo `visibilitychange` (`B1`) + `matchMedia` xoay ngang điện thoại (`B13`), quản lý `DiaryPanel`, `SettingsPanel`, `RotateOverlay`, `DebugOverlay`.
- `core/atmosphere.ts` — Bộ tính khí quyển 4 buổi thuần TS với nội suy mượt 10 phút đầu (`B7`/`AV-11`, 0 cấp phát/frame).
- `audio/fileAmbientBackend.ts` — Nạp lười & lặp 5 MP3 thiên nhiên với crossfade `3 s` khi đổi buổi, tự fallback êm sang `SynthAmbientBackend` khi offline (`C1`).
- `ui/SettingsPanel.tsx` (Đồ họa `auto/low/medium/high` + Âm thanh `on/off` lưu `localStorage`, `Esc` trả focus) & `ui/RotateOverlay.tsx` (`B13`).
- Cùng toàn bộ 52 file cốt lõi từ GĐ 0–3 (`config/{balance,baits,species,palettes,quality}`, `core/{types,rng,timeOfDay,catch,dateKey,bite,stateMachine,wakeLock,cameraProjection,debugGate,waterWaves}`, `data/{diaryRepo,settingsStorage}`, `audio/{audioTypes,synthBackend,audioManager}`, `store/fishingStore`, `scene/{webglSupport,FishingCanvas,CameraRig,SkyLayer,LakeEnvironment,WaterSurface,LineAndFloat,FishRig,ModelGalleryScene}`, `scene/procedural/{FishingRodRig,rodGeometry,rodTextures,floatModel,fishGeometry,fishTextures,ProceduralFishMesh,sceneHelpers,toonMaterial}`, `ui/{copyTypes,LoadingScreen,ErrorScreen,MiniFishingErrorBoundary,PullButton,BaitIcons,BaitPicker,DiaryPanel,StageOneHud,DebugOverlay}`).

**Unit tests (7 file mới — tổng 41 test Mini Fishing):**
- `tests/unit/mini-fishing-debug-and-harness.test.ts` (6 test)
- `tests/unit/mini-fishing-state-machine.test.ts` (4 test)
- `tests/unit/mini-fishing-bite-and-mechanics.test.ts` (11 test)
- `tests/unit/mini-fishing-species-and-data.test.ts` (6 test)
- `tests/unit/mini-fishing-diary-repo.test.ts` (5 test)
- `tests/unit/mini-fishing-atmosphere.test.ts` (6 test)
- `tests/unit/mini-fishing-foliage-and-shore.test.ts` (3 test — khẳng định 0 vật thể trên nước, khung nhìn `390×844`/`360×800`/`1917×949`, billboard mức Thấp & lau sậy thưa 1/3)

---

## 5. 7 Bẫy CI / Bảo mật bắt buộc phải nhớ trong Tomato

Mọi code mới viết trong GĐ 2–4 sẽ **fail `npm test` hoặc `eslint`** ngay lập tức nếu vi phạm bất kỳ điểm nào dưới đây:

1. **Cấm tuyệt đối `console.*` trong `src/`** (`tests/security/m5-brute-force-and-monitoring.test.ts`): Không dùng `console.log/debug/info/warn/error/dir/trace/table` (kể cả trong code debug hay catch audio/wakeLock). Lỗi thật gửi `Sentry.captureException(..., { tags: { game: 'mini-fishing' } })`.
2. **Cấm export hàm chữ thường từ file `'use client'`** (`tests/security/m6-product-upgrade-security.test.ts` — guard chống React `#441`): File có `'use client'` chỉ export React Component (`PascalCase`) hoặc types; mọi helper chữ thường đặt trong file `.ts` thuần không có `'use client'`.
3. **Cấm từ kỹ thuật trong `src/lib/i18n/messages/{vi,en}/`** (`tests/unit/i18n.test.ts`): Cấm `WebGL`, `WebGL2`, `Shader`, `FPS`, `GPU`, `DPR`, `IndexedDB`, `API`, `WebRTC`, `E2EE`... và khóa đối xứng 100% key + `{placeholder}` giữa `vi` và `en`.
4. **React 19 Compiler (`react-hooks/immutability` & `react-hooks/set-state-in-effect`):**
   - Không sửa trực tiếp `material.uniforms.*` (từ `useMemo`) hay `camera` (từ `useThree()`) bên trong hook/component — đưa vào helper thuần ở `scene/procedural/sceneHelpers.ts` thao tác trên `ref.current` hoặc `state.camera` trong `useFrame`.
   - Không gọi `setState` đồng bộ trong `useEffect`; dùng lazy initializer `useState(() => ...)` khi đọc trạng thái đồng bộ phía client.
5. **Giữ `min-h-dvh` trực tiếp trong `src/components/layout/app-shell.tsx`** (`tests/unit/phase2-audit-optimizations.test.ts`) và **không chạm `script-src` CSP** (`tests/unit/security-http-cookies-headers.test.ts` cấm cả `'unsafe-eval'` lẫn `'wasm-unsafe-eval'`).
6. **Vitest chỉ quét `tests/**/*.test.ts`** (`vitest.config.mts`) — đặt toàn bộ test mới của Mini Fishing tại `tests/unit/mini-fishing-*.test.ts`.
7. **Lệnh CI local khi còn thư mục `skills/` untracked:**
   - Do `skills/` chưa được chủ dự án xóa, lệnh gốc `npm run lint` / `npm run format:check` sẽ báo lỗi trên các file trong `skills/`.
   - Luôn chạy trọn chuỗi kiểm tra tương đương trên toàn repo code:
     ```powershell
     npx eslint src tests && npx prettier --check src tests AGENTS.md && npm run typecheck && npm test && npm run build
     ```
   - Khi build xong, đo lại kích thước chunk game (`<= 500 KB gzip`) và kiểm tra `leakedInRoot: []` trong `.next/build-manifest.json`.

---

## 6. Lộ trình chi tiết các giai đoạn còn lại (GĐ 2 → GĐ 4)

### 6.1. Giai đoạn 2: Cơ chế câu *(ĐÃ HOÀN TẤT & ĐƯỢC DUYỆT)*

**Mục tiêu & ràng buộc cốt lõi (`02-gameplay.md`, `06` GĐ 2, `R2`, `R3`, `R4`, `GP-01..21`):**

1. **Logic thuần (`core/`) + Unit test trước khi đụng 3D (`TK-10`):**
   - `src/games/mini-fishing/core/rng.ts`: Mulberry32 seeded PRNG (`createSeededRng(seed)`), bọc fallback `Math.random` khi không truyền `mf_seed` (`GP-13`).
   - `src/games/mini-fishing/core/bite.ts`:
     - Tính xác suất mỗi 1 giây: `p = BALANCE.baseBiteChance * baitRate * periodRate * locationRate` (`GP-11`), cho phép ghi đè bằng `debugOverrides.biteChance` (`mf_bite`) khi `allowDebug=true`.
     - Bộ tích lũy 1 giây (`biteCheckAccumS`) độc lập hoàn toàn với FPS (`GP-10`), **không pity timer** (`GP-12`), clamp `dt <= 0.25s`.
     - Cửa sổ cắn câu ngẫu nhiên đều `4–6 s` (`BALANCE.biteWindowS`).
   - Mở rộng `src/games/mini-fishing/core/types.ts` & `core/stateMachine.ts`:
     - Thêm trường vào `FishingCoreState`: `biteCheckAccumS`, `biteWindowS`, `escapeBounceElapsedS`, `activeCatch` (ở GĐ 2 dùng cá tạm có `weightG` & `lengthCm` ngẫu nhiên hợp lý để test độ cong cần `B12`, GĐ 3 thay bằng 10 loài thật), `catchId` (tạo sẵn dạng `string | null` ngay lúc chuyển `HOOKED → SHOWING`).
     - Hỗ trợ đủ nhánh chuyển trạng thái:
       - `WAITING` + tick 1s trúng → `BITING` (sinh cửa sổ 4–6 s, hiệu ứng `bite_started`).
       - `BITING` + `PULL` → `HOOKED` (hiệu ứng `fish_hooked`). **Bắt buộc `GP-04`**: nếu trong cùng frame có cả input `PULL` và hết giờ cửa sổ, **luôn xử lý `PULL` trước `TICK`** → tính là móc cá thành công!
       - `BITING` + hết cửa sổ → `WAITING` (hiệu ứng `fish_escaped`, đặt `escapeBounceElapsedS` 0,5 s, reset `biteCheckAccumS = 0`, hủy `activeCatch`, giữ nguyên mồi, **không thông báo** `Q5`).
       - `HOOKED` + xong `2,5 s` → `SHOWING` (hiệu ứng `fish_surfaced` mang `catchId` để GĐ 3 ghi IndexedDB 1 lần bằng `put()`).
       - `SHOWING` + xong `3,0 s` → `IDLE` (hiệu ứng `show_completed`).
       - Chống bấm lặp (`GP-03`): mọi `PULL` ở `HOOKED`/`SHOWING`/`RETRIEVING`/`CASTING` đều bị bỏ qua.
   - Unit test mới `tests/unit/mini-fishing-bite-and-mechanics.test.ts`:
     - Xác suất seeded RNG ổn định, kiểm tra 1s accumulator độc lập FPS (60fps vs 15fps cho kết quả giống hệt), không có pity timer, biên cửa sổ 4–6 s, `GP-04` input-before-timer cùng frame, `BITING → HOOKED (2.5s) → SHOWING (3s) → IDLE`, `BITING → WAITING` (cá thoát, không mất mồi), tạm dừng `SET_PAUSED` đóng băng hoàn toàn cửa sổ cắn câu (`B1`).

2. **Âm thanh tổng hợp tạm (`audio/` — thiết kế sạch cho GĐ 4 swap file CC0):**
   - `src/games/mini-fishing/audio/audioTypes.ts` & `audio/audioManager.ts`:
     - Tách rõ interface `AmbientSourceBackend` (`SynthAmbientBackend` tạm cho GĐ 2–3, sẵn chỗ cắm `FileAmbientBackend` với crossfade 3 s cho GĐ 4 theo quyết định `C1`).
     - 8 SFX tổng hợp Web Audio API (`ui_tap`, `cast`, `float_plop`, `bite`, `line_tension`, `retrieve`, `fish_out`, `fish_flap`) — riêng tiếng `bite` nghe rõ như tiếng cá đớp/nhúng nước, **tuyệt đối không giống tiếng chuông/ping thông báo** (`04` mục 9).
     - Mở khóa `AudioContext` ở lần chạm đầu tiên (`CAST`), tạm dừng/mute khi ẩn tab (`B1`), giải phóng sạch `audioContext.close()` khi unmount (`TK-22`), bọc `try/catch` êm khi thiết bị chặn audio.

3. **Tín hiệu cá cắn 100% trong thế giới 3D & Kéo cá tạm (`scene/`):**
   - **`LineAndFloat.tsx`:**
     - Pha `BITING`: trong **0,6 s đầu** tạo cú nhúng mạnh rõ ràng (`GP-20`, tụt xuống `~8–11 cm` + bật gợn sóng mạnh `pushWaterRipple`), sau đó chìm dần chân thực kèm 1–2 cú giật xuống/lệch ngang, dây câu **căng thẳng (`lineSag → 0.008`) và rung nhẹ**.
     - Pha `WAITING` ngay sau khi thoát (`escapeBounceElapsedS < 0.5`): phao bật nổi & nảy nhẹ 0,5 s, dây chùng lại êm (`04` mục 7).
     - Pha `HOOKED` (2,5 s): cá tạm kéo mạnh tạo gợn + tia nước bắn, cá rời mặt nước bay theo cung dây về trước camera.
     - Pha `SHOWING` (3 s): cá tạm treo trên đầu dây trước camera (con lắc tắt dần + quẫy nhẹ, đầu hướng lên, quay nghiêng — **tuyệt đối không popup/chữ** `R4`).
   - **`FishingRodRig.tsx`:**
     - Pha `BITING`: cần cong **`0,15–0,25`** (`GP-21`) kèm rung nhẹ đầu cần theo nhịp cá giật.
     - Pha `HOOKED` (2,5 s): cần cong mạnh tỷ lệ theo `activeCatch.weightG` (`B12`, dải `0,42–0,85`), máy câu **quay nhanh tay quay & ống cước** thu dây mượt mà!
     - Pha `SHOWING` (3 s): hạ nhẹ độ cong cần giữ cá treo trước mắt người chơi.
   - `src/games/mini-fishing/scene/PlaceholderFishRig.tsx`: mô hình cá tạm thân thiện (sẽ thay bằng `ProceduralFishBuilder` 10 loài ở GĐ 3) dùng trong `HOOKED` và `SHOWING`.

4. **Bất biến giao diện (`R3`, `GP-02`), Wake Lock (`B2`) & Debug HUD (`B9`):**
   - **`PullButton.tsx` / `StageOneHud.tsx`:** Khẳng định `WAITING` và `BITING` dùng **cùng 1 nút DOM duy nhất** (`isPullButtonVisible(phase)` giữ nguyên `true`, không đổi `key`, `className`, chữ, focus, hay animation; không rung máy `navigator.vibrate`).
   - `src/games/mini-fishing/core/wakeLock.ts`: Screen Wake Lock API (`navigator.wakeLock?.request('screen')`) xin khi vào `CASTING`, tự xin lại khi `visibilitychange` quay về visible trong lúc đang câu, thả khi về `IDLE` hoặc unmount; không hỗ trợ thì bỏ qua êm (`B2`, 0 `console.*`).
   - `src/games/mini-fishing/ui/DebugOverlay.tsx`: Chỉ mount khi `allowDebug && debugOverrides.showDebugHud` (`mf_debug=1`), hiển thị pha, bộ tích lũy 1s, cửa sổ cắn, `rodBend`, mức đồ họa và 1 nút nhỏ kích hoạt cá cắn ngay (chỉ hiện trong debug HUD) — bị vô hiệu hoàn toàn ở Production (`allowDebug === false`).

5. **Kiểm chứng bắt buộc cuối Giai đoạn 2 (`06` GĐ 2):**
   - Unit test Vitest qua 100% (`mini-fishing-bite-and-mechanics.test.ts` + toàn bộ 72+ file test của Tomato).
   - Xác minh bằng code & thực tế: DOM nút `KÉO CẦN` không thay đổi bất kỳ thuộc tính nào giữa `WAITING` và `BITING` (`GP-02`, `R3`).
   - Kiểm tra nhận biết cá cắn khi **tắt tiếng** trong < 1 giây (`GP-20`, `06` GĐ 2).
   - Xác minh 3 luồng: (a) thả → cá cắn → kéo kịp → tự kéo & khoe cá tạm → về `IDLE`; (b) thả → chưa cắn → thu sớm; (c) thả → cá cắn → không bấm → cá thoát, phao nổi lại chờ tiếp.
   - Chạy sạch `npx eslint src tests && npx prettier --check src tests AGENTS.md && npm run typecheck && npm test && npm run build`.
   - Cập nhật `PLAN.md` & `HANDOVER.md`, báo cáo theo mẫu 4 mục và **dừng chờ duyệt**!

---

### 6.2. Giai đoạn 3: Bộ sưu tập 10 loài cá, 4 mồi & Nhật kí IndexedDB *(ĐÃ HOÀN TẤT & ĐƯỢC DUYỆT)*
- `config/baits.ts` (4 mồi: Trùn đất, Cám, Tép, Bắp — icon SVG tự vẽ, không emoji) & `config/species.ts` (10 loài nước ngọt VN đúng bảng `03` mục 2.1–2.3).
- `core/catch.ts` (trọng số `spawnWeight × baitAffinity × periodActivity`, cân nặng lệch `rng() ** 2`, làm tròn 5g/10g, chiều dài căn bậc ba) & `core/dateKey.ts` (`YYYY-MM-DD` giờ địa phương `DT-01`, test tại `00:30` với `TZ=Asia/Ho_Chi_Minh`).
- Unit test đầy đủ ràng buộc `03` mục 6 (mọi tổ hợp mồi × buổi > 0, 3 phân phối chuẩn Trùn/ngày, Bắp/bình minh, Tép/đêm).
- `scene/procedural/ProceduralFishBuilder.ts` (6 phom thân, 4 kiểu đuôi, râu, càng tôm + `CanvasTexture` hoa văn 10 loài) → **chụp đủ 10 loài trong `mf_gallery=1` cho chủ dự án duyệt phân biệt bằng mắt (`AV-44`)**.
- Gắn cá thật vào `FishRig` ở `HOOKED` & `SHOWING` (`AV-30`: chiều dài thân trên màn hình = `clamp(L/60, 0.2, 0.5) * screenH`, đầu hướng lên, quay nghiêng, **không popup kết quả** `R4`).
- `data/diaryRepo.ts` (`idb`, DB `tomato-mini-fishing` v1, index `byUserDate`/`byUserTime`, tách theo `userKey`, ghi `put()` bằng `catchId`, gọi `navigator.storage.persist()`, fallback tên dự phòng loài không còn `DT-04`, RAM fallback + thông báo 1 lần khi IndexedDB bị chặn).
- UI `BaitPicker` (chỉ ở `IDLE`, nhớ lựa chọn `GP-30`) + `DiaryPanel` (nhóm ngày địa phương, `"Hôm nay"`/`"Today"`, g/kg theo locale, đóng nút/chạm ngoài/Esc `PR-20..24`), giữ `i18n.test.ts` xanh 100%.
- Kiểm chứng đủ **4 luồng** (thả→cắn→kéo→có trong nhật kí; thu sớm; cá thoát; tải lại trang nhật kí còn) ở cả `vi` và `en`.

### 6.3. Giai đoạn 4: Không khí 4 buổi, Âm thanh CC0 thật, Cài đặt, Xoay ngang & Hoàn thiện *(ĐÃ HOÀN TẤT 4.1–4.5 — 4.1–4.4 ĐÃ DUYỆT, 4.5 ĐÃ THÊM CARD `/games`)*
- 4 buổi theo giờ thiết bị (`dawn 05–07`, `day 07–17`, `dusk 17–19`, `night 19–05`) đọc mỗi tick + nội suy mượt 10 phút đầu (`B7`, `AV-11`) + sương bình minh + trăng, vệt trăng, sao, đom đóm (`20/40/60`) + phao dạ quang ban đêm (`B5`, `AV-10`) + unit test đủ 8 mốc giờ biên.
- 5 bản thu **CC0 thật** (`amb_water`, `amb_dawn`, `amb_day`, `amb_dusk`, `amb_night`, ≤ 1,5 MB tổng, lưu trong `public/games/mini-fishing/audio/` + ghi đủ `public/games/mini-fishing/CREDITS.md` theo `AV-40..43`), nạp qua `FileAmbientBackend` crossfade 3 s (nếu nguồn bị chặn tải tự động thì gửi link CC0 trực tiếp cho chủ dự án).
- `SettingsPanel` (Đồ họa Tự động/Thấp/Trung bình/Cao + Âm thanh Bật/Tắt `B8`, lưu `localStorage` bọc `try/catch`) & `RotateOverlay` (`B13`: nhắc xoay dọc & tạm dừng khi điện thoại cảm ứng xoay ngang `max-height: 500px`).
- Đo đầy đủ hiệu năng (`05` mục 5), xác nhận `allowDebug=false` ở build production, test đăng nhập thật qua Docker local (`MF_TEST_EMAIL`/`MF_TEST_PASSWORD`) và Vercel Preview trên điện thoại thật.
- **[x] 4.5:** Đã thêm card `"Mini Fishing"` song ngữ + ảnh bìa `minifishing.webp` vào `src/components/games/games-hub-view.tsx` (`Q3`), kiểm chứng luồng thật `/games → /games/mini-fishing → /games` trên Chrome, full CI xanh; sẵn sàng merge khi có lệnh.
