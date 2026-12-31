# 05. Đặc tả kỹ thuật

## 1. Khảo sát codebase (bắt buộc trước khi lập kế hoạch)

| Cần xác định | Ảnh hưởng |
|---|---|
| Framework, phiên bản; App Router hay Pages Router | Cách tạo route |
| Phiên bản React và React DOM | Chọn dòng React Three Fiber |
| TypeScript, path alias, cấu trúc thư mục | Vị trí mã game |
| Cách style (Tailwind, CSS Modules…) | Giao diện game |
| Thư viện i18n và cách lấy ngôn ngữ hiện tại | B4 |
| Cơ chế đăng nhập, cách bảo vệ route, cách lấy id người dùng, đường dẫn quay lại sau đăng nhập | PR-40, PR-41, B3 |
| Cách có tài khoản test | Tự kiểm thử sau màn đăng nhập |
| `middleware.ts` hoặc `proxy.ts` (Next 16) và matcher | File `.glb .ktx2 .wasm .mp3 .m4a` trong `public` có thể bị chuyển hướng về `/login` |
| Security header, CSP | WASM decoder, worker `blob:`, CDN |
| Cấu hình Sentry | Ghi lỗi game |
| Layout chung, cách ẩn header ở một route | Toàn màn hình |
| Đã có khu `/games` hay chưa | Đường dẫn, menu |
| Package manager, lockfile, lint, test, CI | Quy trình |
| `vercel.json`, root directory, biến môi trường, monorepo | Deploy |

## 2. Công nghệ

| Công nghệ | Nhiệm vụ |
|---|---|
| Three.js (WebGL) | Thế giới 3D |
| React Three Fiber | Tích hợp 3D vào React |
| `@react-three/drei` | Chỉ import helper cần dùng **[BỔ SUNG]** |
| TypeScript (strict) | Logic game |
| Zustand | Trạng thái |
| GLB/GLTF | Mô hình 3D |
| IndexedDB (`idb`) | Nhật kí |

Không dùng Phaser. Không thêm engine vật lý.

**Phiên bản** (ghi nhận ngày 30/12/2026, kiểm tra lại bằng `npm view` trước khi cài):

- React 19 → `@react-three/fiber` 9.x ổn định (9.8.2; hỗ trợ React 19.3 từ 9.8.0) và drei 10.x.
- React 18 → `@react-three/fiber` 8.x và drei 9.x.
- **Không** dùng fiber v10 (đang beta, mặc định WebGPU) hay drei 11 alpha. Tài liệu tại `r3f.docs.pmnd.rs/next` mô tả v10, đừng áp dụng.
- Chọn bản `three` tương thích với fiber và drei đã chọn; không lấy bản vừa phát hành mà chưa kiểm tra.
- Không dùng `--force` hay `--legacy-peer-deps`. Không nâng/hạ React hay Next của Tomato khi chưa được duyệt.

Nếu Tomato không dùng React: dừng lại, đề xuất phương án Three.js thuần và hỏi.

## 3. Tích hợp (ví dụ cho Next.js App Router, điều chỉnh theo repo thật)

```text
app/games/mini-fishing/page.tsx        # Server Component: chưa đăng nhập thì về /login; truyền userKey, locale
app/games/mini-fishing/GameClient.tsx  # 'use client': dynamic(import game, { ssr: false })
src/games/mini-fishing/                # toàn bộ mã game
public/games/mini-fishing/             # models, textures, audio, decoders, CREDITS.md
docs/mini-fishing/                     # bộ đặc tả và PLAN.md
```

- **TK-01** `ssr: false` chỉ được dùng trong Client Component.
- **TK-02** Mã game không lọt vào bundle chung: First Load JS của các route khác không tăng (so output build trước và sau).
- **TK-03** Game nhận dữ liệu từ Tomato qua props (`userKey`, `locale`), không gọi thẳng vào nội bộ của trang.
- **TK-04** Sửa mã hiện có ở mức tối thiểu (route, matcher, layout, lối vào) và liệt kê từng thay đổi trong `PLAN.md`.
- **TK-05** Làm trên nhánh riêng, xem thử bằng Vercel Preview. Không tự đẩy lên production.
- **TK-06** Bảo vệ route bằng đúng cơ chế Tomato đang dùng (kiểm tra ở server), không viết cơ chế đăng nhập riêng.

## 4. Kiến trúc module

```text
src/games/mini-fishing/
  index.tsx           # <MiniFishingGame userKey locale />
  config/             # balance, species, baits, palettes, quality
  core/               # TS thuần: stateMachine, bite, catch, timeOfDay, rng, dateKey
  store/              # Zustand, lưu cài đặt
  data/               # diaryRepo (IndexedDB)
  scene/              # Camera, Hand, Rod, Line, Float, Water, Shore, Sky, Fish, effects
  audio/              # audioManager
  ui/                 # IdleHud, PullButton, DiaryPanel, SettingsPanel, Loading, Error
  i18n/               # hoặc dùng file i18n của Tomato
  __tests__/
```

- **TK-10** `core/` không import React hay three; tất định theo `(state, event | dt, rng)`.
- **TK-11** Giao diện và cảnh 3D chỉ đọc trạng thái và gửi sự kiện, không tự quyết định luật.
- **TK-12** Trong `useFrame` dùng ref hoặc `getState()`, không `setState` mỗi frame, không cấp phát đối tượng mới.
- **TK-13** Mọi con số điều chỉnh được nằm trong `config/`.

## 5. Hiệu năng

Đây là mục tiêu cần **đo**, chưa phải cam kết.

| Chỉ số | Thấp | Trung bình | Cao |
|---|---|---|---|
| FPS | ≥ 30 | 45–60 | 60 |
| Device pixel ratio tối đa | 1 | 1.5 | 2 |
| Draw calls | ≤ 60 | ≤ 90 | ≤ 130 |
| Tam giác | ≤ 60k | ≤ 120k | ≤ 220k |
| Bóng đổ | Không (bóng giả) | Bóng giả/baked | 1 shadow map 1024 |
| Phản chiếu | Gradient | Ảnh dựng sẵn | Planar nửa độ phân giải |
| Đom đóm | 20 | 40 | 60 |

- **TK-20** JS của game ≤ 500 KB gzip; tài nguyên lần tải đầu ≤ 5 MB; chơi được trong khoảng 5 s trên 4G.
- **TK-21** Chế độ Tự động: đoán mức ban đầu theo thiết bị, hạ mức nếu FPS dưới 27 kéo dài (drei `PerformanceMonitor`). Không đổi mức lúc `BITING`.
- **TK-22** Dừng render khi tab ẩn; `dispose` khi rời trang; bộ nhớ không tăng dần sau 10 lần thả câu và 10 lần vào/ra trang.
- **TK-23** Nén asset, tải theo địa điểm, có màn tải.

## 6. Độ bền, quan sát, tiếp cận

- **TK-30** Gửi lỗi vào Sentry có sẵn (tag `game: mini-fishing`), không gửi thông tin cá nhân.
- **TK-31** Xử lý `webglcontextlost`, lỗi tải asset (có nút thử lại), trình duyệt không có WebGL.
- **TK-32** Nút là `<button>` thật, có nhãn; Space/Enter cho nút chính (B10); panel đóng được bằng Esc và giữ focus.
- **TK-33** Không thêm API, biến bí mật hay dịch vụ bên thứ ba.
- **TK-34** Điện thoại dọc: dùng `100dvh`, chừa `env(safe-area-inset-*)`, đặt `touch-action: none` trên canvas và `overscroll-behavior: none` để vuốt xuống không tải lại trang giữa lúc câu. Chỉ áp dụng trong route game.

## 7. Công cụ kiểm thử, chỉ ở dev và preview [BỔ SUNG B9]

| Tham số URL | Tác dụng |
|---|---|
| `mf_time=19:30` | Giả lập giờ |
| `mf_bite=0.5` | Xác suất cắn mỗi giây |
| `mf_seed=42` | Seed ngẫu nhiên |
| `mf_species=ca_chep` | Ép loài cá |
| `mf_debug=1` | Hiện FPS, draw calls, trạng thái |
| `mf_gallery=1` | Thư viện xem riêng tay, cần, phao và 10 loài cá |

**Ở production các tham số này phải bị vô hiệu**, và có test xác nhận.

## 8. Kiểm thử

- **Unit** (Vitest hoặc công cụ repo đang dùng): mọi chuyển trạng thái; tỉ lệ cắn với RNG có seed; trọng số loài; ràng buộc mồi × buổi; mốc giờ 04:59, 05:00, 06:59, 07:00, 16:59, 17:00, 18:59, 19:00; khoảng cân nặng; `dateKey` lúc 00:30 với `TZ=Asia/Ho_Chi_Minh`.
- **E2E** (Playwright): thả câu → ép cắn → kéo → thấy trong nhật kí; nhánh thu sớm; nhánh cá thoát; nhật kí còn sau khi tải lại trang.
- **Hình ảnh:** ảnh chụp 390×844, 360×800 và 1440×900 cho mỗi trạng thái chính và mỗi buổi.
- **Đăng nhập khi test:** tài khoản test đặt trong `.env.local` (không commit), hoặc một trang harness chỉ tồn tại ở development.
- **Máy thật:** ít nhất một Android tầm thấp/trung và một iPhone (Safari).
