import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  InMemoryMediaStorageAdapter,
  LocalFsStorageAdapter,
  generateChatMediaStorageKey,
  generateDiaryMediaStorageKey,
  isValidAvatarFileName,
  isValidAvatarStorageKey,
  isValidChatMediaStorageKey,
  isValidDiaryMediaStorageKey,
} from '@/core/storage';

describe('Unit M6: LocalFsStorageAdapter (an toàn đường dẫn & ghi nguyên tử)', () => {
  let tempDir: string;
  let adapter: LocalFsStorageAdapter;

  beforeAll(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), 'tomato-m6-storage-'));
    adapter = new LocalFsStorageAdapter(tempDir);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('lưu, đọc và xóa ảnh đại diện nguyên tử, idempotent khi xóa lặp lại', async () => {
    const key = 'avatars/0123456789abcdef0123456789abcdef.webp';
    const body = Buffer.from('RIFF\x00\x00\x00\x00WEBPfake-payload', 'binary');

    const stored = await adapter.putObject({
      storageKey: key,
      body,
      contentType: 'image/webp',
    });

    expect(stored).toEqual({
      storageKey: key,
      url: '/api/v1/media/local/avatars/0123456789abcdef0123456789abcdef.webp',
      byteLength: body.byteLength,
      contentType: 'image/webp',
    });

    const loaded = await adapter.readObject(key);
    expect(loaded).not.toBeNull();
    expect(loaded?.body.equals(body)).toBe(true);

    await adapter.deleteObject(key);
    expect(await adapter.readObject(key)).toBeNull();

    // Repeated deletes must not throw.
    await expect(adapter.deleteObject(key)).resolves.toBeUndefined();
  });

  it('chặn tuyệt đối Path Traversal và tên tệp ngoài chuẩn 32-hex .webp', async () => {
    const maliciousKeys = [
      '../secret.txt',
      'avatars/../../etc/passwd',
      'avatars/..\\..\\windows\\win.ini',
      'avatars/avatar.svg',
      'avatars/0123456789abcdef0123456789abcdef.png',
      'other/0123456789abcdef0123456789abcdef.webp',
    ];

    for (const badKey of maliciousKeys) {
      expect(isValidAvatarStorageKey(badKey)).toBe(false);
      await expect(
        adapter.putObject({
          storageKey: badKey,
          body: Buffer.from('x'),
          contentType: 'image/webp',
        }),
      ).rejects.toThrow();
      expect(await adapter.readObject(badKey)).toBeNull();
    }

    expect(isValidAvatarFileName('0123456789abcdef0123456789abcdef.webp')).toBe(true);
    expect(isValidAvatarFileName('../0123456789abcdef0123456789abcdef.webp')).toBe(false);
    expect(isValidAvatarFileName('avatar.svg')).toBe(false);
  });

  it('M11: hỗ trợ cấp grant, lưu/xác minh kích thước & xóa bản mã chat-media/*.bin an toàn Path Traversal', async () => {
    const key = generateChatMediaStorageKey();
    expect(isValidChatMediaStorageKey(key)).toBe(true);

    const attachmentPublicId = '11111111-1111-4111-8111-111111111111';
    const ciphertext = Buffer.from('encrypted-aes256gcm-binary-payload-m11', 'utf8');

    const grant = await adapter.createEncryptedUploadGrant({
      attachmentPublicId,
      storageKey: key,
      exactSizeBytes: ciphertext.byteLength,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    expect(grant.uploadMode).toBe('direct');
    expect(grant.pathname).toBe(key);
    expect(grant.uploadUrl).toBe(`/api/v1/media/local/chat/${attachmentPublicId}`);

    // Before upload, verify returns null.
    expect(
      await adapter.verifyUploadedObject(key, { expectedSizeBytes: ciphertext.byteLength }),
    ).toBeNull();

    const stored = await adapter.putObject({
      storageKey: key,
      body: ciphertext,
      contentType: 'application/octet-stream',
    });
    expect(stored.byteLength).toBe(ciphertext.byteLength);

    // Matching size -> verify confirms existence; mismatched size -> null.
    const verified = await adapter.verifyUploadedObject(key, {
      expectedSizeBytes: ciphertext.byteLength,
    });
    expect(verified?.exists).toBe(true);
    expect(verified?.byteLength).toBe(ciphertext.byteLength);

    expect(
      await adapter.verifyUploadedObject(key, { expectedSizeBytes: ciphertext.byteLength + 1 }),
    ).toBeNull();

    // Idempotent delete and chat-media path traversal rejection.
    await adapter.deleteObject(key);
    expect(await adapter.readObject(key)).toBeNull();
    await expect(adapter.deleteObject(key)).resolves.toBeUndefined();

    expect(isValidChatMediaStorageKey('chat-media/../../secret.bin')).toBe(false);
    expect(isValidChatMediaStorageKey('chat-media/0123456789abcdef0123456789abcdef.svg')).toBe(
      false,
    );
  });

  it('Diary: hỗ trợ cấp grant (mediaScope=diary), lưu/xác minh & xóa bản mã diary-media/*.bin an toàn Path Traversal', async () => {
    const key = generateDiaryMediaStorageKey();
    expect(isValidDiaryMediaStorageKey(key)).toBe(true);

    const imagePublicId = '22222222-2222-4222-8222-222222222222';
    const ciphertext = Buffer.from('encrypted-aes256gcm-diary-photo-payload', 'utf8');

    const grant = await adapter.createEncryptedUploadGrant({
      attachmentPublicId: imagePublicId,
      storageKey: key,
      exactSizeBytes: ciphertext.byteLength,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      mediaScope: 'diary',
    });
    expect(grant.uploadMode).toBe('direct');
    expect(grant.pathname).toBe(key);
    expect(grant.uploadUrl).toBe(`/api/v1/media/local/diary/${imagePublicId}`);

    await adapter.putObject({
      storageKey: key,
      body: ciphertext,
      contentType: 'application/octet-stream',
    });

    const verified = await adapter.verifyUploadedObject(key, {
      expectedSizeBytes: ciphertext.byteLength,
    });
    expect(verified?.exists).toBe(true);
    expect(verified?.byteLength).toBe(ciphertext.byteLength);

    await adapter.deleteObject(key);
    expect(await adapter.readObject(key)).toBeNull();

    expect(isValidDiaryMediaStorageKey('diary-media/../../secret.bin')).toBe(false);
    expect(isValidDiaryMediaStorageKey('diary-media/0123456789abcdef0123456789abcdef.webp')).toBe(
      false,
    );

    const mem = new InMemoryMediaStorageAdapter();
    const memGrant = await mem.createEncryptedUploadGrant({
      attachmentPublicId: imagePublicId,
      storageKey: key,
      exactSizeBytes: ciphertext.byteLength,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      mediaScope: 'diary',
    });
    expect(memGrant.uploadUrl).toBe(`/api/v1/media/local/diary/${imagePublicId}`);
    await mem.putObject({
      storageKey: key,
      body: ciphertext,
      contentType: 'application/octet-stream',
    });
    expect(
      (await mem.verifyUploadedObject(key, { expectedSizeBytes: ciphertext.byteLength }))?.exists,
    ).toBe(true);
  });
});
