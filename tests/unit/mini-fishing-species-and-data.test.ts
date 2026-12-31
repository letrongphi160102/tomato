import { describe, expect, it } from 'vitest';

import { BAIT_IDS, BAITS } from '@/games/mini-fishing/config/baits';
import type { PeriodId } from '@/games/mini-fishing/config/palettes';
import { getSpeciesById, SPECIES_LIST } from '@/games/mini-fishing/config/species';
import {
  computeAbsoluteWeightNorm,
  computeFishLengthCm,
  computeSpeciesWeightMap,
  rollFishWeightG,
  rollSpeciesCatch,
  selectSpecies,
} from '@/games/mini-fishing/core/catch';
import {
  formatDiaryDateHeading,
  formatFishWeight,
  formatLocalDateKey,
} from '@/games/mini-fishing/core/dateKey';
import { createSeededRng } from '@/games/mini-fishing/core/rng';
import {
  resolvePeriodForMinutes,
  resolvePeriodFromDate,
} from '@/games/mini-fishing/core/timeOfDay';

const ALL_PERIODS: readonly PeriodId[] = ['dawn', 'day', 'dusk', 'night'];

describe('Mini Fishing Stage 3a — 10 Vietnamese Species, Baits, Catch Formulas & Local DateKey', () => {
  it('chứa đủ 10 loài sinh vật nước ngọt VN và 4 mồi hợp lệ, không trùng id, min < max, hệ số >= 0 (03 mục 6)', () => {
    expect(BAIT_IDS).toEqual(['trun_dat', 'cam', 'tep', 'bap']);
    expect(BAITS.length).toBe(4);
    expect(SPECIES_LIST.length).toBe(10);

    const seenIds = new Set<string>();
    for (const sp of SPECIES_LIST) {
      expect(seenIds.has(sp.id), `Duplicate species id: ${sp.id}`).toBe(false);
      seenIds.add(sp.id);

      expect(sp.name.vi.trim().length).toBeGreaterThan(0);
      expect(sp.name.en.trim().length).toBeGreaterThan(0);
      expect(sp.scientificName.trim().length).toBeGreaterThan(0);
      expect(sp.spawnWeight).toBeGreaterThan(0);
      expect(sp.lengthCm[0]).toBeGreaterThan(0);
      expect(sp.lengthCm[0]).toBeLessThan(sp.lengthCm[1]);
      expect(sp.weightG[0]).toBeGreaterThan(0);
      expect(sp.weightG[0]).toBeLessThan(sp.weightG[1]);
      expect(sp.locations).toContain('ho_que');

      for (const bait of BAIT_IDS) {
        expect(sp.baitAffinity[bait]).toBeGreaterThanOrEqual(0);
      }
      for (const period of ALL_PERIODS) {
        expect(sp.periodActivity[period]).toBeGreaterThanOrEqual(0);
      }
      expect(getSpeciesById(sp.id)).toBe(sp);
    }

    expect(getSpeciesById('non_existent_species')).toBeUndefined();
  });

  it('mọi tổ hợp 4 mồi x 4 buổi đều có tổng trọng số > 0 (03 mục 6)', () => {
    for (const bait of BAIT_IDS) {
      for (const period of ALL_PERIODS) {
        const weights = computeSpeciesWeightMap(bait, period, 'ho_que');
        const total = weights.reduce((sum, entry) => sum + entry.weight, 0);
        expect(total, `Total weight for ${bait} x ${period}`).toBeGreaterThan(0);
      }
    }
  });

  it('khớp chính xác cả 3 mốc phân phối tỉ lệ loài trong 03 mục 6 (Trùn/ngày, Bắp/bình minh, Tép/đêm)', () => {
    const shareOf = (
      bait: (typeof BAIT_IDS)[number],
      period: PeriodId,
      speciesId: string,
    ): number => {
      const weights = computeSpeciesWeightMap(bait, period, 'ho_que');
      const total = weights.reduce((s, e) => s + e.weight, 0);
      const found = weights.find((e) => e.species.id === speciesId);
      return found ? (found.weight / total) * 100 : 0;
    };

    // 1. Trùn, ngày: Rô phi ≈ 28%, rô đồng ≈ 28%, diếc ≈ 22%
    expect(Math.round(shareOf('trun_dat', 'day', 'ca_ro_phi'))).toBe(28);
    expect(Math.round(shareOf('trun_dat', 'day', 'ca_ro_dong'))).toBe(28);
    expect(Math.round(shareOf('trun_dat', 'day', 'ca_diec'))).toBe(22);

    // 2. Bắp, bình minh: Chép ≈ 41%, rô phi ≈ 39%, diếc ≈ 20%
    expect(Math.round(shareOf('bap', 'dawn', 'ca_chep'))).toBe(41);
    expect(Math.round(shareOf('bap', 'dawn', 'ca_ro_phi'))).toBe(39);
    expect(Math.round(shareOf('bap', 'dawn', 'ca_diec'))).toBe(20);

    // 3. Tép, đêm: Trê ≈ 26%, rô đồng ≈ 16%, tôm ≈ 16%, thát lát ≈ 15%, bống tượng ≈ 6%
    expect(Math.round(shareOf('tep', 'night', 'ca_tre_vang'))).toBe(26);
    expect(Math.round(shareOf('tep', 'night', 'ca_ro_dong'))).toBe(16);
    expect(Math.round(shareOf('tep', 'night', 'tom_cang_xanh'))).toBe(16);
    expect(Math.round(shareOf('tep', 'night', 'ca_that_lat'))).toBe(15);
    expect(Math.round(shareOf('tep', 'night', 'ca_bong_tuong'))).toBe(6);

    // Empirical seeded Monte-Carlo check on Bắp x bình minh (only 3 species should ever spawn)
    const rng = createSeededRng(20261231);
    const counts = new Map<string, number>();
    for (let i = 0; i < 6_000; i += 1) {
      const picked = selectSpecies('bap', 'dawn', 'ho_que', rng);
      counts.set(picked.id, (counts.get(picked.id) ?? 0) + 1);
    }
    expect(Array.from(counts.keys()).sort()).toEqual(['ca_chep', 'ca_diec', 'ca_ro_phi']);
    expect((counts.get('ca_chep') ?? 0) / 6_000).toBeCloseTo(0.41, 1);
    expect((counts.get('ca_ro_phi') ?? 0) / 6_000).toBeCloseTo(0.39, 1);
  });

  it('sinh cân nặng lệch về cá nhỏ, nằm đúng khoảng loài, làm tròn 5g/10g và tính chiều dài căn bậc ba', () => {
    const rng = createSeededRng(909);

    for (const sp of SPECIES_LIST) {
      let sumWeight = 0;
      const samples = 200;
      for (let i = 0; i < samples; i += 1) {
        const w = rollFishWeightG(sp, rng);
        expect(w).toBeGreaterThanOrEqual(sp.weightG[0]);
        expect(w).toBeLessThanOrEqual(sp.weightG[1]);

        if (w < 1_000) {
          expect(w % 5, `${sp.id} weight ${w}g should round to 5g`).toBe(0);
        } else {
          expect(w % 10, `${sp.id} weight ${w}g should round to 10g`).toBe(0);
        }

        const len = computeFishLengthCm(sp, w);
        expect(len).toBeGreaterThanOrEqual(sp.lengthCm[0] - 1e-6);
        expect(len).toBeLessThanOrEqual(sp.lengthCm[1] + 1e-6);
        sumWeight += w;
      }

      // With weightSkew=2 (E[U^2] = 1/3), average weight must sit clearly below the midpoint (1/2)
      const midpoint = (sp.weightG[0] + sp.weightG[1]) / 2;
      expect(sumWeight / samples).toBeLessThan(midpoint);

      // Endpoints match exact min/max lengths
      expect(computeFishLengthCm(sp, sp.weightG[0])).toBeCloseTo(sp.lengthCm[0], 5);
      expect(computeFishLengthCm(sp, sp.weightG[1])).toBeCloseTo(sp.lengthCm[1], 5);
    }

    // Override species works deterministically & B12 absolute weight norm increases with weight
    const forcedCarp = rollSpeciesCatch({
      bait: 'trun_dat',
      period: 'day',
      locationId: 'ho_que',
      rng: () => 0.9,
      overrideSpeciesId: 'ca_chep',
    });
    expect(forcedCarp.speciesId).toBe('ca_chep');
    expect(computeAbsoluteWeightNorm(3_500)).toBeGreaterThan(computeAbsoluteWeightNorm(80));
  });

  it('xác định chính xác 8 mốc giờ ranh giới 4 buổi (04:59..19:00)', () => {
    expect(resolvePeriodForMinutes(4 * 60 + 59)).toBe('night');
    expect(resolvePeriodForMinutes(5 * 60)).toBe('dawn');
    expect(resolvePeriodForMinutes(6 * 60 + 59)).toBe('dawn');
    expect(resolvePeriodForMinutes(7 * 60)).toBe('day');
    expect(resolvePeriodForMinutes(16 * 60 + 59)).toBe('day');
    expect(resolvePeriodForMinutes(17 * 60)).toBe('dusk');
    expect(resolvePeriodForMinutes(18 * 60 + 59)).toBe('dusk');
    expect(resolvePeriodForMinutes(19 * 60)).toBe('night');

    expect(resolvePeriodFromDate(new Date(2026, 11, 31, 12, 0), 19 * 60 + 30)).toBe('night');
    expect(resolvePeriodFromDate(new Date(2026, 11, 31, 6, 15), null)).toBe('dawn');
  });

  it('tạo dateKey theo giờ địa phương không bị lệch ngày lúc 00:30 UTC+7 (DT-01) và format cân nặng VI/EN (PR-22)', () => {
    // 2026-12-31 00:30 local time (in UTC+7 this is 2026-12-30T17:30:00Z in UTC!)
    const localAfterMidnight = new Date(2026, 11, 31, 0, 30, 0);
    expect(formatLocalDateKey(localAfterMidnight)).toBe('2026-12-31');

    // Also verify single-digit month & day zero-padding
    expect(formatLocalDateKey(new Date(2026, 0, 5, 0, 15, 0))).toBe('2026-01-05');

    // Weight formatting: <1000g -> "350 g"; >=1000g -> "1,25 kg" (vi) / "1.25 kg" (en)
    expect(formatFishWeight(350, 'vi')).toBe('350 g');
    expect(formatFishWeight(350, 'en')).toBe('350 g');
    expect(formatFishWeight(1_250, 'vi')).toBe('1,25 kg');
    expect(formatFishWeight(1_250, 'en')).toBe('1.25 kg');
    expect(formatFishWeight(1_000, 'vi')).toBe('1,00 kg');
    expect(formatFishWeight(1_000, 'en')).toBe('1.00 kg');

    // Diary heading returns Today / Hôm nay on match, localized date otherwise
    expect(formatDiaryDateHeading('2026-12-31', '2026-12-31', 'vi', 'Hôm nay')).toBe('Hôm nay');
    expect(formatDiaryDateHeading('2026-12-31', '2026-12-31', 'en', 'Today')).toBe('Today');
    expect(formatDiaryDateHeading('2026-12-30', '2026-12-31', 'vi', 'Hôm nay')).toBe('30/12/2026');
  });
});
