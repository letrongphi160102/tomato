import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  clearDiaryClientMemoryCache,
  decryptDiaryEntry,
  decryptDiaryImageBinary,
  encryptDiaryEntry,
  encryptDiaryImageBinary,
  registerDiaryObjectUrl,
  sanitizeDiaryPlaintext,
} from '@/lib/diary/diary-cipher';
import {
  cleanupDiaryClientOnLogout,
  deleteDiaryDraft,
  loadDiaryDraft,
  saveDiaryDraft,
} from '@/lib/diary/diary-draft-store';
import { snapshotAndClearFileInput } from '@/lib/diary/diary-image-processor';
import { searchDecryptedDiaryEntries } from '@/lib/diary/diary-search';
import {
  rgbaToThumbHashBase64,
  thumbHashBase64ToApproxAspectRatio,
  thumbHashBase64ToRgba,
} from '@/lib/diary/thumbhash';
import { createPinProtectedKeyBackup } from '@/lib/e2ee/pin-backup';
import {
  computeDeviceKeyFingerprint,
  getWebCrypto,
  normalizePublicP256Jwk,
} from '@/lib/e2ee/utils';
import type { E2eeDeviceKeyPairMaterial } from '@/lib/e2ee/types';

async function generateTestKeyMaterial(userPublicId: string): Promise<E2eeDeviceKeyPairMaterial> {
  const cryptoObj = getWebCrypto();
  const [idPair, sigPair] = await Promise.all([
    cryptoObj.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']),
    cryptoObj.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']),
  ]);
  const [rawIdPub, rawSigPub] = await Promise.all([
    cryptoObj.subtle.exportKey('jwk', idPair.publicKey),
    cryptoObj.subtle.exportKey('jwk', sigPair.publicKey),
  ]);
  const identityPublicKeyJwk = normalizePublicP256Jwk(rawIdPub);
  const signingPublicKeyJwk = normalizePublicP256Jwk(rawSigPub);
  const keyFingerprint = await computeDeviceKeyFingerprint(
    identityPublicKeyJwk,
    signingPublicKeyJwk,
  );
  return {
    userPublicId,
    devicePublicId: cryptoObj.randomUUID(),
    keyFingerprint,
    identityPrivateKey: idPair.privateKey,
    identityPublicKeyJwk,
    signingPrivateKey: sigPair.privateKey,
    signingPublicKeyJwk,
    createdAtIso: new Date().toISOString(),
    isBackupKey: false,
  };
}

describe('Unit Diary Client Lib — Zero-Knowledge E2EE, ThumbHash, Drafts & Search', () => {
  it('encrypts & decrypts diary entries with Sync PIN signing, excludes server bootstrap key on BOTH sides, sanitizes BiDi & blocks empty entries', async () => {
    const userPublicId = '11111111-1111-4111-8111-111111111111';
    const entryPublicId = '22222222-2222-4222-8222-222222222222';
    const entryDate = '2026-12-03';

    const pinBackup = await createPinProtectedKeyBackup({
      userPublicId,
      pin: '123456',
      iterations: 600_000,
      persistLocally: false,
    });
    const syncKey = pinBackup.localMaterial;
    const browserDevice = await generateTestKeyMaterial(userPublicId);
    const bootstrapDevice = await generateTestKeyMaterial(userPublicId);

    // Rejects empty entries (even whitespace + BiDi control characters).
    await expect(
      encryptDiaryEntry({
        userPublicId,
        entryPublicId,
        entryDate,
        text: '   \u202E\u2066  ',
        images: [],
        syncKeyMaterial: syncKey,
        targetDevices: [
          {
            keyFingerprint: syncKey.keyFingerprint,
            identityPublicKeyJwk: syncKey.identityPublicKeyJwk,
            isSyncKey: true,
          },
        ],
        excludedBootstrapKeyFingerprint: bootstrapDevice.keyFingerprint,
      }),
    ).rejects.toThrow();

    const encrypted = await encryptDiaryEntry({
      userPublicId,
      entryPublicId,
      entryDate,
      text: 'Hôm nay \u202Ethật bình yên.\n\n  Giữ nguyên khoảng trắng đầu dòng.',
      images: [],
      syncKeyMaterial: syncKey,
      targetDevices: [
        {
          keyFingerprint: syncKey.keyFingerprint,
          identityPublicKeyJwk: syncKey.identityPublicKeyJwk,
          isSyncKey: true,
        },
        {
          keyFingerprint: browserDevice.keyFingerprint,
          identityPublicKeyJwk: browserDevice.identityPublicKeyJwk,
          isSyncKey: false,
        },
        {
          keyFingerprint: bootstrapDevice.keyFingerprint,
          identityPublicKeyJwk: bootstrapDevice.identityPublicKeyJwk,
          isSyncKey: false,
        },
      ],
      excludedBootstrapKeyFingerprint: bootstrapDevice.keyFingerprint,
    });

    // Server bootstrap key MUST NEVER be wrapped for Diary!
    expect(encrypted.cryptoHeader.wrappedKeys[bootstrapDevice.keyFingerprint]).toBeUndefined();
    expect(encrypted.cryptoHeader.wrappedKeys[syncKey.keyFingerprint]).toBeDefined();
    expect(encrypted.cryptoHeader.wrappedKeys[browserDevice.keyFingerprint]).toBeDefined();
    expect(encrypted.cryptoHeader.senderKeyFingerprint).toBe(syncKey.keyFingerprint);

    // Decrypt using either Sync PIN key or non-bootstrap browser device key.
    const decrypted = await decryptDiaryEntry({
      userPublicId,
      entryPublicId,
      entryDate,
      ciphertext: encrypted.ciphertext,
      cryptoHeader: encrypted.cryptoHeader,
      localKeyMaterials: [browserDevice],
      trustedSigningFingerprints: new Set([syncKey.keyFingerprint]),
      excludedBootstrapKeyFingerprint: bootstrapDevice.keyFingerprint,
    });
    expect(decrypted.text).toBe('Hôm nay thật bình yên.\n\n  Giữ nguyên khoảng trắng đầu dòng.');
    expect(decrypted.text).not.toContain('\u202E');

    // AAD tamper check: changing entryDate fails decryption!
    await expect(
      decryptDiaryEntry({
        userPublicId,
        entryPublicId,
        entryDate: '2026-12-04',
        ciphertext: encrypted.ciphertext,
        cryptoHeader: encrypted.cryptoHeader,
        localKeyMaterials: [syncKey],
        trustedSigningFingerprints: new Set([syncKey.keyFingerprint]),
        excludedBootstrapKeyFingerprint: bootstrapDevice.keyFingerprint,
      }),
    ).rejects.toThrow();

    // Forged bootstrap-signed entry MUST be rejected on decrypt even if bootstrap key somehow exists locally!
    const forgedByBootstrap = await encryptDiaryEntry({
      userPublicId,
      entryPublicId,
      entryDate,
      text: 'Forged by server',
      images: [],
      syncKeyMaterial: bootstrapDevice,
      targetDevices: [
        {
          keyFingerprint: bootstrapDevice.keyFingerprint,
          identityPublicKeyJwk: bootstrapDevice.identityPublicKeyJwk,
          isSyncKey: true,
        },
      ],
      excludedBootstrapKeyFingerprint: '0'.repeat(64), // bypass encrypt guard to simulate compromised server
    });

    await expect(
      decryptDiaryEntry({
        userPublicId,
        entryPublicId,
        entryDate,
        ciphertext: forgedByBootstrap.ciphertext,
        cryptoHeader: forgedByBootstrap.cryptoHeader,
        localKeyMaterials: [syncKey, bootstrapDevice],
        trustedSigningFingerprints: new Set([
          syncKey.keyFingerprint,
          bootstrapDevice.keyFingerprint,
        ]),
        excludedBootstrapKeyFingerprint: bootstrapDevice.keyFingerprint,
      }),
    ).rejects.toThrow();

    // Critical #1 regression: Compromised server swaps `senderSigningPublicKeyJwk` for an attacker keypair
    // while keeping `senderKeyFingerprint` set to a trusted historical key (when `senderLocalMatch` is absent).
    const attackerKey = await generateTestKeyMaterial(userPublicId);
    const tamperedWrappedToBrowser = await encryptDiaryEntry({
      userPublicId,
      entryPublicId,
      entryDate,
      text: 'Tampered entry by server',
      images: [],
      syncKeyMaterial: attackerKey,
      targetDevices: [
        {
          keyFingerprint: browserDevice.keyFingerprint,
          identityPublicKeyJwk: browserDevice.identityPublicKeyJwk,
          isSyncKey: false,
        },
      ],
      excludedBootstrapKeyFingerprint: bootstrapDevice.keyFingerprint,
    });
    const spoofedHeader = {
      ...tamperedWrappedToBrowser.cryptoHeader,
      // Server claims this was signed by the trusted `syncKey` fingerprint, while presenting attackerKey's signing JWK!
      senderKeyFingerprint: syncKey.keyFingerprint,
    };

    await expect(
      decryptDiaryEntry({
        userPublicId,
        entryPublicId,
        entryDate,
        ciphertext: tamperedWrappedToBrowser.ciphertext,
        cryptoHeader: spoofedHeader,
        localKeyMaterials: [browserDevice], // senderLocalMatch is absent (e.g. post-Forgot-PIN browser)
        trustedSigningKeys: [
          {
            keyFingerprint: syncKey.keyFingerprint,
            identityPublicKeyJwk: syncKey.identityPublicKeyJwk,
            signingPublicKeyJwk: syncKey.signingPublicKeyJwk,
          },
          {
            keyFingerprint: browserDevice.keyFingerprint,
            identityPublicKeyJwk: browserDevice.identityPublicKeyJwk,
            signingPublicKeyJwk: browserDevice.signingPublicKeyJwk,
          },
        ],
        excludedBootstrapKeyFingerprint: bootstrapDevice.keyFingerprint,
      }),
    ).rejects.toThrow();
  });

  it('encrypts & decrypts diary image binaries bound to imagePublicId AAD and fails closed on SHA-256 mismatch', async () => {
    const userPublicId = '11111111-1111-4111-8111-111111111111';
    const imagePublicId = '33333333-3333-4333-8333-333333333333';
    const plain = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);

    const enc = await encryptDiaryImageBinary({
      plainBytes: plain,
      userPublicId,
      imagePublicId,
    });
    expect(enc.ciphertextSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(enc.ciphertextSizeBytes).toBe(enc.ciphertextBytes.byteLength);

    const dec = await decryptDiaryImageBinary({
      ciphertextBytes: enc.ciphertextBytes,
      fileKey: enc.fileKey,
      fileIv: enc.fileIv,
      expectedSha256: enc.ciphertextSha256,
      userPublicId,
      imagePublicId,
    });
    expect(Array.from(dec)).toEqual(Array.from(plain));

    // Wrong imagePublicId AAD fails closed.
    await expect(
      decryptDiaryImageBinary({
        ciphertextBytes: enc.ciphertextBytes,
        fileKey: enc.fileKey,
        fileIv: enc.fileIv,
        expectedSha256: enc.ciphertextSha256,
        userPublicId,
        imagePublicId: '44444444-4444-4444-8444-444444444444',
      }),
    ).rejects.toThrow();

    // Tampered SHA-256 fails closed.
    await expect(
      decryptDiaryImageBinary({
        ciphertextBytes: enc.ciphertextBytes,
        fileKey: enc.fileKey,
        fileIv: enc.fileIv,
        expectedSha256: '0'.repeat(64),
        userPublicId,
        imagePublicId,
      }),
    ).rejects.toThrow();
  });

  it('encodes & decodes compact ThumbHash placeholders preserving aspect ratio', () => {
    const w = 40;
    const h = 24;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      rgba[i * 4] = 220;
      rgba[i * 4 + 1] = 80;
      rgba[i * 4 + 2] = 95;
      rgba[i * 4 + 3] = 255;
    }

    const hash = rgbaToThumbHashBase64(w, h, rgba);
    expect(hash.length).toBeGreaterThan(8);
    expect(hash.length).toBeLessThan(80);

    const aspect = thumbHashBase64ToApproxAspectRatio(hash);
    expect(aspect).toBeGreaterThan(1.2);
    expect(aspect).toBeLessThan(2.2);

    const decoded = thumbHashBase64ToRgba(hash);
    expect(decoded.w).toBeGreaterThan(0);
    expect(decoded.h).toBeGreaterThan(0);
    expect(decoded.rgba.byteLength).toBe(decoded.w * decoded.h * 4);
  });

  it('supports Vietnamese diacritic-insensitive search, BiDi snippet sanitization, draft persistence & logout cleanup', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const results = searchDecryptedDiaryEntries(
      [
        {
          entryPublicId: 'a',
          entryDate: '2026-12-03',
          plainText: 'Chiều nay đi dạo thật bình yên \u202Etrên phố cổ.',
        },
        {
          entryPublicId: 'b',
          entryDate: '2026-12-02',
          plainText: 'Một buổi sáng uống cà phê cùng bạn.',
        },
      ],
      'binh yen',
    );
    expect(results.length).toBe(1);
    expect(results[0]?.entryPublicId).toBe('a');
    expect(results[0]?.snippet).not.toContain('\u202E');
    expect(sanitizeDiaryPlaintext('a\u202Eb\u0000c\u2066d')).toBe('abcd');

    // Draft persistence & logout hygiene
    await saveDiaryDraft(userId, '2026-12-03', {
      mode: 'create',
      text: 'Nháp chưa lưu',
      keptImagePublicIds: [],
      localPhotos: [],
      updatedAt: Date.now(),
    });
    const loaded = await loadDiaryDraft(userId, '2026-12-03');
    expect(loaded?.text).toBe('Nháp chưa lưu');

    let revokedUrl = '';
    const originalRevoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (url: string) => {
      revokedUrl = url;
    };
    try {
      registerDiaryObjectUrl('img-1', 'blob:https://tomato.test/fake-1');
      await cleanupDiaryClientOnLogout(userId);
      expect(revokedUrl).toBe('blob:https://tomato.test/fake-1');
      expect(await loadDiaryDraft(userId, '2026-12-03')).toBeNull();
    } finally {
      URL.revokeObjectURL = originalRevoke;
      clearDiaryClientMemoryCache();
      await deleteDiaryDraft(userId, '2026-12-03');
    }
  });

  it('snapshots live browser FileList before clearing input.value so picked diary photos are never silently dropped', () => {
    const file1 = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'a.png', {
      type: 'image/png',
    });
    const file2 = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'b.jpg', {
      type: 'image/jpeg',
    });

    // Simulate a live browser FileList that becomes empty the instant input.value = '' is assigned.
    const backedFiles: File[] = [file1, file2];
    let currentValue = 'C:\\fakepath\\a.png';
    const liveFileList: ArrayLike<File> = {
      get length() {
        return backedFiles.length;
      },
      get 0() {
        return backedFiles[0]!;
      },
      get 1() {
        return backedFiles[1]!;
      },
    };
    const fakeInput = {
      files: liveFileList,
      get value() {
        return currentValue;
      },
      set value(next: string) {
        currentValue = next;
        if (next === '') {
          backedFiles.length = 0;
        }
      },
    };

    const picked = snapshotAndClearFileInput(fakeInput);
    expect(fakeInput.value).toBe('');
    expect(fakeInput.files.length).toBe(0);
    expect(picked).toHaveLength(2);
    expect(picked[0]?.name).toBe('a.png');
    expect(picked[1]?.name).toBe('b.jpg');
  });

  it('uses zero-collapse CSS Grid mirror and overflow-anchor:none in DiaryEntryComposer so mobile archive typing never jumps scroll', () => {
    const composerSource = readFileSync(
      join(process.cwd(), 'src/components/diary/diary-entry-composer.tsx'),
      'utf8',
    );
    expect(composerSource).not.toContain("style.height = 'auto'");
    expect(composerSource).not.toContain('style.height = "auto"');
    expect(composerSource).toContain('data-diary-textarea-mirror="true"');
    expect(composerSource).toContain('grid-cols-[minmax(0,1fr)]');
    expect(composerSource).toContain('[overflow-anchor:none]');
  });
});
