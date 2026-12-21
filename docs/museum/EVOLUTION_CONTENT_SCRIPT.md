# STANDARDIZED BILINGUAL CONTENT SCRIPT & SCIENTIFIC DATA (VI / EN)

**Project:** Tomato Science Museum — Flagship Gallery: **Human Evolution** (`/science_museum/human`)
**Structure:** 5-Act Cosmic Intro (~25s) → 3 Chapters · 11 Living Exhibits · 34 Hotspots (+ Hover Teasers) → Orbital Night-Earth Outro → Evolution Map
**Scope:** Bilingual VI/EN narration for the 5-act 25s Cosmic Intro, 11 exhibits, 34 hotspot descriptions + `hoverTeaser` callout summaries, Orbital Outro, Evolution Map, and streamlined UI Glossary.
**Code Mapping:**

| Content | Code Destination |
| :--- | :--- |
| Stage IDs, chapters, hotspot IDs/categories, cinematic sky/lighting/biome presets | `src/lib/science-museum/exhibits/human/stages.ts` (`StageDefinition`) |
| All exhibit, intro, outro, dossier, hotspot (`title`, `hoverTeaser`, `description`) copy | `src/lib/science-museum/exhibits/human/content/vi.ts` & `en.ts` (`ExhibitContent`) |
| Evolution Map timeline & branching relatives | `map.ts` (coordinates/ages) + `content/*.ts` (`map`) |
| UI chrome glossary (Final section) | `src/lib/i18n/messages/{vi,en}/museum.ts` |

**Conventions:**
- Hotspot `id` maps to GLB node `hotspot_<id>`. Role labels (`roleLabel`) display in UPPERCASE.
- `watermarkText` remains Latin/English in both locales and is clamped responsively so long words (`ANTHROPOCENE`) never clip.
- Zero forbidden technical jargon (never write "Milestone" — English telemetry uses **TURNING POINT**).
- Every specimen represents a **turning point**, never asserting a direct linear ancestor.

---

## SECTION 00: 5-ACT COSMIC INTRO (`INTRO`, ~25 SECONDS)

- **Title** — VI: HÌNH HÀI CỦA THỜI GIAN · EN: THE SHAPE OF TIME
- **Subtitle** — VI: Hành trình 500 triệu năm tạo nên chúng ta · EN: The 500-million-year journey that made us
- **Buttons** — VI: `Bắt đầu hành trình` · `Bỏ qua` — EN: `Begin the journey` · `Skip`

**5 Poetic Narration Beats (~25 seconds continuous fly-through, `INTRO_BEAT_COUNT = 5`):**

1. **Act 1 (`0.0s – 4.0s`) — Deep Intergalactic Space & Distant Galaxies**
   - VI: "Giữa hàng trăm tỷ thiên hà lặng lẽ trôi trong bóng tối vô tận…"
   - EN: "Among hundreds of billions of galaxies drifting quietly through endless dark…"
2. **Act 2 (`4.0s – 8.5s`) — Passing Through the Milky Way**
   - VI: "Xuyên qua những dải bụi sao rực sáng của Dải Ngân Hà…"
   - EN: "Gliding through the luminous star-dust arms of the Milky Way…"
3. **Act 3 (`8.5s – 13.0s`) — Sweeping Past the Colossal Blazing Sun**
   - VI: "Lướt qua một ngôi sao vàng rực cháy tỏa ánh sáng giữa khoảng không bao la…"
   - EN: "Sweeping past an ordinary yellow star blazing quietly across the vast dark…"
4. **Act 4 (`13.0s – 17.5s`) — Arcing Past the Moon Toward Living Earth**
   - VI: "Hiện ra một hành tinh xanh thẫm, nơi nước lỏng, mây trắng và khoáng chất gặp nhau…"
   - EN: "A deep blue planet emerges, where liquid water, drifting clouds and minerals meet…"
5. **Act 5 (`17.5s – 25.0s`) — Slow Descent From Space Through Clouds Into the Cambrian Sea**
   - VI: "Câu chuyện về chúng ta bắt đầu nơi đáy biển nông, từ một sinh vật bé nhỏ chưa hề có xương sống."
   - EN: "Our story begins on a sunlit sea floor, with a tiny creature that had no backbone at all."

---

## CHƯƠNG I: TỪ ĐẠI DƯƠNG LÊN MẶT ĐẤT · CHAPTER I: FROM OCEAN TO LAND

`chapterId: ocean-to-land`

### TRƯNG BÀY 01: MẦM SỐNG ĐẠI DƯƠNG · EXHIBIT 01: SPARK OF THE OCEAN

- **ID:** `stage-01-pikaia` · **Index:** `01` · **Watermark:** `CAMBRIAN`
- **Gợi ý dàn dựng:** `particleType: bubbles` · tint sáng `#6FA3A8` / tối `#1E4A52` · `fogDensity: 0.07` · âm thanh `ocean-shallow`
- **Tên phổ thông** — VI: Họ hàng sớm của động vật có dây sống · EN: An early chordate relative
- **Tên khoa học:** *Pikaia gracilens*
- **Kỷ nguyên** — VI: Kỷ Cambri · EN: Cambrian Period
- **Niên đại** — VI: ~508 triệu năm trước · EN: ~508 million years ago

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: 508 triệu năm trước | `AGE`: 508 million years ago |
| `MÔI TRƯỜNG`: Đáy biển nông kỷ Cambri | `HABITAT`: Shallow Cambrian sea floor |
| `BƯỚC NGOẶT`: Dây sống mềm dọc cơ thể | `TURNING POINT`: A flexible notochord |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Chỉ dài bằng một ngón tay, nhưng sợi trục mềm dẻo bên trong cơ thể nhỏ bé này là phác thảo đầu tiên cho mọi bộ xương sống."
  - EN: "No longer than a finger, yet the flexible rod inside this tiny body is an early sketch of every backbone to come."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: Giữa "vụ nổ" sự sống kỷ Cambri, khi đại dương lần đầu có những kẻ săn mồi sở hữu mắt và càng sắc, *Pikaia* là một trong những sinh vật sớm nhất mang dây sống — một sợi trục mềm chạy dọc lưng — cùng các khối cơ xếp hình chữ V giúp thân mình uốn lượn để bơi. Nó không nhất thiết là tổ tiên trực tiếp của chúng ta, nhưng là đại diện tiêu biểu cho bản thiết kế cơ thể gốc: đối xứng hai bên, có đầu, có đuôi và một trục thần kinh chạy dọc lưng. Bản thiết kế ấy về sau được cá, lưỡng cư, bò sát, thú và con người thừa hưởng.
  - EN: During the Cambrian "explosion" of life, when the oceans first filled with predators bearing eyes and grasping claws, *Pikaia* was among the earliest creatures with a notochord — a flexible rod running along its back — and blocks of V-shaped muscles that let its body ripple through the water. It may not be our direct ancestor, but it represents the original body plan: two mirrored sides, a head, a tail and a nerve cord along the back. Fish, amphibians, reptiles, mammals and humans all inherited that plan.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Khi bạn còn là phôi thai vài tuần tuổi, một dây sống cũng từng xuất hiện trong cơ thể bạn, rồi trở thành khuôn để cột sống hình thành; dấu vết của nó vẫn còn trong lõi các đĩa đệm.
  - EN: When you were an embryo just a few weeks old, a notochord formed inside you too and guided the growth of your spine; traces of it still live on in the cores of your spinal discs.

**Điểm khám phá / Hotspots**

1. `anomalocaris` · `hazard`
   - **VI** — THÙ ĐỊCH — **Kẻ săn mồi *Anomalocaris***: Một trong những kẻ săn mồi lớn đầu tiên của đại dương, dài tới khoảng nửa mét, có đôi mắt kép tinh tường và hai càng đầy gai trước miệng. Áp lực từ những kẻ săn mồi như vậy góp phần thúc đẩy các sinh vật nhỏ phát triển giác quan nhạy bén và lối bơi linh hoạt để thoát thân.
   - **EN** — PREDATOR — ***Anomalocaris***: One of the ocean's first large predators, up to about half a metre long, with sharp compound eyes and two spiny grasping appendages in front of its mouth. Pressure from hunters like this helped push small animals toward keener senses and nimble swimming.
2. `microbial_mat` · `ecology`
   - **VI** — NGUỒN THỨC ĂN — **Thảm vi sinh & Sinh vật phù du**: Dưới đáy biển kỷ Cambri, các thảm vi khuẩn quang hợp và sinh vật phù du lơ lửng tạo nên nguồn năng lượng dồi dào cho cả hệ sinh thái. Nhiều sinh vật nhỏ như *Pikaia* có lẽ đã sống nhờ các hạt hữu cơ trôi trong dòng nước.
   - **EN** — FOOD SOURCE — **Microbial mats & plankton**: On the Cambrian sea floor, mats of photosynthetic bacteria and drifting plankton powered the whole ecosystem. Small animals like *Pikaia* probably lived on organic particles carried by the water.
3. `burgess_shale` · `ecology`
   - **VI** — BẰNG CHỨNG — **Đá phiến Burgess**: Ở dãy Rocky của Canada, lớp bùn mịn kỷ Cambri đã vùi lấp sinh vật nhanh tới mức lưu giữ được cả phần thân mềm. Chính tại đây, các nhà khoa học tìm thấy hóa thạch *Pikaia* cùng hàng trăm loài kỳ lạ khác — một cửa sổ hiếm hoi nhìn về đại dương 508 triệu năm trước.
   - **EN** — EVIDENCE — **The Burgess Shale**: In Canada's Rocky Mountains, fine Cambrian mud buried animals so quickly that even their soft bodies were preserved. This is where scientists found *Pikaia* along with hundreds of other strange species — a rare window onto the ocean of 508 million years ago.

---

### TRƯNG BÀY 02: BƯỚC CHÂN LÊN CẠN · EXHIBIT 02: STEPPING ONTO LAND

- **ID:** `stage-02-tiktaalik` · **Index:** `02` · **Watermark:** `DEVONIAN`
- **Gợi ý dàn dựng:** `particleType: spores` · tint sáng `#7E9C6A` / tối `#2F4A2A` · `fogDensity: 0.06` · âm thanh `swamp`
- **Tên phổ thông** — VI: Cá có vây dạng chi · EN: A fish with limb-like fins
- **Tên khoa học:** *Tiktaalik roseae*
- **Kỷ nguyên** — VI: Kỷ Devon · EN: Devonian Period
- **Niên đại** — VI: ~375 triệu năm trước · EN: ~375 million years ago

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: 375 triệu năm trước | `AGE`: 375 million years ago |
| `MÔI TRƯỜNG`: Vùng nước nông ven bờ | `HABITAT`: Shallow waterways near the shore |
| `BƯỚC NGOẶT`: Khớp cổ tay & cổ linh hoạt | `TURNING POINT`: Wrist joints & a mobile neck |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Khoảnh khắc một chiếc vây cá lần đầu biết chống xuống bùn để nâng cơ thể lên khỏi mặt nước."
  - EN: "The moment a fish fin first learned to push against the mud and lift a body out of the water."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: Sống ở những dòng nước nông chằng chịt rễ cây và nghèo oxy, *Tiktaalik* mang hình hài nửa cá nửa động vật bốn chân. Nó vẫn có mang và vảy, nhưng đã có phổi đơn giản, hộp sọ dẹt với đôi mắt đặt trên đỉnh đầu, và một chiếc cổ cho phép quay đầu mà không cần xoay cả thân. Bên trong vây ngực ẩn chứa xương vai, khuỷu và cổ tay sơ khai, đủ chắc để chống đẩy cơ thể ở chỗ nước cạn.
  - EN: Living in shallow, root-choked, oxygen-poor waters, *Tiktaalik* was part fish, part four-legged animal. It still had gills and scales, but also simple lungs, a flat skull with eyes on top, and a neck that let it turn its head without turning its whole body. Inside its front fins were the beginnings of a shoulder, elbow and wrist — strong enough to prop itself up in the shallows.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Cánh tay bạn đang dùng để cầm nắm hay lướt màn hình theo đúng sơ đồ "1 xương trên – 2 xương dưới – nhiều xương nhỏ", sơ đồ đã xuất hiện trong vây của những loài cá như *Tiktaalik*.
  - EN: The arm you use to hold things or swipe a screen follows the same "one bone, two bones, many little bones" pattern that had already appeared in the fins of fish like *Tiktaalik*.

**Điểm khám phá / Hotspots**

1. `archaeopteris_forest` · `ecology`
   - **VI** — MÔI TRƯỜNG — **Rừng *Archaeopteris* đầu tiên**: Những khu rừng đầu tiên của Trái Đất, với các loài cây như *Archaeopteris*, phủ xanh đất liền, tạo ra đất màu và làm thay đổi khí quyển. Rễ và lá rụng của chúng biến bờ sông thành vùng nước nông chật hẹp — nơi một chiếc vây biết chống đẩy trở thành lợi thế lớn.
   - **EN** — HABITAT — **The first *Archaeopteris* forests**: Earth's first forests, built by trees such as *Archaeopteris*, greened the land, created rich soils and changed the atmosphere. Their roots and fallen leaves turned riverbanks into cramped shallows — where a fin that could push off the bottom became a real advantage.
2. `arthropods` · `ecology`
   - **VI** — NGUỒN THỨC ĂN — **Chân khớp trên cạn**: Trước khi động vật có xương sống lên bờ, đất liền đã là nhà của nhện cổ, cuốn chiếu và nhiều loài chân khớp khác. Nguồn thức ăn giàu đạm và ít cạnh tranh này là phần thưởng lớn cho những sinh vật dám rời khỏi mặt nước.
   - **EN** — FOOD SOURCE — **Land arthropods**: Before backboned animals came ashore, the land already belonged to early spider relatives, millipedes and other arthropods. This protein-rich, uncontested food was a big reward for any animal bold enough to leave the water.
3. `dunkleosteus` · `hazard`
   - **VI** — THÙ ĐỊCH — **Cá bọc giáp khổng lồ *Dunkleosteus***: Biển kỷ Devon có những loài cá bọc giáp dài nhiều mét với hàm xương sắc như lưỡi kéo. Vùng nước nông ven bờ là nơi tương đối an toàn khỏi những gã khổng lồ như vậy.
   - **EN** — PREDATOR — **Giant armoured fish *Dunkleosteus***: Devonian seas held armoured fish several metres long, with bony jaws as sharp as shears. Shallow coastal waters offered relative safety from giants like these.

---

### TRƯNG BÀY 03: SỐNG SÓT SAU TẬN THẾ · EXHIBIT 03: SURVIVING THE END OF A WORLD

- **ID:** `stage-03-purgatorius` · **Index:** `03` · **Watermark:** `PALEOCENE`
- **Gợi ý dàn dựng:** `particleType: ash` · tint sáng `#A08A72` / tối `#4A3A2E` · `fogDensity: 0.07` · âm thanh `forest-recovery`
- **Tên phổ thông** — VI: Họ hàng sớm của linh trưởng · EN: An early primate relative
- **Tên khoa học:** *Purgatorius*
- **Kỷ nguyên** — VI: Đầu Thế Paleocen, ngay sau va chạm thiên thạch · EN: Earliest Paleocene, just after the asteroid impact
- **Niên đại** — VI: ~66 triệu năm trước · EN: ~66 million years ago

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: 66 triệu năm trước | `AGE`: 66 million years ago |
| `MÔI TRƯỜNG`: Rừng hồi sinh sau thảm họa | `HABITAT`: Forests recovering after the impact |
| `BƯỚC NGOẶT`: Mắt cá chân xoay linh hoạt để leo cây | `TURNING POINT`: Flexible ankles for climbing |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Khi những gã khổng lồ sụp đổ dưới bầu trời tro bụi, một sinh vật bé bằng con chuột đã lặng lẽ thừa kế cả hành tinh."
  - EN: "As the giants fell beneath a sky of ash, a creature the size of a mouse quietly inherited the planet."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: Suốt hơn 100 triệu năm, thú có vú phần lớn là những sinh vật nhỏ sống về đêm dưới cái bóng của khủng long. Khi thiên thạch Chicxulub xóa sổ khoảng ba phần tư số loài trên Trái Đất, kích thước nhỏ, khả năng giữ ấm thân nhiệt và chế độ ăn tạp giúp nhiều loài thú nhỏ sống sót. *Purgatorius* — một trong những họ hàng sớm nhất được biết của linh trưởng — xuất hiện ngay sau thảm họa. Xương mắt cá chân của nó cho thấy khả năng xoay bàn chân để bám cành, và hàm răng thích hợp với quả và côn trùng: những bước đầu của lối sống trên tán cây.
  - EN: For more than 100 million years, mammals were mostly small night-time creatures living in the shadow of the dinosaurs. When the Chicxulub asteroid wiped out about three quarters of all species, small size, warm bodies and flexible diets helped many little mammals survive. *Purgatorius* — one of the earliest known primate relatives — appears right after the catastrophe. Its ankle bones show it could rotate its feet to grip branches, and its teeth suited fruit and insects: the first steps toward life in the trees.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Đôi tay biết cầm nắm chắc chắn và hai mắt nhìn về phía trước của con người là di sản của hàng chục triệu năm linh trưởng sống trên cây — hành trình bắt đầu từ những họ hàng nhỏ bé như *Purgatorius*.
  - EN: Your grasping hands and forward-facing eyes are the legacy of tens of millions of years of primates living in trees — a journey that began with small relatives like *Purgatorius*.

**Điểm khám phá / Hotspots**

1. `meteor` · `hazard`
   - **VI** — BIẾN CỐ — **Thiên thạch Chicxulub**: Một tiểu hành tinh rộng khoảng 10 km lao xuống vùng nay là bán đảo Yucatán (Mexico), tung bụi và khói che khuất Mặt Trời trong nhiều năm. Thảm họa khép lại thời đại khủng long và mở ra cơ hội cho thú có vú.
   - **EN** — CATASTROPHE — **The Chicxulub impact**: An asteroid about 10 km wide struck what is now Mexico's Yucatán Peninsula, throwing up dust and soot that dimmed the Sun for years. The disaster ended the age of dinosaurs and opened the way for mammals.
2. `dinosaur` · `hazard`
   - **VI** — THÙ ĐỊCH — **Cái bóng của khủng long**: Trước va chạm, tổ tiên của các loài thú sống cùng khủng long suốt hàng chục triệu năm. Lối sống về đêm đã rèn cho thú thính giác nhạy, bộ lông giữ nhiệt và bộ não tương đối lớn so với cơ thể.
   - **EN** — PREDATOR — **In the shadow of dinosaurs**: Before the impact, the ancestors of mammals lived alongside dinosaurs for tens of millions of years. Life at night gave mammals sharp hearing, insulating fur and brains that were large for their body size.
3. `burrow` · `ecology`
   - **VI** — NƠI TRÚ ẨN — **Hốc rễ cây & Hạt khô**: Khi cây cối tàn lụi và các loài ăn thực vật lớn chết đói, những loài thú nhỏ có thể trú trong hốc rễ, sống nhờ hạt, côn trùng và lớp lá mục — những nguồn thức ăn còn sót lại sau thảm họa.
   - **EN** — SHELTER — **Root hollows & seeds**: As plants withered and large plant-eaters starved, small mammals could shelter in root hollows and live on seeds, insects and leaf litter — the food that remained after the disaster.

---

## CHƯƠNG II: ĐỨNG DẬY GIỮA THẢO NGUYÊN · CHAPTER II: RISING ON THE SAVANNA

`chapterId: rise-of-hominins`

### TRƯNG BÀY 04: BƯỚC ĐI THẲNG ĐỨNG · EXHIBIT 04: WALKING UPRIGHT

- **ID:** `stage-04-lucy` · **Index:** `04` · **Watermark:** `PLIOCENE`
- **Gợi ý dàn dựng:** `particleType: dust` · tint sáng `#C9A86A` / tối `#5A4728` · `fogDensity: 0.05` · âm thanh `savanna-wind`
- **Tên phổ thông** — VI: Người vượn phương Nam (“Lucy”) · EN: Southern ape (“Lucy”)
- **Tên khoa học:** *Australopithecus afarensis*
- **Kỷ nguyên** — VI: Thế Pliocen · EN: Pliocene Epoch
- **Niên đại** — VI: ~3,2 triệu năm trước · EN: ~3.2 million years ago

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: 3,2 triệu năm trước | `AGE`: 3.2 million years ago |
| `DUNG TÍCH NÃO`: ~430 cm³ | `BRAIN SIZE`: ~430 cm³ |
| `BƯỚC NGOẶT`: Đi thẳng bằng hai chân | `TURNING POINT`: Walking on two legs |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Trước khi bộ não kịp lớn lên, đôi chân đã đứng thẳng trước — giải phóng đôi tay cho cả một tương lai."
  - EN: "Before the brain grew large, the legs stood up first — freeing the hands for everything that followed."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: Khi khí hậu Đông Phi khô dần, rừng rậm thu hẹp và xen kẽ những trảng cỏ rộng. *Australopithecus afarensis* — nổi tiếng qua bộ xương "Lucy" tìm thấy ở Ethiopia năm 1974 — có khung chậu ngắn, rộng và khớp gối nằm thẳng dưới thân, giúp đi bằng hai chân rất tiết kiệm sức. Họ vẫn giữ cánh tay dài và ngón tay hơi cong, có lẽ để leo cây tìm thức ăn hay ngủ tránh thú dữ. Đứng thẳng giúp họ nhìn xa hơn, bớt hứng nắng gắt và rảnh tay mang theo thức ăn hay con nhỏ.
  - EN: As East Africa's climate grew drier, forests shrank and gave way to patches of open grassland. *Australopithecus afarensis* — famous for the "Lucy" skeleton found in Ethiopia in 1974 — had a short, wide pelvis and knees angled under the body, making two-legged walking very efficient. They kept long arms and slightly curved fingers, probably for climbing to feed or to sleep safely. Standing upright let them see farther, catch less of the harsh midday sun and carry food or infants in their hands.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Đường cong chữ S của cột sống và vòm bàn chân đàn hồi giúp bạn đi bộ hàng giờ là thành quả của hàng triệu năm tiến hóa dáng đi thẳng, mà Lucy là một nhân chứng nổi tiếng.
  - EN: The S-shaped curve of your spine and the springy arches of your feet, which let you walk for hours, are the product of millions of years of upright walking — and Lucy is one of its most famous witnesses.

**Điểm khám phá / Hotspots**

1. `savanna` · `ecology`
   - **VI** — MÔI TRƯỜNG — **Thảo nguyên mở rộng**: Sự nâng lên của vùng tách giãn Đông Phi làm thay đổi lượng mưa, biến rừng liền mạch thành đồng cỏ xen lùm cây. Để đi giữa những cụm thức ăn cách xa nhau, đi bằng hai chân tiết kiệm năng lượng hơn đi bằng bốn chi.
   - **EN** — HABITAT — **Spreading grasslands**: The uplift of East Africa's Rift Valley changed rainfall, breaking continuous forest into grassland dotted with trees. For travelling between scattered patches of food, walking on two legs used less energy than walking on four.
2. `dinofelis` · `hazard`
   - **VI** — THÙ ĐỊCH — **Mèo răng kiếm *Dinofelis***: Loài mèo lớn cỡ báo đốm với răng nanh dẹt sắc, được cho là từng săn cả linh trưởng ở bìa rừng. Không có nanh vuốt mạnh, tổ tiên chúng ta có lẽ đã dựa vào việc sống theo nhóm để cảnh giới lẫn nhau.
   - **EN** — PREDATOR — **Sabre-toothed cat *Dinofelis***: A jaguar-sized cat with flattened, blade-like canines, thought to have hunted primates at the forest edge. Lacking strong fangs or claws, our relatives probably relied on living in groups to keep watch for one another.
3. `laetoli_footprints` · `ecology`
   - **VI** — BẰNG CHỨNG — **Dấu chân Laetoli**: Khoảng 3,66 triệu năm trước ở Tanzania, vài cá thể — nhiều khả năng là *Australopithecus afarensis* — đã bước qua lớp tro núi lửa ẩm. Dấu chân hóa thạch cho thấy họ đặt gót trước và ngón cái nằm sát các ngón khác, rất giống cách chúng ta bước đi.
   - **EN** — EVIDENCE — **The Laetoli footprints**: About 3.66 million years ago in Tanzania, a few individuals — most likely *Australopithecus afarensis* — walked across damp volcanic ash. Their fossil footprints show a heel-first stride with the big toe in line with the others, much like the way we walk.

---

### TRƯNG BÀY 05: ĐÔI BÀN TAY KHÉO LÉO · EXHIBIT 05: SKILFUL HANDS

- **ID:** `stage-05-habilis` · **Index:** `05` · **Watermark:** `OLDOWAN`
- **Gợi ý dàn dựng:** `particleType: dust` · tint sáng `#C2965E` / tối `#563F24` · `fogDensity: 0.05` · âm thanh `savanna-wind`
- **Tên phổ thông** — VI: Người khéo léo · EN: "Handy man"
- **Tên khoa học:** *Homo habilis*
- **Kỷ nguyên** — VI: Đầu Thế Pleistocen · EN: Early Pleistocene
- **Niên đại** — VI: ~2,1 triệu năm trước · EN: ~2.1 million years ago

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: 2,1 triệu năm trước | `AGE`: 2.1 million years ago |
| `DUNG TÍCH NÃO`: ~610 cm³ | `BRAIN SIZE`: ~610 cm³ |
| `BƯỚC NGOẶT`: Chế tác công cụ đá có chủ đích | `TURNING POINT`: Deliberate stone toolmaking |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Hai hòn đá đập vào nhau không chỉ tạo ra một lưỡi cắt sắc bén, mà còn mở khóa nguồn năng lượng nuôi lớn bộ não."
  - EN: "Striking two stones together made more than a sharp edge — it unlocked the energy that would feed a growing brain."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: Là một trong những đại diện sớm nhất của chi *Homo*, *Homo habilis* có hộp sọ lớn hơn rõ rệt so với *Australopithecus*. Công cụ đá Oldowan — những hòn cuội được ghè để lộ cạnh sắc — xuất hiện từ khoảng 2,6 triệu năm trước, và *Homo habilis* là một trong những người đã chế tác, sử dụng chúng. Muốn có cạnh sắc, người thợ phải chọn đúng loại đá và ghè đúng góc. Với công cụ ấy, họ cắt được thịt và đập vỡ xương để lấy tủy giàu chất béo — nguồn "nhiên liệu" quý cho bộ não đang lớn dần.
  - EN: One of the earliest members of the genus *Homo*, *Homo habilis* had a noticeably larger braincase than *Australopithecus*. Oldowan tools — river cobbles knapped to expose a sharp edge — appear from about 2.6 million years ago, and *Homo habilis* was among the people who made and used them. Getting a sharp edge meant choosing the right stone and striking it at the right angle. With these tools they could slice meat and crack bones for fatty marrow — precious fuel for a growing brain.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Khả năng kẹp chính xác giữa ngón cái và các ngón khác, giúp bạn xâu kim hay cầm bút, đã được mài giũa qua hàng triệu năm chế tác và sử dụng công cụ.
  - EN: The precision grip between your thumb and fingers, which lets you thread a needle or hold a pen, was refined over millions of years of making and using tools.

**Điểm khám phá / Hotspots**

1. `oldowan_tools` · `intellect`
   - **VI** — CÔNG CỤ — **Đá ghè Oldowan**: Những hòn cuội được ghè vài nhát để lộ cạnh sắc. Tuy thô sơ, đây là bước nhảy lớn: con người bắt đầu tự tạo ra "răng nanh nhân tạo" thay vì chỉ dựa vào cơ thể mình.
   - **EN** — TOOL — **Oldowan stone tools**: River cobbles struck a few times to expose a sharp edge. Simple as they look, they were a huge leap: people began making their own "artificial teeth" instead of relying on their bodies alone.
2. `bone_marrow` · `ecology`
   - **VI** — NGUỒN THỨC ĂN — **Tủy xương giàu năng lượng**: Khi thú săn mồi đã ăn xong phần thịt, chỉ ai biết dùng đá đập vỡ xương mới lấy được phần tủy giàu calo và chất béo — nguồn dinh dưỡng quan trọng cho cơ quan "đói năng lượng" nhất là bộ não.
   - **EN** — FOOD SOURCE — **Energy-rich marrow**: Once predators had finished the meat, only those who could crack bones with stones could reach the marrow inside, rich in calories and fat — key nourishment for the body's hungriest organ, the brain.
3. `giant_hyena` · `hazard`
   - **VI** — THÙ ĐỊCH — **Linh cẩu khổng lồ**: Những loài linh cẩu cổ đại cỡ lớn cạnh tranh gay gắt quanh xác thú trên thảo nguyên. Người xưa phải phối hợp theo nhóm, cắt lấy phần cần thiết thật nhanh trước khi đối thủ kéo tới.
   - **EN** — PREDATOR — **Giant hyenas**: Large ancient hyenas competed fiercely over carcasses on the savanna. Early humans had to work as a team, taking what they needed quickly before rivals arrived.

---

### TRƯNG BÀY 06: NGỌN LỬA & CUỘC DI CƯ · EXHIBIT 06: FIRE AND THE GREAT JOURNEY

- **ID:** `stage-06-erectus` · **Index:** `06` · **Watermark:** `PLEISTOCENE`
- **Gợi ý dàn dựng:** `particleType: embers` · tint sáng `#B9774A` / tối `#5A2E1C` · `fogDensity: 0.05` · âm thanh `campfire-night`
- **Tên phổ thông** — VI: Người đứng thẳng · EN: "Upright man"
- **Tên khoa học:** *Homo erectus*
- **Kỷ nguyên** — VI: Thế Pleistocen · EN: Pleistocene Epoch
- **Niên đại** — VI: ~1,5 triệu năm trước · EN: ~1.5 million years ago

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: 1,5 triệu năm trước | `AGE`: 1.5 million years ago |
| `DUNG TÍCH NÃO`: ~600–1.100 cm³ | `BRAIN SIZE`: ~600–1,100 cm³ |
| `BƯỚC NGOẶT`: Rời châu Phi & làm quen với lửa | `TURNING POINT`: Leaving Africa & taming fire |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Với đôi chân dài bền bỉ, họ nằm trong số những người đầu tiên bước ra khỏi châu Phi để khám phá phần còn lại của thế giới."
  - EN: "With long, tireless legs, they were among the first people to walk out of Africa and explore the rest of the world."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: *Homo erectus* có tỷ lệ cơ thể gần giống chúng ta: chân dài, hông hẹp, và nhiều khả năng đã có làn da ít lông với nhiều tuyến mồ hôi, giúp đi bộ và chạy bền dưới nắng nóng. Từ khoảng 1,8 triệu năm trước, họ đã có mặt ngoài châu Phi — ở Georgia, Trung Quốc và đảo Java. Bằng chứng chắc chắn về việc dùng lửa có từ khoảng 1 triệu năm trước; lửa giúp nấu chín thức ăn, sưởi ấm và xua thú dữ. Đây là một trong những loài người tồn tại lâu nhất, kéo dài gần 2 triệu năm.
  - EN: *Homo erectus* had body proportions much like ours: long legs, narrow hips and probably less body hair with many sweat glands, helping them walk and run long distances in the heat. By about 1.8 million years ago they had spread beyond Africa — to Georgia, China and the island of Java. Firm evidence of fire use dates to about 1 million years ago; fire meant cooked food, warmth and protection from predators. This was one of the longest-lasting human species, enduring for nearly 2 million years.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Hàm răng nhỏ và hệ tiêu hóa ngắn hơn so với loài vượn phần nào là di sản của việc ăn thức ăn đã được chế biến và nấu chín — giúp cơ thể dồn thêm năng lượng cho bộ não.
  - EN: Your small teeth and shorter gut, compared with other apes, are partly a legacy of eating processed and cooked food — which freed up more energy for the brain.

**Điểm khám phá / Hotspots**

1. `campfire` · `intellect`
   - **VI** — NĂNG LƯỢNG — **Đống lửa trại**: Lửa như một "dạ dày bên ngoài": nấu chín giúp thức ăn dễ tiêu, an toàn hơn và cung cấp nhiều năng lượng hơn. Lửa còn kéo dài buổi tối, tạo không gian để mọi người quây quần và gắn kết.
   - **EN** — ENERGY — **The campfire**: Fire works like an "external stomach": cooking makes food easier to digest, safer and more nourishing. It also lengthened the evening, giving people a place to gather and bond.
2. `acheulean_handaxe` · `intellect`
   - **VI** — CÔNG CỤ — **Rìu tay Acheulean**: Công cụ hình giọt nước được ghè cân đối cả hai mặt. Để làm ra nó, người thợ phải hình dung sẵn hình dáng sản phẩm trước khi gõ nhát đầu tiên — một dấu hiệu của khả năng lập kế hoạch.
   - **EN** — TOOL — **Acheulean hand axe**: A teardrop-shaped tool, carefully shaped on both faces. To make one, the toolmaker had to picture the finished form before the first strike — a sign of planning ahead.
3. `out_of_africa` · `intellect`
   - **VI** — NƠI Ở & DI CƯ — **Mái đá & Hành trình rời châu Phi**: Nhờ khả năng thích nghi và hợp tác, *Homo erectus* rời châu Phi từ khoảng 1,8 triệu năm trước, để lại dấu tích ở Dmanisi (Georgia), Trung Quốc và Java (Indonesia).
   - **EN** — SHELTER & MIGRATION — **Rock shelters & the journey out of Africa**: Adaptable and cooperative, *Homo erectus* left Africa about 1.8 million years ago, leaving traces at Dmanisi (Georgia), in China and on Java (Indonesia).

---

### TRƯNG BÀY 07: NGƯỜI ANH EM KỶ BĂNG HÀ · EXHIBIT 07: OUR ICE AGE COUSINS

- **ID:** `stage-07-neanderthal` · **Index:** `07` · **Watermark:** `ICE AGE`
- **Gợi ý dàn dựng:** `particleType: snow` · tint sáng `#A9BCC8` / tối `#2E3E4A` · `fogDensity: 0.08` · âm thanh `blizzard`
- **Tên phổ thông** — VI: Người Neanderthal · EN: Neanderthals
- **Tên khoa học:** *Homo neanderthalensis*
- **Kỷ nguyên** — VI: Cuối Thế Pleistocen · EN: Late Pleistocene
- **Niên đại** — VI: ~100.000 năm trước · EN: ~100,000 years ago

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: 400.000 – 40.000 năm trước | `AGE`: 400,000 – 40,000 years ago |
| `DUNG TÍCH NÃO`: ~1.450 cm³ | `BRAIN SIZE`: ~1,450 cm³ |
| `BƯỚC NGOẶT`: Chăm sóc cộng đồng & chinh phục giá lạnh | `TURNING POINT`: Caring for others & mastering the cold |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Không hề thô lỗ hay kém cỏi — họ là những bậc thầy sinh tồn vạm vỡ, có bộ não lớn và biết chăm sóc nhau giữa Kỷ Băng Hà."
  - EN: "Neither brutish nor slow — they were powerful survival experts with large brains who cared for one another through the Ice Age."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: Tiến hóa ở châu Âu và Tây Á giá lạnh, người Neanderthal có lồng ngực rộng, tay chân chắc khỏe và khoang mũi lớn. Họ làm giáo gỗ gắn mũi đá, dùng nhựa vỏ cây bạch dương làm keo, thuộc da thú để khoác chống rét, và chăm sóc người bị thương hay già yếu trong nhiều năm. Khi *Homo sapiens* lan ra khỏi châu Phi, hai nhóm người đã gặp gỡ và có con chung ở nhiều nơi, trước khi người Neanderthal biến mất khoảng 40.000 năm trước.
  - EN: Evolving in cold Europe and western Asia, Neanderthals had broad chests, sturdy limbs and large nasal cavities. They made wooden spears tipped with stone, used birch-bark tar as glue, prepared animal hides to wrap themselves against the cold, and cared for injured or elderly members for years. As *Homo sapiens* spread out of Africa, the two groups met and had children together in several places, before Neanderthals disappeared about 40,000 years ago.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Nếu tổ tiên của bạn từng sống ngoài châu Phi, khoảng 1–2% bộ gen của bạn đến từ người Neanderthal — một số đoạn gen trong đó ảnh hưởng tới hệ miễn dịch và làn da.
  - EN: If your ancestors lived outside Africa, about 1–2% of your genome comes from Neanderthals — some of those genes influence the immune system and skin.

**Điểm khám phá / Hotspots**

1. `glacier` · `hazard`
   - **VI** — BIẾN CỐ KHÍ HẬU — **Kỷ Băng Hà khắc nghiệt**: Những đợt lạnh kéo dài hàng chục nghìn năm biến nhiều vùng châu Âu thành thảo nguyên băng giá. Sống sót đòi hỏi rất nhiều năng lượng mỗi ngày và kỹ năng giữ ấm bậc thầy.
   - **EN** — CLIMATE EVENT — **A harsh Ice Age**: Cold spells lasting tens of thousands of years turned much of Europe into frozen steppe. Survival demanded huge amounts of energy every day and real mastery of staying warm.
2. `mammoth` · `ecology`
   - **VI** — CON MỒI — **Voi ma mút lông xoăn**: Một con voi ma mút cung cấp thịt và mỡ cho cả nhóm trong thời gian dài, cùng da, xương và ngà để dùng vào nhiều việc. Săn những con thú khổng lồ này ở cự ly gần đòi hỏi lòng dũng cảm và sự phối hợp chặt chẽ.
   - **EN** — PREY — **Woolly mammoth**: A single mammoth could feed a group for a long time with meat and fat, and provide hide, bone and ivory for many uses. Hunting such giants at close range took courage and tight teamwork.
3. `levallois_spear` · `intellect`
   - **VI** — CÔNG CỤ — **Mũi giáo Levallois & Da thú**: Kỹ thuật ghè đá Levallois cho phép tạo ra mũi nhọn có hình dạng định trước. Người Neanderthal cũng biết thuộc da thú để giữ ấm trong bão tuyết.
   - **EN** — TOOL — **Levallois points & animal hides**: The Levallois knapping technique produced stone points of a planned shape. Neanderthals also knew how to prepare hides to keep warm in blizzards.
4. `cave_shelter` · `intellect`
   - **VI** — NƠI Ở — **Hang đá sưởi ấm**: Hang động che gió tuyết và còn lưu giữ bằng chứng về lòng nhân ái: những bộ xương từng bị chấn thương nặng nhưng đã lành, như ở hang Shanidar (Iraq), cho thấy người bị thương đã được chăm sóc lâu dài.
   - **EN** — SHELTER — **A warm cave**: Caves kept out wind and snow, and they also preserve evidence of compassion: skeletons with severe injuries that had healed, as at Shanidar Cave (Iraq), show that the injured were cared for over long periods.

---

## CHƯƠNG III: HÀNH TRÌNH HOMO SAPIENS · CHAPTER III: THE JOURNEY OF HOMO SAPIENS

`chapterId: homo-sapiens`

### TRƯNG BÀY 08: THỨC TỈNH NHẬN THỨC · EXHIBIT 08: THE AWAKENING MIND

- **ID:** `stage-08-sapiens-early` · **Index:** `08` · **Watermark:** `COGNITIVE`
- **Gợi ý dàn dựng:** `particleType: embers` · tint sáng `#A87C5A` / tối `#3E2A1E` · `fogDensity: 0.06` · âm thanh `cave-echo`
- **Tên phổ thông** — VI: *Homo sapiens* thời Đồ đá cũ muộn · EN: Early *Homo sapiens*
- **Tên khoa học** — VI: *Homo sapiens* (Thời kỳ Đồ đá cũ muộn) · EN: *Homo sapiens* (Upper Paleolithic)
- **Kỷ nguyên** — VI: Thế Pleistocen muộn · EN: Late Pleistocene
- **Niên đại** — VI: ~40.000 năm trước · EN: ~40,000 years ago

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: Xuất hiện ~300.000 năm trước | `AGE`: Appeared ~300,000 years ago |
| `DUNG TÍCH NÃO`: ~1.350 cm³ | `BRAIN SIZE`: ~1,350 cm³ |
| `BƯỚC NGOẶT`: Ngôn ngữ phức tạp & tư duy biểu tượng | `TURNING POINT`: Complex language & symbolic thought |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Điều làm nên chúng ta không phải sức mạnh cơ bắp, mà là khả năng kể chuyện, tưởng tượng và hợp tác với cả những người chưa từng gặp."
  - EN: "What sets us apart is not muscle, but the power to tell stories, imagine, and cooperate even with strangers."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: *Homo sapiens* xuất hiện ở châu Phi khoảng 300.000 năm trước. Những dấu hiệu tư duy biểu tượng — như đất son được khắc họa tiết và chuỗi hạt vỏ ốc — tích lũy dần ở châu Phi, rồi bùng nở mạnh mẽ khi con người lan khắp thế giới. Nhờ ngôn ngữ linh hoạt, họ truyền lại kinh nghiệm, lên kế hoạch săn bắn phức tạp và gắn kết những cộng đồng lớn bằng niềm tin chung. Họ vẽ tranh trên vách hang, thổi sáo xương và làm đồ trang sức mang ý nghĩa.
  - EN: *Homo sapiens* appeared in Africa about 300,000 years ago. Signs of symbolic thought — engraved ochre, shell beads — built up gradually in Africa, then flourished as people spread across the world. With flexible language they passed on experience, planned complex hunts and bound large communities together through shared beliefs. They painted cave walls, played bone flutes and made jewellery full of meaning.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Mỗi khi bạn rung động trước một bản nhạc, một bộ phim, hay cùng người lạ hướng tới một mục tiêu chung, bạn đang dùng chính năng lực tưởng tượng và hợp tác đã nở rộ từ thời kỳ này.
  - EN: Whenever a song or a film moves you, or you work with strangers toward a shared goal, you are using the same power of imagination and cooperation that blossomed in this age.

**Điểm khám phá / Hotspots**

1. `cave_art` · `intellect`
   - **VI** — VĂN HÓA — **Tranh vẽ trên vách hang**: Những hình bò rừng, ngựa hoang vẽ bằng đất son và than củi — từ đảo Sulawesi (Indonesia, hơn 45.000 năm tuổi) tới hang Lascaux (Pháp, khoảng 17.000 năm tuổi) — cho thấy khả năng tư duy trừu tượng và mong muốn lưu giữ ký ức.
   - **EN** — CULTURE — **Cave paintings**: Wild cattle and horses painted in ochre and charcoal — from Sulawesi (Indonesia, over 45,000 years old) to Lascaux (France, about 17,000 years old) — reveal abstract thinking and a desire to preserve memories.
2. `bone_flute` · `intellect`
   - **VI** — CÔNG CỤ & NGHỆ THUẬT — **Sáo xương & Kim khâu**: Chiếc sáo làm từ xương cánh kền kền tìm thấy ở hang Hohle Fels (Đức), hơn 35.000 năm tuổi, nằm trong số những nhạc cụ cổ nhất từng được biết. Kim khâu bằng xương giúp may quần áo vừa vặn, mở đường tới những vùng lạnh giá.
   - **EN** — TOOLS & ART — **Bone flute & sewing needles**: A flute carved from a vulture's wing bone at Hohle Fels Cave (Germany), more than 35,000 years old, is among the oldest known musical instruments. Bone needles allowed fitted clothing, opening the way to colder lands.
3. `hide_tent` · `intellect`
   - **VI** — NƠI Ở — **Lều da thú cộng đồng**: Những khu trại dựng bằng khung gỗ hoặc xương và phủ da thú là điểm hẹn của các mạng lưới trao đổi đá quý, vỏ ốc biển trải dài hàng trăm cây số.
   - **EN** — SHELTER — **Shared hide tents**: Camps built from wood or bone frames covered in hides were meeting points for networks that traded fine stone and sea shells across hundreds of kilometres.

---

### TRƯNG BÀY 09: NÔNG NGHIỆP & CHỮ VIẾT · EXHIBIT 09: FARMING AND WRITING

- **ID:** `stage-09-agriculture` · **Index:** `09` · **Watermark:** `NEOLITHIC`
- **Gợi ý dàn dựng:** `particleType: spores` · tint sáng `#B7A86A` / tối `#4A4426` · `fogDensity: 0.045` · âm thanh `river-village`
- **Tên phổ thông** — VI: Cư dân định cư & Bình minh văn minh · EN: Settled farmers & the dawn of civilisation
- **Tên khoa học** — VI: *Homo sapiens* (Thời kỳ Đồ đá mới – Sơ sử) · EN: *Homo sapiens* (Neolithic – early history)
- **Kỷ nguyên** — VI: Thế Holocen · EN: Holocene Epoch
- **Niên đại** — VI: ~10.000 – 5.000 năm trước · EN: ~10,000 – 5,000 years ago

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: ~10.000 – 5.000 năm trước | `AGE`: ~10,000 – 5,000 years ago |
| `MÔI TRƯỜNG`: Thung lũng sông màu mỡ | `HABITAT`: Fertile river valleys |
| `BƯỚC NGOẶT`: Thuần hóa cây trồng & phát minh chữ viết | `TURNING POINT`: Domestication & the invention of writing |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Khi hạt giống đầu tiên được gieo xuống đất và nét chữ đầu tiên được khắc lên đất sét, con người bắt đầu tự viết nên lịch sử của mình."
  - EN: "When the first seeds were sown and the first marks pressed into clay, people began writing their own history."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: Khi Kỷ Băng Hà kết thúc và khí hậu ổn định hơn, con người ở nhiều nơi đã độc lập thuần hóa cây trồng và vật nuôi: lúa mì, lúa mạch ở vùng Lưỡi liềm Màu mỡ; lúa gạo ở lưu vực sông Dương Tử; kê ở lưu vực Hoàng Hà; ngô ở Trung Mỹ. Lương thực dư thừa giúp dân số tăng, làng mạc rồi thành thị ra đời, kéo theo sự phân công lao động. Để ghi chép kho thóc và thuế, chữ viết xuất hiện cách đây hơn 5.000 năm — từ đó tri thức không còn mất đi theo mỗi thế hệ.
  - EN: As the Ice Age ended and the climate steadied, people in several regions independently domesticated plants and animals: wheat and barley in the Fertile Crescent, rice in the Yangtze basin, millet along the Yellow River, maize in Mesoamerica. Surplus food let populations grow; villages and then cities appeared, along with specialised jobs. To keep track of grain stores and taxes, writing emerged more than 5,000 years ago — and knowledge no longer vanished with each generation.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Bữa cơm mỗi ngày, thành phố bạn sống, luật lệ và từng dòng chữ bạn đang đọc đều xây trên nền móng của cuộc chuyển mình sang nông nghiệp.
  - EN: Your daily meals, the city you live in, its laws and every word you are reading now are built on the foundations laid by the shift to farming.

**Điểm khám phá / Hotspots**

1. `wheat_field` · `ecology`
   - **VI** — THỨC ĂN — **Ruộng ngũ cốc & Gia súc**: Chọn giữ những hạt giống không tự rụng và thuần hóa cừu, dê, bò, lợn đã biến một mảnh đất nhỏ thành nguồn nuôi sống hàng nghìn người.
   - **EN** — FOOD — **Grain fields & livestock**: Saving seeds that did not fall from the stalk, and taming sheep, goats, cattle and pigs, turned a small plot of land into food for thousands of people.
2. `cuneiform_tablet` · `intellect`
   - **VI** — VĂN HÓA — **Bảng đất sét chữ hình nêm**: Ra đời ở Lưỡng Hà khoảng 3.200 năm trước Công nguyên, những bảng đất sét ban đầu dùng để ghi sổ sách, rồi dần trở thành nơi lưu giữ văn chương, toán học và thiên văn.
   - **EN** — CULTURE — **Cuneiform clay tablets**: Born in Mesopotamia around 3200 BCE, clay tablets were first used for accounts, then grew into a home for literature, mathematics and astronomy.
3. `mudbrick_house` · `intellect`
   - **VI** — NƠI Ở — **Nhà gạch bùn & Kho thóc**: Nhà cửa kiên cố tạo ra khái niệm "quê hương" và của cải lâu dài, đặt viên gạch đầu tiên cho các đô thị cổ đại.
   - **EN** — SHELTER — **Mud-brick houses & granaries**: Permanent homes created the idea of a "home town" and lasting property, laying the first bricks of the ancient cities.

---

### TRƯNG BÀY 10: CÁCH MẠNG CÔNG NGHIỆP · EXHIBIT 10: THE INDUSTRIAL REVOLUTION

- **ID:** `stage-10-industrial` · **Index:** `10` · **Watermark:** `INDUSTRIAL`
- **Gợi ý dàn dựng:** `particleType: ash` · tint sáng `#8E8A84` / tối `#34322F` · `fogDensity: 0.07` · âm thanh `industrial-hum`
- **Tên phổ thông** — VI: Xã hội cơ khí & Đô thị hóa · EN: Machines & the growth of cities
- **Tên khoa học** — VI: *Homo sapiens* (Kỷ nguyên Công nghiệp) · EN: *Homo sapiens* (Industrial Age)
- **Kỷ nguyên** — VI: Thế Holocen · EN: Holocene Epoch
- **Niên đại** — VI: Thế kỷ 18 – 19 · EN: 18th – 19th centuries

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: ~1760 – 1900 | `AGE`: ~1760 – 1900 |
| `NĂNG LƯỢNG`: Than đá, hơi nước & điện | `ENERGY`: Coal, steam & electricity |
| `BƯỚC NGOẶT`: Cơ giới hóa & sản xuất hàng loạt | `TURNING POINT`: Mechanisation & mass production |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Con người khai mở nguồn năng lượng tích tụ hàng trăm triệu năm dưới lòng đất, biến sức mạnh máy móc thành động cơ của cả hành tinh."
  - EN: "People unlocked energy stored underground for hundreds of millions of years, and made machine power the engine of the whole planet."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: Chỉ trong khoảng hai thế kỷ, động cơ hơi nước, đường sắt và điện đã làm thay đổi đời sống ở nhiều nơi trên thế giới sâu sắc hơn hàng nghìn năm trước đó. Máy móc gánh bớt sức lao động cơ bắp, y học và vệ sinh công cộng đẩy lùi dịch bệnh giúp tuổi thọ tăng mạnh, còn máy in chạy bằng hơi nước đưa sách báo đến hàng triệu người. Nhưng đây cũng là lúc hoạt động của một loài sinh vật bắt đầu làm thay đổi rõ rệt thành phần khí quyển Trái Đất.
  - EN: In roughly two centuries, steam engines, railways and electricity changed life in many parts of the world more deeply than the thousands of years before. Machines took over much muscle work, medicine and public sanitation pushed back disease so lifespans rose sharply, and steam-powered presses put books and newspapers in millions of hands. But this was also when the activity of a single species began to noticeably change the makeup of Earth's atmosphere.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Nhịp sống theo đồng hồ từng phút, mạng lưới giao thông tốc độ cao và dòng điện thắp sáng ngôi nhà bạn đều bắt nguồn từ cuộc cách mạng này.
  - EN: Life timed to the minute, high-speed transport networks and the electricity that lights your home all trace back to this revolution.

**Điểm khám phá / Hotspots**

1. `steam_engine` · `intellect`
   - **VI** — CÔNG CỤ BƯỚC NGOẶT — **Động cơ hơi nước & Đường sắt**: Lần đầu tiên vận tải trên đất liền không còn phụ thuộc vào sức người hay sức ngựa; khoảng cách giữa các thành phố bị thu hẹp từ nhiều ngày xuống còn vài giờ.
   - **EN** — GAME-CHANGING TOOL — **Steam engines & railways**: For the first time, land travel no longer depended on human or horse power; journeys between cities shrank from days to hours.
2. `smokestack` · `hazard`
   - **VI** — MÔI TRƯỜNG — **Ống khói & Bầu khí quyển thay đổi**: Đốt than, dầu và khí giải phóng lượng lớn khí nhà kính từng bị chôn vùi từ thời cổ đại, đặt ra thách thức khí hậu lớn nhất của thế kỷ 21.
   - **EN** — ENVIRONMENT — **Smokestacks & a changing atmosphere**: Burning coal, oil and gas releases vast amounts of greenhouse gases that had been locked away since ancient times, creating the greatest climate challenge of the 21st century.
3. `press_and_light` · `intellect`
   - **VI** — TRI THỨC & ĐỜI SỐNG — **Máy in hơi nước & Ánh sáng điện**: Sách báo giá rẻ giúp nhiều người biết đọc hơn bao giờ hết, còn bóng đèn điện giúp các thành phố sáng rực khi màn đêm buông xuống.
   - **EN** — KNOWLEDGE & DAILY LIFE — **Steam presses & electric light**: Cheap books and newspapers helped more people read than ever before, and the electric light bulb kept cities glowing after dark.

---

### TRƯNG BÀY 11: THỜI ĐẠI CÔNG NGHỆ & KẾT NỐI · EXHIBIT 11: THE CONNECTED AGE

- **ID:** `stage-11-digital` · **Index:** `11` · **Watermark:** `ANTHROPOCENE`
- **Gợi ý dàn dựng:** `particleType: data` · tint sáng `#7FA7C4` / tối `#1C3346` · `fogDensity: 0.04` · âm thanh `city-night`
- **Tên phổ thông** — VI: Con người hiện đại & Kỷ nguyên số · EN: Modern humans & the digital age
- **Tên khoa học** — VI: *Homo sapiens* (Thế kỷ 21) · EN: *Homo sapiens* (21st century)
- **Kỷ nguyên** — VI: Hiện tại · EN: The present
- **Niên đại** — VI: Thế kỷ 20 – Nay · EN: 20th century – today

**Telemetry**

| VI | EN |
| :--- | :--- |
| `NIÊN ĐẠI`: Thế kỷ 20 – Hiện tại | `AGE`: 20th century – today |
| `KẾT NỐI`: Mạng tri thức toàn cầu & trí tuệ nhân tạo | `CONNECTIVITY`: A global web of knowledge & artificial intelligence |
| `BƯỚC NGOẶT`: Vi mạch & bay vào không gian | `TURNING POINT`: Microchips & spaceflight |

**Hồ sơ / Dossier**

- **Câu dẫn / Hook**
  - VI: "Từ hòn đá ghè thô sơ đến vi mạch chứa hàng tỷ bóng bán dẫn — trí tuệ con người nay kết nối thành một mạng lưới bao quanh Trái Đất."
  - EN: "From a roughly knapped stone to a microchip holding billions of transistors — human minds now link up in a web that wraps the Earth."
- **Câu chuyện tiến hóa / Evolution story**
  - VI: Chỉ trong vài thập kỷ, nhân loại đã khắc hàng tỷ công tắc siêu nhỏ lên những phiến silicon, kết nối hàng tỷ người qua Internet, đọc trọn bộ gen người (hoàn tất năm 2003) và tạo ra trí tuệ nhân tạo. Ở ngã rẽ của thế kỷ 21, thách thức lớn nhất của *Homo sapiens* không còn là sống sót trước thú dữ, mà là dùng chính trí tuệ của mình để sống hài hòa với thiên nhiên và vươn ra ngoài hành tinh mẹ.
  - EN: In just a few decades, humanity has etched billions of tiny switches onto slices of silicon, connected billions of people through the Internet, read the complete human genome (finished in 2003) and created artificial intelligence. At the crossroads of the 21st century, the greatest challenge for *Homo sapiens* is no longer surviving predators, but using our own intelligence to live in balance with nature and reach beyond our home planet.
- **Dấu ấn còn lại trong bạn / Its legacy in you**
  - VI: Chính bạn là chương tiếp theo của hành trình 500 triệu năm này — mỗi lựa chọn hôm nay đều góp phần định hình tương lai của loài người và Trái Đất.
  - EN: You are the next chapter of this 500-million-year journey — every choice you make today helps shape the future of humanity and the Earth.

**Điểm khám phá / Hotspots**

1. `microchip` · `intellect`
   - **VI** — CÔNG CỤ — **Vi mạch & Trí tuệ nhân tạo**: Nếu công cụ đá nối dài đôi tay, thì máy tính và trí tuệ nhân tạo đang nối dài khả năng phân tích, sáng tạo và giải quyết những bài toán phức tạp của bộ não.
   - **EN** — TOOL — **Microchips & artificial intelligence**: If stone tools extended our hands, computers and artificial intelligence are extending the brain's power to analyse, create and solve complex problems.
2. `green_city` · `intellect`
   - **VI** — NƠI Ở — **Đô thị xanh & Năng lượng tái tạo**: Điện mặt trời, điện gió và kiến trúc sinh thái đánh dấu nỗ lực chuyển từ khai thác sang phát triển bền vững cùng thiên nhiên.
   - **EN** — SHELTER — **Green cities & renewable energy**: Solar power, wind power and ecological architecture mark the effort to move from exploiting nature to thriving alongside it.
3. `rocket_telescope` · `intellect`
   - **VI** — KHÁT VỌNG — **Tên lửa & Kính thiên văn không gian**: Lần đầu tiên trong lịch sử sự sống trên Trái Đất, một loài sinh vật đã gửi những "đôi mắt" ra ngoài vũ trụ để tìm hiểu nguồn gốc của chính mình.
   - **EN** — ASPIRATION — **Rockets & space telescopes**: For the first time in the history of life on Earth, a species has sent "eyes" out into the cosmos to learn where it came from.

---

## MỐC 12: KẾT MÀN QUỸ ĐẠO (`OUTRO`)

- **Hình ảnh 3D:** Camera nâng dần từ Trưng bày 11, xuyên ngược tầng mây ra quỹ đạo tĩnh lặng. Trái Đất xoay chậm với viền khí quyển xanh lam và mạng lưới đèn đô thị vàng ấm ở bán cầu đêm.
- **Thông điệp kết / Closing message**
  - VI: "Từ một mầm sống bé nhỏ dưới đáy biển — đến loài duy nhất biết ngước nhìn lại chính ngôi nhà của mình."
  - EN: "From a tiny spark of life on the sea floor — to the only species that can look back at its own home."
- **Nút / Buttons** — VI: `Xem bản đồ tiến hóa` · `Bắt đầu lại hành trình` — EN: `View the evolution map` · `Start the journey again`

---

## BẢN ĐỒ TIẾN HÓA · EVOLUTION MAP

**Tiêu đề / Title** — VI: Bản đồ tiến hóa · EN: Evolution map

**Lời mở / Intro**
- VI: Tiến hóa không phải một bậc thang đi lên, mà là một cái cây nhiều nhánh. Mười một trưng bày bạn vừa đi qua là những đại diện cho các bước ngoặt lớn — không phải một chuỗi tổ tiên nối tiếp nhau. Có những nhánh họ hàng từng sống cùng thời với tổ tiên chúng ta, rồi lụi tàn.
- EN: Evolution is not a ladder climbing upward but a tree with many branches. The eleven exhibits you visited represent major turning points — not a single chain of ancestors. Some branches of our family lived alongside our ancestors, then faded away.

**Chú giải / Legend** — VI: `Trưng bày` · `Nhánh họ hàng` · `Bạn đang ở đây` — EN: `Exhibit` · `Related branch` · `You are here`

**Dữ liệu trục thời gian (`map.ts`, trục log; "hiện tại" = 10 năm để tránh log(0)):**

| Nút | `yearsAgo` | Làn |
| :--- | ---: | :--- |
| `stage-01-pikaia` | 508.000.000 | chính |
| `stage-02-tiktaalik` | 375.000.000 | chính |
| `stage-03-purgatorius` | 66.000.000 | chính |
| `stage-04-lucy` | 3.200.000 | chính |
| `stage-05-habilis` | 2.100.000 | chính |
| `stage-06-erectus` | 1.500.000 | chính |
| `stage-07-neanderthal` | 100.000 | nhánh từ trục *Homo* (hiển thị như trưng bày nằm trên nhánh bên) |
| `stage-08-sapiens-early` | 40.000 | chính |
| `stage-09-agriculture` | 10.000 | chính |
| `stage-10-industrial` | 250 | chính |
| `stage-11-digital` | 10 | chính |

**Nhánh họ hàng / Related branches** (`branchesFromStageId` = trưng bày gần nhất trên trục chính):

1. `paranthropus` · *Paranthropus boisei* · 2.300.000 → 1.200.000 · nhánh từ `stage-04-lucy`
   - VI: "Người hạt dẻ" với hàm và răng hàm khổng lồ để nhai thức ăn cứng. Sống cùng thời với *Homo* sớm ở Đông Phi rồi tuyệt chủng — một nhánh bên, không phải tổ tiên của chúng ta.
   - EN: The "Nutcracker Man", with huge jaws and molars for chewing tough food. It lived alongside early *Homo* in East Africa, then died out — a side branch, not our ancestor.
2. `heidelbergensis` · *Homo heidelbergensis* · 700.000 → 200.000 · nhánh từ `stage-06-erectus`
   - VI: Có thể là họ hàng gần với tổ tiên chung của người Neanderthal và *Homo sapiens*; các nhà khoa học vẫn đang tranh luận về vị trí chính xác của nhóm này.
   - EN: Possibly close to the common ancestor of Neanderthals and *Homo sapiens*; scientists still debate exactly where this group belongs.
3. `naledi` · *Homo naledi* · 335.000 → 236.000 · nhánh từ `stage-06-erectus`
   - VI: Phát hiện trong một hệ thống hang sâu ở Nam Phi; bộ não nhỏ nhưng sống cùng thời với *Homo sapiens* sớm — minh chứng rằng tiến hóa không đi theo một đường thẳng.
   - EN: Found deep in a South African cave system; small-brained, yet alive at the same time as early *Homo sapiens* — proof that evolution does not run in a straight line.
4. `denisovan` · Người Denisova / Denisovans · ~400.000 → ~50.000 · nhánh từ `stage-07-neanderthal`
   - VI: Nhánh "chị em" của người Neanderthal ở châu Á, được biết đến chủ yếu qua DNA từ một mẩu xương ngón tay. Gen của họ vẫn còn ở nhiều người Đông Nam Á hải đảo, Papua và giúp người Tây Tạng thích nghi với độ cao.
   - EN: A "sister" group of the Neanderthals in Asia, known mostly from DNA in a finger bone. Their genes survive in many people of Island Southeast Asia and Papua, and help Tibetans live at high altitude.
5. `floresiensis` · *Homo floresiensis* · ~100.000 → ~50.000 · nhánh từ `stage-06-erectus`
   - VI: "Người Hobbit" cao khoảng 1 mét trên đảo Flores (Indonesia) — một nhánh người nhỏ bé sống biệt lập trên đảo trong thời gian rất dài.
   - EN: The "Hobbit", about 1 metre tall, from the island of Flores (Indonesia) — a small human lineage that lived in island isolation for a very long time.

**Chú thích cuối / Footnote**
- VI: Niên đại là ước tính khoa học và có thể được điều chỉnh khi có phát hiện mới.
- EN: Dates are scientific estimates and may change as new discoveries are made.

---

## HOTSPOT HOVER TEASERS (ALL 34 HOTSPOTS, BILINGUAL VI / EN)

Displayed inside the expanded full-width hover callout directly below the hotspot's role label and full title (`HotspotContent.hoverTeaser` in `content/vi.ts` and `content/en.ts`). Keep each teaser concise (1 short inviting sentence, 0% technical jargon).

| Stage | Hotspot ID | VI (`hoverTeaser`) | EN (`hoverTeaser`) |
| :--- | :--- | :--- | :--- |
| 01 | `anomalocaris` | Kẻ săn mồi nửa mét với mắt kép sắc bén và đôi càng đầy gai. | Half-metre predator with sharp compound eyes and spiny grasping claws. |
| 01 | `microbial_mat` | Thảm vi khuẩn quang hợp và phù du nuôi sống cả đáy biển Cambri. | Photosynthetic mats and drifting plankton powering the Cambrian sea floor. |
| 01 | `burgess_shale` | Lớp bùn mịn 508 triệu năm lưu giữ cả phần thân mềm quý hiếm. | Fine 508-million-year-old mud preserving rare soft-bodied fossils. |
| 02 | `archaeopteris_forest` | Những cánh rừng cổ đầu tiên phủ xanh đất liền và tạo vùng nước nông. | Earth's first forests greening the land and shaping shallow riverbanks. |
| 02 | `arthropods` | Nhện cổ và cuốn chiếu — nguồn đạm dồi dào đang chờ trên bờ. | Early spiders and millipedes offering rich food ashore. |
| 02 | `dunkleosteus` | Cá bọc giáp khổng lồ với hàm xương sắc như lưỡi kéo ngoài biển sâu. | Giant armoured fish with shear-like bony jaws patrolling deeper waters. |
| 03 | `meteor` | Tiểu hành tinh rộng 10 km khép lại kỷ nguyên khủng long. | A 10 km asteroid that closed the age of dinosaurs. |
| 03 | `dinosaur` | Hàng chục triệu năm sống về đêm giúp thú mài giũa thính giác và bộ lông. | Tens of millions of nocturnal years honed mammals' hearing and warm fur. |
| 03 | `burrow` | Hốc rễ cây và hạt khô che chở những sinh vật nhỏ qua mùa đông tro bụi. | Root hollows and dry seeds sheltering small survivors through the ash winter. |
| 04 | `savanna` | Đồng cỏ xen lùm cây mở rộng khiến dáng đi hai chân tiết kiệm sức hơn. | Expanding grasslands made walking on two legs far more energy-efficient. |
| 04 | `dinofelis` | Mèo răng kiếm cỡ báo đốm từng rình mồi dọc bìa rừng Đông Phi. | A jaguar-sized sabre-toothed cat prowling East Africa's forest edges. |
| 04 | `laetoli_footprints` | Dấu chân in trên tro núi lửa 3,66 triệu năm cho thấy bước đặt gót như ta. | Volcanic-ash tracks from 3.66 million years ago showing a human-like stride. |
| 05 | `oldowan_tools` | Những hòn cuội ghè sắc cạnh — "răng nanh nhân tạo" đầu tiên của loài người. | Knapped river cobbles — humanity's earliest sharp cutting edges. |
| 05 | `bone_marrow` | Đập vỡ xương ống mở ra nguồn tủy giàu béo nuôi lớn bộ não. | Cracking bones unlocked rich fatty marrow to fuel a growing brain. |
| 05 | `giant_hyena` | Linh cẩu tiền sử nặng hơn trăm ký cạnh tranh khốc liệt trên thảo nguyên. | Prehistoric giant hyenas competing fiercely for meat on the plains. |
| 06 | `campfire` | Ngọn lửa xua thú dữ, nấu chín thức ăn và kéo dài buổi tối quây quần. | Controlled fire cooked food, warded off predators, and gathered groups at night. |
| 06 | `acheulean_handaxe` | Rìu tay hình giọt nước cân xứng hai mặt theo hình dung có sẵn trong đầu. | Symmetrical teardrop handaxes shaped from a clear mental template. |
| 06 | `out_of_africa` | Những bước chân bền bỉ đầu tiên vượt châu Phi tiến sang châu Á và châu Âu. | Endurance travellers among the first to journey beyond Africa across Eurasia. |
| 07 | `glacier` | Gió lạnh Kỷ Băng Hà rèn nên thân hình vạm vỡ giữ nhiệt vượt trội. | Ice-Age cold shaped sturdy, heat-conserving bodies across Eurasia. |
| 07 | `mammoth` | Săn voi ma mút đòi hỏi tinh thần phối hợp chặt chẽ của cả nhóm. | Hunting woolly mammoths demanded close teamwork and careful planning. |
| 07 | `levallois_spear` | Kỹ thuật ghè đá tinh vi tạo mũi giáo sắc buộc chắc vào cán gỗ. | Precision stone flaking produced sharp spearheads bound tightly to wooden shafts. |
| 07 | `cave_shelter` | Hang đá giữ ấm, nơi lưu lại dấu tích chăm sóc người già yếu và người bệnh. | Sheltered caves preserving early evidence of caring for the sick and elderly. |
| 08 | `cave_art` | Bò rừng và dấu bàn tay vẽ bằng thổ hoàng khẳng định tư duy biểu tượng. | Ochre beasts and hand stencils revealing rich symbolic imagination. |
| 08 | `bone_flute` | Sáo xương chim hơn 35.000 năm và kim khâu mở đầu âm nhạc cùng trang phục ấm. | Bird-bone flutes and eyed needles marking early music and tailored warmth. |
| 08 | `hide_tent` | Lều da thú và mạng lưới trao đổi mở rộng cộng đồng vượt xa một gia đình. | Hide shelters and trade networks linking communities far beyond one family. |
| 09 | `wheat_field` | Gieo hạt lúa mì, lúa gạo và thuần hóa gia súc nuôi sống dân số đông đảo. | Farming grain and herding livestock fed rapidly growing settled communities. |
| 09 | `cuneiform_tablet` | Những nét chữ đầu tiên khắc trên đất sét giúp tri thức vượt qua trí nhớ cá nhân. | Early wedge-shaped script pressed into clay let knowledge outlive memory. |
| 09 | `mudbrick_house` | Nhà gạch bùn và kho thóc đặt nền móng cho làng mạc, thị trấn và đô thị cổ. | Mudbrick homes and granaries laid the groundwork for villages and early cities. |
| 10 | `steam_engine` | Động cơ hơi nước giải phóng sức lao động khỏi giới hạn cơ bắp và sức gió. | Steam power broke free from the limits of muscle, wind, and flowing water. |
| 10 | `smokestack` | Những ống khói than đá đánh dấu thời đại con người biến đổi cả khí hậu hành tinh. | Coal smokestacks signalled an era when humanity began reshaping Earth's climate. |
| 10 | `press_and_light` | Máy in hơi nước và ánh đèn điện giúp tri thức lan tỏa khắp hành tinh cả ngày lẫn đêm. | Steam presses and electric light spread knowledge day and night worldwide. |
| 11 | `microchip` | Hàng tỷ bóng bán dẫn trên phiến silicon nối dài sức phân tích của trí tuệ. | Billions of switches on silicon extending the reach of human thought. |
| 11 | `green_city` | Kiến trúc sinh thái, điện gió và mặt trời hướng tới sống hài hòa cùng thiên nhiên. | Biophilic design, wind, and solar power striving for balance with nature. |
| 11 | `rocket_telescope` | Những "đôi mắt" gửi ra vũ trụ giúp nhân loại lần tìm chính cội nguồn của mình. | Eyes launched into deep space to trace where we ourselves came from. |

---

## UI GLOSSARY (`museum` i18n slice)

> **UX Scope:** User-facing chrome keeps only essential exhibition controls (no Lobby metadata counters, no manual Reading Mode toggle, no TopNavBar discovery pill, and no Intro Resume button). Fallback copy (`fallback.*`) is reserved strictly for automatic WebGL-unavailable / context-lost recovery.

| Suggested Key | VI | EN |
| :--- | :--- | :--- |
| `lobby.title` | Bảo tàng Khoa học Tomato | Tomato Science Museum |
| `lobby.subtitle` | Những phòng trưng bày tương tác về sự sống và vũ trụ | Interactive galleries about life and the universe |
| `lobby.humanCardTitle` | Tiến hóa loài người | Human evolution |
| `lobby.humanCardDescription` | Hành trình 500 triệu năm từ đại dương sơ khai tới thời đại số | A 500-million-year journey from ancient seas to the digital age |
| `lobby.enter` | Vào phòng trưng bày | Enter the gallery |
| `lobby.comingSoon` | Sắp ra mắt | Coming soon |
| `nav.backToTomato` | Về Tomato | Back to Tomato |
| `nav.backToLobby` | Sảnh bảo tàng | Museum lobby |
| `nav.themeToDark` / `nav.themeToLight` | Chuyển sang giao diện Tối · Chuyển sang giao diện Sáng | Switch to Dark appearance · Switch to Light appearance |
| `nav.soundOn` / `nav.soundOff` | Bật âm thanh · Tắt âm thanh | Sound on · Sound off |
| `nav.map` | Bản đồ tiến hóa | Evolution map |
| `nav.credits` | Ghi công | Credits |
| `boot.loading` | Đang chuẩn bị phòng trưng bày… | Preparing the gallery… |
| `intro.start` / `intro.skip` | Bắt đầu hành trình · Bỏ qua | Begin the journey · Skip |
| `stage.progress` | {current} / {total} | {current} / {total} |
| `stage.exploreDossier` | Hồ sơ chi tiết | Explore dossier |
| `stage.backToOverview` | ← Quay lại toàn cảnh | ← Back to overview |
| `stage.nextHotspot` / `stage.prevHotspot` | Tiếp theo → · ← Trước | Next → · ← Previous |
| `stage.nextStage` / `stage.prevStage` | Trưng bày tiếp theo · Trưng bày trước | Next exhibit · Previous exhibit |
| `stage.mainSpecimen` | Mẫu vật chính | Main specimen |
| `stage.changedAnnouncement` | Trưng bày {index}: {name} | Exhibit {index}: {name} |
| `dossier.hook` / `dossier.story` / `dossier.legacy` | Câu dẫn · Câu chuyện tiến hóa · Dấu ấn còn lại trong bạn | In a sentence · The story · Its legacy in you |
| `category.ecology` | Sinh thái | Ecology |
| `category.hazard` | Hiểm họa & Biến cố | Hazards & events |
| `category.intellect` | Dấu ấn trí tuệ | Mind & culture |
| `common.close` | Đóng | Close |
| `fallback.unsupported` | Thiết bị của bạn chưa hiển thị được không gian 3D. Bạn vẫn có thể tham quan ở bản đọc minh họa. | Your device can't display the 3D space right now. You can still explore the illustrated edition. |
| `fallback.contextLost` | Không gian 3D tạm thời gián đoạn. Chúng tôi đã chuyển sang bản đọc minh họa. | The 3D space was interrupted, so we switched to the illustrated edition. |
| `fallback.retry3d` | Thử lại không gian 3D | Try the 3D space again |
| `reading.tableOfContents` | Mục lục | Contents |
| `reading.hotspotsHeading` | Điểm khám phá | Points of discovery |
| `credits.heading` / `credits.license` | Ghi công · Giấy phép | Credits · Licence |
| `aria.timeline` | Dòng thời gian các trưng bày | Exhibit timeline |
| `aria.hotspotMarker` | Khám phá: {title} | Explore: {title} |
| `aria.canvas` | Không gian trưng bày 3D. Dùng phím mũi tên lên xuống để đổi trưng bày. | 3D exhibit space. Use the up and down arrow keys to change exhibits. |

> **Agent Note:** All UI strings above pass the repository's 0%-jargon test (`tests/unit/i18n.test.ts` and `tests/unit/science-museum-release-gate.test.ts`). Never expose `WebGL`, `Shader`, `GPU`, `FPS`, `DPR`, `Meshopt`, `GLB`, or `Milestone`.

---

## SCIENTIFIC ACCURACY NOTES (EDITORIAL VERIFICATION LOG)

| Vị trí | Bản cũ | Bản mới | Lý do |
| :--- | :--- | :--- | :--- |
| Mở màn, nhịp 1 | "hơn hai nghìn tỷ thiên hà" | "hàng trăm tỷ thiên hà" | Ước tính 2 nghìn tỷ (2016) đã được hiệu chỉnh xuống bởi dữ liệu New Horizons (2021) |
| Mở màn, nhịp 3–4 | "Trái Đất sơ khai", "không hề có xương sống" | "hành tinh xanh thẫm", "chưa hề có xương sống" | Kỷ Cambri cách hình thành Trái Đất ~4 tỷ năm, không còn "sơ khai" |
| 01 | "Tổ tiên Dây sống sơ khai", khẳng định tổ tiên trực tiếp | "Họ hàng sớm của động vật có dây sống" | *Pikaia* được xếp là động vật có dây sống thân (stem chordate), không chắc là tổ tiên trực tiếp |
| 01 | *Anomalocaris* "gần 1 mét" | "tới khoảng nửa mét" | Phần lớn mẫu vật ước tính ~38–50 cm |
| 01 | *Pikaia* "lọc các hạt hữu cơ" (khẳng định) | "có lẽ đã sống nhờ…" | Cách kiếm ăn chưa được xác định |
| 01 | Hotspot "Miệng phun thủy nhiệt" | Hotspot `burgess_shale` "Đá phiến Burgess" | Miệng phun thủy nhiệt nằm ở biển sâu, mâu thuẫn bối cảnh đáy biển nông; Burgess là nơi tìm thấy *Pikaia* |
| 01 | "dây sống… phát triển thành cột sống" | "khuôn để cột sống hình thành; dấu vết trong lõi đĩa đệm" | Dây sống cảm ứng tạo cột sống và còn lại ở nhân nhầy đĩa đệm, không tự biến thành cột sống |
| 02 | "Rừng dương xỉ nguyên thủy" | "Rừng *Archaeopteris*" | Rừng kỷ Devon muộn chủ yếu là *Archaeopteris* (tiền hạt trần) |
| 02 | "Côn trùng & Chân khớp cạn" | "Chân khớp trên cạn" | Côn trùng kỷ Devon cực hiếm và còn tranh cãi |
| 02 | "thừa hưởng nguyên vẹn… từ đôi vây của *Tiktaalik*" | "đã xuất hiện trong vây của những loài cá như *Tiktaalik*" | Tránh khẳng định tổ tiên trực tiếp |
| 03 | "Tổ tiên Linh trưởng sơ khai" | "Họ hàng sớm của linh trưởng" | *Purgatorius* thuộc nhóm plesiadapiform (linh trưởng thân) |
| 03 | "làm tuyệt chủng 75% sự sống" | "khoảng ba phần tư số loài" | Thống kê theo số loài |
| 03 | "Khả năng nhìn màu sắc… bắt nguồn từ…" | Bỏ; thay bằng tay cầm nắm & mắt hướng trước | Thị giác ba màu chỉ xuất hiện ở khỉ Cựu Thế giới ~30–40 triệu năm trước |
| 03 | "Cuối Phấn Trắng – Đầu Cổ Tân" | "Đầu Thế Paleocen, ngay sau va chạm" | Hóa thạch *Purgatorius* sớm nhất có tuổi ~65,9 triệu năm (sau va chạm) |
| 04 | "Dấu chân Laetoli & Củ rễ" | "Dấu chân Laetoli", gán cho *A. afarensis* "nhiều khả năng" | Không có nội dung về củ rễ; danh tính chủ nhân dấu chân là suy luận |
| 04 | *Dinofelis* "chuyên phục kích linh trưởng" | "được cho là từng săn cả linh trưởng" | Dựa trên bằng chứng gián tiếp |
| 05 | Ngầm hiểu *H. habilis* phát minh công cụ đá | "một trong những người đã chế tác…" | Công cụ Oldowan (~2,6 triệu năm) có trước hóa thạch *H. habilis* sớm nhất |
| 06 | "Bước ngoặt lớn nhất… kiểm soát lửa" (1,5 triệu năm) | "Bằng chứng chắc chắn từ khoảng 1 triệu năm trước" | Bằng chứng sớm hơn (Koobi Fora) còn tranh cãi; Wonderwerk ~1 triệu năm |
| 06 | "những người đầu tiên bước ra khỏi châu Phi" | "trong số những người đầu tiên" | Danh tính nhóm người sớm nhất rời châu Phi còn tranh luận |
| 06 | `DUNG TÍCH NÃO` ~950 cm³ | ~600–1.100 cm³ | Biên độ lớn theo thời gian và khu vực |
| 06 | "làn da ít lông có tuyến mồ hôi" (khẳng định) | "nhiều khả năng" | Da không hóa thạch; là suy luận |
| 07 | "may áo da thú" | "thuộc da thú để khoác" | Chưa tìm thấy kim khâu của người Neanderthal |
| 07 | "xương, ngà làm khung lều" | "da, xương và ngà để dùng vào nhiều việc" | Nhà khung xương voi ma mút chủ yếu gắn với *H. sapiens*; trường hợp Neanderthal còn tranh cãi |
| 07 | "khi *H. sapiens* di cư tới châu Âu, hai loài đã gặp gỡ" | "gặp gỡ và có con chung ở nhiều nơi" | Lai giống diễn ra cả ở Tây Á, không chỉ châu Âu |
| 08 | "Cách mạng Nhận thức rực rỡ" | "tích lũy dần ở châu Phi rồi bùng nở" | Bằng chứng khảo cổ ủng hộ quá trình dần dần |
| 08 | Sáo "40.000 năm tuổi, 5 lỗ, cổ nhất" | "hơn 35.000 năm tuổi, nằm trong số cổ nhất" | Niên đại và thứ hạng còn tranh luận |
| 09 | "thung lũng sông Hoàng Hà… lúa gạo" | Lúa gạo ở Dương Tử, kê ở Hoàng Hà | Lúa được thuần hóa ở lưu vực Dương Tử |
| 10 | "Máy in công nghiệp" | "Máy in chạy bằng hơi nước" | Máy in Gutenberg có từ thế kỷ 15; máy in hơi nước từ 1814 |
| 10 | "thay đổi cuộc sống nhân loại nhiều hơn cả 5.000 năm" | "ở nhiều nơi trên thế giới… sâu sắc hơn hàng nghìn năm trước đó" | Giảm khẳng định tuyệt đối, tác động không đồng đều toàn cầu |
| 11 | "giải mã chính bộ gen" | "đọc trọn bộ gen người (2003)" | Chính xác hóa mốc Dự án Bộ gen Người |
| Toàn bộ | Telemetry "BƯỚC NGOẶT" → EN "MILESTONE" | EN "TURNING POINT" | "Milestone" nằm trong bộ lọc từ cấm của repo |
