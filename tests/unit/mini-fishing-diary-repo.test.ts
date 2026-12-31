import { describe, expect, it } from 'vitest';

import {
  createFishingDiaryRepo,
  groupCatchRecordsByDate,
  resolveDiarySpeciesLabel,
  type CatchRecord,
  type DiaryStorageAdapter,
} from '@/games/mini-fishing/data/diaryRepo';
import {
  DEFAULT_MINI_FISHING_SETTINGS,
  loadMiniFishingSettings,
  saveMiniFishingSettings,
  type KeyValueStorageLike,
} from '@/games/mini-fishing/data/settingsStorage';

function createMemoryBackedIdbMock(): {
  adapter: DiaryStorageAdapter;
  records: Map<string, CatchRecord>;
} {
  const records = new Map<string, CatchRecord>();
  const adapter: DiaryStorageAdapter = {
    async put(record) {
      records.set(record.id, record);
    },
    async listByUser(userKey) {
      return Array.from(records.values()).filter((r) => r.userKey === userKey);
    },
  };
  return { adapter, records };
}

function makeCatch(overrides: Partial<CatchRecord> & { id: string; userKey: string }): CatchRecord {
  return {
    speciesId: 'ca_ro_phi',
    weightG: 420,
    caughtAt: '2026-12-31T08:15:00.000Z',
    dateKey: '2026-12-31',
    schemaVersion: 1,
    ...overrides,
  };
}

describe('Mini Fishing Stage 3b — Diary Repo (IndexedDB + RAM Fallback) & Settings Storage', () => {
  it('ghi bản ghi idempotent theo catchId (put không ghi trùng) và tách biệt tuyệt đối theo userKey (B3, Q4)', async () => {
    const mock = createMemoryBackedIdbMock();
    const repo = createFishingDiaryRepo({ adapter: mock.adapter });

    const recA1 = makeCatch({
      id: 'catch-1',
      userKey: 'user-public-a',
      speciesId: 'ca_chep',
      weightG: 1_250,
      caughtAt: '2026-12-31T01:05:00.000Z',
      dateKey: '2026-12-31',
    });
    const recA2 = makeCatch({
      id: 'catch-2',
      userKey: 'user-public-a',
      speciesId: 'tom_cang_xanh',
      weightG: 140,
      caughtAt: '2026-12-31T02:20:00.000Z',
      dateKey: '2026-12-31',
    });
    const recB1 = makeCatch({
      id: 'catch-3',
      userKey: 'user-public-b',
      speciesId: 'ca_loc',
      weightG: 920,
      caughtAt: '2026-12-31T03:00:00.000Z',
      dateKey: '2026-12-31',
    });

    await repo.saveCatch(recA1);
    // Duplicate save with exact same catchId must NOT create a duplicate entry!
    await repo.saveCatch(recA1);
    await repo.saveCatch(recA2);
    await repo.saveCatch(recB1);

    const listA = await repo.listByUser('user-public-a');
    const listB = await repo.listByUser('user-public-b');

    expect(listA.map((r) => r.id)).toEqual(['catch-2', 'catch-1']);
    expect(listB.map((r) => r.id)).toEqual(['catch-3']);
    expect(repo.isUsingMemoryFallback()).toBe(false);
  });

  it('nhóm nhật kí theo ngày địa phương mới nhất trên cùng và con mới nhất trong ngày trên cùng (PR-21)', () => {
    const records: CatchRecord[] = [
      makeCatch({
        id: 'old-1',
        userKey: 'u1',
        dateKey: '2026-12-29',
        caughtAt: '2026-12-29T08:00:00.000Z',
      }),
      makeCatch({
        id: 'today-early',
        userKey: 'u1',
        dateKey: '2026-12-31',
        caughtAt: '2026-12-31T01:00:00.000Z',
      }),
      makeCatch({
        id: 'today-late',
        userKey: 'u1',
        dateKey: '2026-12-31',
        caughtAt: '2026-12-31T04:00:00.000Z',
      }),
      makeCatch({
        id: 'yesterday-1',
        userKey: 'u1',
        dateKey: '2026-12-30',
        caughtAt: '2026-12-30T10:00:00.000Z',
      }),
    ];

    const groups = groupCatchRecordsByDate(records);
    expect(groups.map((g) => g.dateKey)).toEqual(['2026-12-31', '2026-12-30', '2026-12-29']);
    expect(groups[0]?.items.map((i) => i.id)).toEqual(['today-late', 'today-early']);
    expect(groups[0]?.items.length).toBe(2);
  });

  it('rơi êm sang bộ nhớ RAM khi IndexedDB bị chặn hoặc lỗi, game vẫn lưu tạm và báo fallback (02 mục 9)', async () => {
    const brokenAdapter: DiaryStorageAdapter = {
      async put() {
        throw new Error('QuotaExceededError');
      },
      async listByUser() {
        throw new Error('SecurityError');
      },
    };
    const repo = createFishingDiaryRepo({ adapter: brokenAdapter });

    const rec = makeCatch({
      id: 'mem-1',
      userKey: 'u-private',
      speciesId: 'ca_that_lat',
      weightG: 215,
    });
    const saveResult = await repo.saveCatch(rec);
    expect(saveResult.persisted).toBe(false);
    expect(repo.isUsingMemoryFallback()).toBe(true);

    // Still readable in current session via RAM fallback!
    const listed = await repo.listByUser('u-private');
    expect(listed.map((r) => r.id)).toEqual(['mem-1']);
  });

  it('hiển thị tên song ngữ chuẩn và giữ tên dự phòng an toàn cho loài không còn trong danh sách (DT-04)', () => {
    expect(resolveDiarySpeciesLabel('ca_chep', 'vi', 'Loài chưa rõ')).toBe('Cá chép');
    expect(resolveDiarySpeciesLabel('ca_chep', 'en', 'Unknown catch')).toBe('Common carp');
    expect(resolveDiarySpeciesLabel('retired_species_2025', 'vi', 'Loài chưa rõ')).toBe(
      'Loài chưa rõ',
    );
    expect(resolveDiarySpeciesLabel('retired_species_2025', 'en', 'Unknown catch')).toBe(
      'Unknown catch',
    );
  });

  it('đọc/ghi cài đặt localStorage an toàn, nhớ mồi đã chọn và bỏ qua êm khi storage lỗi (03 mục 8, GP-30)', () => {
    const map = new Map<string, string>();
    const storage: KeyValueStorageLike = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
    };

    expect(loadMiniFishingSettings(storage)).toEqual(DEFAULT_MINI_FISHING_SETTINGS);

    saveMiniFishingSettings({ bait: 'tep', quality: 'high', muted: true }, storage);
    expect(loadMiniFishingSettings(storage)).toEqual({
      bait: 'tep',
      quality: 'high',
      muted: true,
    });

    // Malformed JSON or throwing storage never crashes
    map.set('tomato.miniFishing.settings', '{broken json');
    expect(loadMiniFishingSettings(storage)).toEqual(DEFAULT_MINI_FISHING_SETTINGS);

    const throwingStorage: KeyValueStorageLike = {
      getItem: () => {
        throw new Error('Blocked');
      },
      setItem: () => {
        throw new Error('Blocked');
      },
    };
    expect(loadMiniFishingSettings(throwingStorage)).toEqual(DEFAULT_MINI_FISHING_SETTINGS);
    expect(() =>
      saveMiniFishingSettings({ bait: 'bap', quality: 'auto', muted: false }, throwingStorage),
    ).not.toThrow();
  });
});
