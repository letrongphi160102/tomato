# 03. Đặc tả dữ liệu

Chỉ số loài là **giá trị cân bằng game** (ước lượng hợp lý, không phải số liệu khoa học). Chỉnh được mà không sửa logic.

## 1. Kiểu dữ liệu

```ts
export type BaitId = 'trun_dat' | 'cam' | 'tep' | 'bap';
export type PeriodId = 'dawn' | 'day' | 'dusk' | 'night';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'very_rare';
export type LocationId = 'ho_que';

export interface FishPreset {
  shape: 'oval' | 'elongated' | 'cylindrical' | 'knife' | 'bulky' | 'prawn';
  colors: { back: string; side: string; belly: string; fin: string };
  pattern: 'none' | 'bars' | 'diagonal' | 'chevrons' | 'spots' | 'marble';
  barbelPairs: number;
  tail: 'forked' | 'rounded' | 'continuous' | 'fan';
}

export interface Species {
  id: string;                         // không đổi, không xóa: nhật kí tham chiếu
  name: { vi: string; en: string };
  scientificName: string;
  rarity: Rarity;
  spawnWeight: number;
  lengthCm: [min: number, max: number];
  weightG: [min: number, max: number];
  habitat: string;                    // mô tả môi trường
  locations: LocationId[];
  baitAffinity: Record<BaitId, number>;    // 0 = không ăn mồi này
  periodActivity: Record<PeriodId, number>;
  visual:
    | { type: 'procedural'; preset: FishPreset }
    | { type: 'glb'; url: string; scale: number };
}
```

## 2. Danh sách 10 loài

### 2.1. Thông tin chung

| id | Tên (vi / en) | Tên khoa học | Độ hiếm | spawnWeight | Dài (cm) | Nặng (g) | Môi trường |
|---|---|---|---|---|---|---|---|
| `ca_ro_phi` | Cá rô phi / Nile tilapia | *Oreochromis niloticus* | common | 100 | 10–35 | 50–1500 | Tầng giữa, gần bờ |
| `ca_ro_dong` | Cá rô đồng / Climbing perch | *Anabas testudineus* | common | 100 | 8–22 | 20–250 | Ven bờ nhiều cỏ |
| `ca_diec` | Cá diếc / Wild goldfish | *Carassius auratus* | common | 80 | 10–22 | 30–350 | Tầng đáy, nước lặng |
| `ca_sac_ran` | Cá sặc rằn / Snakeskin gourami | *Trichopodus pectoralis* | common | 60 | 8–22 | 20–300 | Đám thực vật thủy sinh |
| `ca_tre_vang` | Cá trê vàng / Bighead catfish | *Clarias macrocephalus* | uncommon | 40 | 15–40 | 80–800 | Đáy bùn |
| `ca_chep` | Cá chép / Common carp | *Cyprinus carpio* | uncommon | 35 | 20–60 | 300–4000 | Đáy, vùng nước sâu |
| `tom_cang_xanh` | Tôm càng xanh / Giant river prawn | *Macrobrachium rosenbergii* | uncommon | 25 | 10–25 | 30–250 | Đáy, gần rễ cây |
| `ca_loc` | Cá lóc / Striped snakehead | *Channa striata* | rare | 20 | 20–60 | 150–2500 | Rìa lau sậy |
| `ca_that_lat` | Cá thát lát / Bronze featherback | *Notopterus notopterus* | rare | 15 | 15–35 | 50–400 | Chỗ tối, nhiều chà |
| `ca_bong_tuong` | Cá bống tượng / Marble goby | *Oxyeleotris marmorata* | very_rare | 6 | 20–45 | 100–1500 | Hốc đá, gốc cây chìm |

Tất cả có `locations: ['ho_que']`.

### 2.2. Mồi ưa thích và giờ hoạt động

| id | trùn | cám | tép | bắp | dawn | day | dusk | night |
|---|---|---|---|---|---|---|---|---|
| `ca_ro_phi` | 2 | 3 | 1 | 2 | 1.0 | 1.5 | 1.2 | 0.3 |
| `ca_ro_dong` | 3 | 1 | 2 | 0 | 1.5 | 1.0 | 1.5 | 0.5 |
| `ca_diec` | 3 | 2 | 1 | 1 | 1.3 | 1.0 | 1.3 | 0.6 |
| `ca_sac_ran` | 2 | 2 | 1 | 0 | 1.2 | 1.0 | 1.2 | 0.4 |
| `ca_tre_vang` | 3 | 1 | 2 | 0 | 1.0 | 0.4 | 1.5 | 2.0 |
| `ca_chep` | 1 | 2 | 0.25 | 3 | 2.0 | 0.8 | 1.5 | 0.6 |
| `tom_cang_xanh` | 3 | 1 | 2 | 0 | 1.0 | 0.3 | 1.5 | 2.0 |
| `ca_loc` | 1 | 0 | 3 | 0 | 1.8 | 1.0 | 1.6 | 0.4 |
| `ca_that_lat` | 2 | 0 | 3 | 0 | 1.0 | 0.3 | 1.8 | 2.0 |
| `ca_bong_tuong` | 1 | 0 | 3 | 0 | 0.8 | 0.2 | 1.5 | 2.0 |

### 2.3. Gợi ý hình dáng (cá dựng bằng code, phải nhận ra được loài)

| id | shape / tail | Đặc điểm nhận dạng | Màu lưng / hông / bụng / vây |
|---|---|---|---|
| `ca_ro_phi` | oval / rounded | Thân cao dẹp, sọc đứng mờ, vây lưng dài | `#5E7272` `#9AAAA4` `#E6E4DA` `#8C7A74` |
| `ca_ro_dong` | oval / rounded | Vảy rõ, đốm đen ở gốc đuôi, vây lưng gai | `#4D5A32` `#7C8450` `#D8CC94` `#6E6440` |
| `ca_diec` | oval / forked | Ánh bạc vàng, không râu | `#8A8660` `#C9C59A` `#F0EAD2` `#B5A36A` |
| `ca_sac_ran` | oval / forked | Sọc xiên đậm, vây bụng dài như sợi râu | `#5A5846` `#8F8A6A` `#D9D2B4` `#77704E` |
| `ca_tre_vang` | elongated / rounded | Da trơn, đầu dẹp, 4 đôi râu, các hàng đốm trắng nhỏ | `#5C4420` `#A57C32` `#E8CF8A` `#7A5C28` |
| `ca_chep` | oval / forked | Vảy to, 2 đôi râu ngắn | `#8A6A2A` `#D9A441` `#F4DFA0` `#C9702E` |
| `tom_cang_xanh` | prawn / fan | Thân xanh trong, 2 càng dài xanh lam, chủy cong | `#3F6E8C` `#7FA9B8` `#CFE0DD` `#2F5FA8` |
| `ca_loc` | cylindrical / rounded | Đầu giống đầu rắn, vằn chữ V mờ | `#232A22` `#4A5240` `#D8D6C4` `#333A2C` |
| `ca_that_lat` | knife / continuous | Thân dẹp hình lưỡi dao, lưng gù, vây hậu môn liền đuôi | `#6E737A` `#B9BEC2` `#E9EAE6` `#8D9094` |
| `ca_bong_tuong` | bulky / rounded | Đầu to bẹt, hoa văn đá cẩm thạch | `#3E2F1E` `#8C6B3C` `#C9AE7A` `#5A4228` |

## 3. Mồi

| id | vi / en | Gợi ý biểu tượng |
|---|---|---|
| `trun_dat` | Trùn đất / Earthworm | Con trùn cong |
| `cam` | Cám / Bran | Viên mồi vo tròn |
| `tep` | Tép / Small shrimp | Con tép nhỏ |
| `bap` | Bắp / Corn | Vài hạt bắp vàng |

Biểu tượng tự vẽ bằng SVG, không dùng emoji.

## 4. Cấu hình cân bằng

```ts
export const BALANCE = {
  biteCheckIntervalS: 1,
  baseBiteChance: 0.005,
  biteWindowS: [4, 6],
  weightSkew: 2,
  baitRate:     { trun_dat: 1, cam: 1, tep: 1, bap: 1 },
  periodRate:   { dawn: 1, day: 1, dusk: 1, night: 1 },
  locationRate: { ho_que: 1 },
  periodStartHour: { dawn: 5, day: 7, dusk: 17, night: 19 },
  timingS: { cast: 1.5, retrieve: 1.2, reel: 2.5, show: 3 },
} as const;
```

## 5. Công thức

```ts
// Chọn loài: ngẫu nhiên theo trọng số
w_i = spawnWeight_i * baitAffinity_i[bait] * periodActivity_i[period]

// Cân nặng: lệch về cá nhỏ
w = wMin + (wMax - wMin) * rng() ** BALANCE.weightSkew
// Làm tròn: dưới 1000 g làm tròn 5 g, từ 1000 g làm tròn 10 g

// Chiều dài (chỉ để phóng to thu nhỏ mô hình)
L = lMin + (lMax - lMin) * (cbrt(w) - cbrt(wMin)) / (cbrt(wMax) - cbrt(wMin))
```

## 6. Ràng buộc bắt buộc có unit test

- Mọi tổ hợp mồi × buổi có tổng trọng số > 0.
- `id` không trùng; `min < max`; mọi hệ số ≥ 0.
- Cân nặng sinh ra nằm trong khoảng của loài.

Mốc đối chiếu (tỉ lệ loài **khi đã có cá cắn**):

| Mồi, buổi | Kết quả mong đợi |
|---|---|
| Trùn, ngày | Rô phi ≈ 28%, rô đồng ≈ 28%, diếc ≈ 22% |
| Bắp, bình minh | Chép ≈ 41%, rô phi ≈ 39%, diếc ≈ 20% |
| Tép, đêm | Trê ≈ 26%, rô đồng ≈ 16%, tôm ≈ 16%, thát lát ≈ 15%, bống tượng ≈ 6% |

## 7. Nhật kí (IndexedDB)

- DB `tomato-mini-fishing`, version 1; store `catches`, `keyPath: 'id'`.
- Index: `byUserDate` = `[userKey, dateKey]`, `byUserTime` = `[userKey, caughtAt]`.

```ts
export interface CatchRecord {
  id: string;          // crypto.randomUUID()
  userKey: string;     // id người dùng từ phiên đăng nhập Tomato
  speciesId: string;
  weightG: number;
  caughtAt: string;    // ISO 8601
  dateKey: string;     // 'YYYY-MM-DD' theo GIỜ ĐỊA PHƯƠNG
  schemaVersion: 1;
}
```

- **DT-01** Tạo `dateKey` từ `getFullYear/getMonth/getDate`. **Không** dùng `toISOString()`: ở Việt Nam (UTC+7), cá câu trước 7 giờ sáng sẽ bị ghi sang ngày hôm trước.
- **DT-02** Chỉ truy cập DB qua một lớp `diaryRepo`, để sau này đổi sang server nếu cần.
- **DT-03** Gọi `navigator.storage.persist()` nếu có (không bắt buộc thành công).
- **DT-04** Loài không còn trong danh sách vẫn hiển thị được bằng tên dự phòng, không làm vỡ nhật kí.

Thư viện gợi ý: `idb`.

## 8. Cài đặt (localStorage)

Key `tomato.miniFishing.settings`: `{ bait, quality: 'auto'|'low'|'medium'|'high', muted }`. Bọc `try/catch`.

## 9. Thêm loài mới

Thêm một bản ghi `Species` (kèm preset hoặc file GLB) là đủ. Không sửa máy trạng thái, công thức hay giao diện.
