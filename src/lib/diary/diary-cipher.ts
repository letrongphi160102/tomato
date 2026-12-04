import type { DiaryCryptoHeaderRecord } from '@/core/db/schema/diary-entries';
import type { WrappedMessageKeyEntry } from '@/core/db/schema/messages';
import { computeSha256Hex } from '@/lib/e2ee/media-cipher';
import {
  E2eeCryptoError,
  type E2eeDeviceKeyPairMaterial,
  type E2eePublicJwk,
} from '@/lib/e2ee/types';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToUtf8,
  computeDeviceKeyFingerprint,
  getWebCrypto,
  normalizePublicP256Jwk,
  randomBytes,
  sanitizeChatPlaintext,
  utf8ToBytes,
} from '@/lib/e2ee/utils';

export const MAX_DIARY_TEXT_LENGTH = 20_000;
export const MAX_DIARY_IMAGES = 6;
export const MAX_DIARY_IMAGE_PLAIN_BYTES = 10 * 1024 * 1024;
export const MAX_DIARY_WRAPPED_TARGET_DEVICES = 15;

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_DIARY_IMAGE_MIMES = new Set(['image/webp', 'image/jpeg']);

export interface DiaryDecryptedImageMeta {
  readonly imagePublicId: string;
  readonly fileKey: string;
  readonly fileIv: string;
  readonly ciphertextSha256: string;
  readonly mimeType: 'image/webp' | 'image/jpeg';
  readonly width: number;
  readonly height: number;
  readonly thumbhash?: string;
}

export interface DiaryDecryptedPayload {
  readonly v: 1;
  readonly text: string;
  readonly images: readonly DiaryDecryptedImageMeta[];
}

export interface DiaryTargetKeyInfo {
  readonly keyFingerprint: string;
  readonly identityPublicKeyJwk: E2eePublicJwk;
  readonly isSyncKey?: boolean;
  readonly deviceLabel?: string;
}

export interface DiaryTrustedSigningKeyInfo {
  readonly keyFingerprint: string;
  readonly identityPublicKeyJwk: E2eePublicJwk;
  readonly signingPublicKeyJwk: E2eePublicJwk;
}

// ============================================================================
// RAM ObjectURL & Search Cache Hygiene (Revoked on Unmount & Account Logout)
// ============================================================================

const diaryObjectUrlCache = new Map<string, string>();
const diaryMemoryCacheClearListeners = new Set<() => void>();

export function registerDiaryObjectUrl(key: string, objectUrl: string): void {
  const existing = diaryObjectUrlCache.get(key);
  if (existing && existing !== objectUrl && typeof URL !== 'undefined') {
    try {
      URL.revokeObjectURL(existing);
    } catch {
      // Ignore revoke errors on invalid URLs.
    }
  }
  diaryObjectUrlCache.set(key, objectUrl);
}

export function getDiaryCachedObjectUrl(key: string): string | null {
  return diaryObjectUrlCache.get(key) ?? null;
}

export function revokeDiaryObjectUrl(key: string): void {
  const existing = diaryObjectUrlCache.get(key);
  if (existing && typeof URL !== 'undefined') {
    try {
      URL.revokeObjectURL(existing);
    } catch {
      // Ignore revoke errors.
    }
  }
  diaryObjectUrlCache.delete(key);
}

export function subscribeDiaryMemoryCacheClear(listener: () => void): () => void {
  diaryMemoryCacheClearListeners.add(listener);
  return () => {
    diaryMemoryCacheClearListeners.delete(listener);
  };
}

export function clearDiaryClientMemoryCache(): void {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    for (const url of diaryObjectUrlCache.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore revoke errors.
      }
    }
  }
  diaryObjectUrlCache.clear();
  for (const listener of diaryMemoryCacheClearListeners) {
    try {
      listener();
    } catch {
      // Never block logout cleanup.
    }
  }
}

// ============================================================================
// Sanitization & Canonical AAD / Transcript Builders
// ============================================================================

/**
 * Strips null bytes and dangerous BiDi/RTL override characters (`\u0000`, `\u202A-\u202E`, `\u2066-\u2069`)
 * while preserving the user's intentional paragraph spacing and line breaks.
 */
export function sanitizeDiaryPlaintext(input: string): string {
  return sanitizeChatPlaintext(input).replace(/\r\n/g, '\n');
}

export function buildDiaryEntryAadString(params: {
  readonly userPublicId: string;
  readonly entryPublicId: string;
  readonly entryDate: string;
}): string {
  return `TOMATO-DIARY-V1|${params.userPublicId.toLowerCase()}|${params.entryPublicId.toLowerCase()}|${params.entryDate}`;
}

export function buildDiarySignatureTranscript(params: {
  readonly aadString: string;
  readonly senderKeyFingerprint: string;
  readonly iv: string;
  readonly ciphertext: string;
}): Uint8Array<ArrayBuffer> {
  return utf8ToBytes(
    `TOMATO-DIARY-SIG-V1|${params.aadString}|${params.senderKeyFingerprint.toLowerCase()}|${params.iv}|${params.ciphertext}`,
  );
}

export function buildDiaryMediaAadString(params: {
  readonly userPublicId: string;
  readonly imagePublicId: string;
}): string {
  return `TOMATO-DIARY-MEDIA-V1|${params.userPublicId.toLowerCase()}|${params.imagePublicId.toLowerCase()}`;
}

function toOwnedArrayBufferBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  const copy = new Uint8Array(buffer);
  copy.set(bytes);
  return copy;
}

async function deriveWrappingAesKey(params: {
  readonly privateKey: CryptoKey;
  readonly peerPublicJwk: E2eePublicJwk;
  readonly aadString: string;
  readonly recipientFingerprint: string;
}): Promise<CryptoKey> {
  const subtle = getWebCrypto().subtle;
  const peerPublicKey = await subtle.importKey(
    'jwk',
    normalizePublicP256Jwk(params.peerPublicJwk),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  const sharedBits = await subtle.deriveBits(
    { name: 'ECDH', public: peerPublicKey },
    params.privateKey,
    256,
  );

  const hkdfBaseKey = await subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: utf8ToBytes(`tomato-diary-wrap-v1|${params.recipientFingerprint.toLowerCase()}`),
      info: utf8ToBytes(params.aadString),
    },
    hkdfBaseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function sanitizeDecryptedImageMeta(raw: unknown): DiaryDecryptedImageMeta | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const c = raw as Partial<DiaryDecryptedImageMeta>;
  if (
    typeof c.imagePublicId !== 'string' ||
    !UUID_V4_REGEX.test(c.imagePublicId) ||
    typeof c.fileKey !== 'string' ||
    c.fileKey.length < 32 ||
    c.fileKey.length > 64 ||
    typeof c.fileIv !== 'string' ||
    c.fileIv.length < 12 ||
    c.fileIv.length > 32 ||
    typeof c.ciphertextSha256 !== 'string' ||
    !SHA256_HEX_REGEX.test(c.ciphertextSha256.toLowerCase()) ||
    typeof c.mimeType !== 'string' ||
    !ALLOWED_DIARY_IMAGE_MIMES.has(c.mimeType) ||
    typeof c.width !== 'number' ||
    !Number.isFinite(c.width) ||
    c.width <= 0 ||
    typeof c.height !== 'number' ||
    !Number.isFinite(c.height) ||
    c.height <= 0
  ) {
    return null;
  }

  const thumbhash =
    typeof c.thumbhash === 'string' && c.thumbhash.trim().length > 0 && c.thumbhash.length <= 128
      ? c.thumbhash.trim()
      : undefined;

  return {
    imagePublicId: c.imagePublicId.toLowerCase(),
    fileKey: c.fileKey,
    fileIv: c.fileIv,
    ciphertextSha256: c.ciphertextSha256.toLowerCase(),
    mimeType: c.mimeType as 'image/webp' | 'image/jpeg',
    width: Math.min(8192, Math.round(c.width)),
    height: Math.min(8192, Math.round(c.height)),
    ...(thumbhash ? { thumbhash } : {}),
  };
}

// ============================================================================
// Diary Entry Envelope E2EE (Permanent Sync-PIN Signing + Dual Bootstrap Block)
// ============================================================================

export interface EncryptDiaryEntryParams {
  readonly userPublicId: string;
  readonly entryPublicId: string;
  readonly entryDate: string;
  readonly text: string;
  readonly images: readonly DiaryDecryptedImageMeta[];
  /** Permanent 6-digit PIN Sync Key pair (non-extractable in IndexedDB). */
  readonly syncKeyMaterial: E2eeDeviceKeyPairMaterial;
  readonly targetDevices: readonly DiaryTargetKeyInfo[];
  /** Server-derived bootstrap key fingerprint strictly excluded from Diary wrapping. */
  readonly excludedBootstrapKeyFingerprint?: string | null;
}

export interface EncryptedDiaryEntryEnvelope {
  readonly ciphertext: string;
  readonly cryptoHeader: DiaryCryptoHeaderRecord;
}

export async function encryptDiaryEntry(
  params: EncryptDiaryEntryParams,
): Promise<EncryptedDiaryEntryEnvelope> {
  const sanitizedText = sanitizeDiaryPlaintext(params.text);
  if (sanitizedText.length > MAX_DIARY_TEXT_LENGTH) {
    throw new E2eeCryptoError('INVALID_KEY_FORMAT', 'Nội dung nhật ký vượt quá độ dài tối đa.');
  }
  if (params.images.length > MAX_DIARY_IMAGES) {
    throw new E2eeCryptoError('INVALID_KEY_FORMAT', 'Mỗi trang nhật ký chỉ hỗ trợ tối đa 6 ảnh.');
  }
  if (sanitizedText.trim().length === 0 && params.images.length === 0) {
    throw new E2eeCryptoError(
      'INVALID_KEY_FORMAT',
      'Vui lòng viết vài dòng hoặc chọn ít nhất 1 ảnh trước khi lưu.',
    );
  }

  const excludedFp = params.excludedBootstrapKeyFingerprint?.trim().toLowerCase() ?? '';
  const syncFp = params.syncKeyMaterial.keyFingerprint.trim().toLowerCase();
  if (excludedFp && syncFp === excludedFp) {
    throw new E2eeCryptoError('UNTRUSTED_SIGNING_KEY', 'Khóa bảo vệ nhật ký không hợp lệ.');
  }

  // Strictly filter out server-derived bootstrap keys so Diary stays 100% Zero-Knowledge.
  const dedupTargets = new Map<string, E2eePublicJwk>();
  dedupTargets.set(syncFp, normalizePublicP256Jwk(params.syncKeyMaterial.identityPublicKeyJwk));

  for (const device of params.targetDevices) {
    const fp = device.keyFingerprint.trim().toLowerCase();
    if (!SHA256_HEX_REGEX.test(fp)) {
      continue;
    }
    if ((excludedFp && fp === excludedFp) || device.deviceLabel === 'Hộp thư mặc định') {
      continue;
    }
    if (!dedupTargets.has(fp) && dedupTargets.size < MAX_DIARY_WRAPPED_TARGET_DEVICES) {
      dedupTargets.set(fp, normalizePublicP256Jwk(device.identityPublicKeyJwk));
    }
  }

  const subtle = getWebCrypto().subtle;
  const aadString = buildDiaryEntryAadString({
    userPublicId: params.userPublicId,
    entryPublicId: params.entryPublicId,
    entryDate: params.entryDate,
  });
  const aadBytes = utf8ToBytes(aadString);

  const payload: DiaryDecryptedPayload = {
    v: 1,
    text: sanitizedText,
    images: params.images.slice(0, MAX_DIARY_IMAGES),
  };

  const rawDek = randomBytes(32);
  const contentIv = randomBytes(12);
  const plainBytes = utf8ToBytes(JSON.stringify(payload));

  try {
    const dekKey = await subtle.importKey('raw', rawDek, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
    ]);
    const ciphertextBuf = await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: contentIv,
        additionalData: aadBytes,
        tagLength: 128,
      },
      dekKey,
      plainBytes,
    );

    const ciphertext = bytesToBase64Url(new Uint8Array(ciphertextBuf));
    const ivBase64Url = bytesToBase64Url(contentIv);

    const wrappedKeys: Record<string, WrappedMessageKeyEntry> = {};
    for (const [recipientFp, recipientPubJwk] of dedupTargets.entries()) {
      const ephemeralPair = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
        'deriveBits',
      ]);
      const ephemeralPubRaw = await subtle.exportKey('jwk', ephemeralPair.publicKey);
      const ephemeralPublicKeyJwk = normalizePublicP256Jwk(ephemeralPubRaw);

      const wrappingKey = await deriveWrappingAesKey({
        privateKey: ephemeralPair.privateKey,
        peerPublicJwk: recipientPubJwk,
        aadString,
        recipientFingerprint: recipientFp,
      });

      const wrapIv = randomBytes(12);
      const wrappedBuf = await subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: wrapIv,
          additionalData: aadBytes,
          tagLength: 128,
        },
        wrappingKey,
        rawDek,
      );

      wrappedKeys[recipientFp] = {
        ephemeralPublicKeyJwk,
        iv: bytesToBase64Url(wrapIv),
        wrappedKey: bytesToBase64Url(new Uint8Array(wrappedBuf)),
      };
    }

    const transcript = buildDiarySignatureTranscript({
      aadString,
      senderKeyFingerprint: syncFp,
      iv: ivBase64Url,
      ciphertext,
    });
    const sigBuf = await subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      params.syncKeyMaterial.signingPrivateKey,
      transcript,
    );

    const cryptoHeader: DiaryCryptoHeaderRecord = {
      v: 1,
      alg: 'ECDH-P256-HKDF-AES256GCM',
      iv: ivBase64Url,
      senderDevicePublicId: params.syncKeyMaterial.devicePublicId,
      senderKeyFingerprint: syncFp,
      senderSigningPublicKeyJwk: normalizePublicP256Jwk(params.syncKeyMaterial.signingPublicKeyJwk),
      signature: bytesToBase64Url(new Uint8Array(sigBuf)),
      wrappedKeys,
    };

    return { ciphertext, cryptoHeader };
  } finally {
    rawDek.fill(0);
    contentIv.fill(0);
    plainBytes.fill(0);
  }
}

export interface DecryptDiaryEntryParams {
  readonly userPublicId: string;
  readonly entryPublicId: string;
  readonly entryDate: string;
  readonly ciphertext: string;
  readonly cryptoHeader: DiaryCryptoHeaderRecord;
  /** Local non-bootstrap key materials ONLY (Sync PIN backup key + primary browser key). */
  readonly localKeyMaterials: readonly E2eeDeviceKeyPairMaterial[];
  /**
   * Trusted non-bootstrap signing keys (Sync PIN + primary + active/historical device bundles)
   * binding `senderKeyFingerprint` cryptographically to `signingPublicKeyJwk` and `identityPublicKeyJwk`.
   */
  readonly trustedSigningKeys?: readonly DiaryTrustedSigningKeyInfo[];
  /** Legacy fingerprint allowlist fallback (used only when `trustedSigningKeys` is omitted). */
  readonly trustedSigningFingerprints?: ReadonlySet<string>;
  readonly excludedBootstrapKeyFingerprint?: string | null;
}

export async function decryptDiaryEntry(
  params: DecryptDiaryEntryParams,
): Promise<DiaryDecryptedPayload> {
  const excludedFp = params.excludedBootstrapKeyFingerprint?.trim().toLowerCase() ?? '';
  const senderFp = params.cryptoHeader.senderKeyFingerprint.trim().toLowerCase();

  // Fail closed: NEVER accept an entry signed by the server-derived bootstrap key!
  if (excludedFp && senderFp === excludedFp) {
    throw new E2eeCryptoError('UNTRUSTED_SIGNING_KEY', 'Khóa xác thực nhật ký không đáng tin cậy.');
  }

  const signingPubJwk = normalizePublicP256Jwk(params.cryptoHeader.senderSigningPublicKeyJwk);

  // Cryptographically bind `senderSigningPublicKeyJwk` to a trusted non-bootstrap key bundle so a
  // compromised server cannot substitute an attacker signing JWK under a trusted historical fingerprint.
  if (params.trustedSigningKeys !== undefined) {
    const matchedTrusted = params.trustedSigningKeys.find((item) => {
      const fp = item.keyFingerprint.trim().toLowerCase();
      return fp === senderFp && !(excludedFp && fp === excludedFp);
    });
    if (!matchedTrusted) {
      throw new E2eeCryptoError('UNTRUSTED_SIGNING_KEY', 'Khóa xác thực nhật ký không khớp.');
    }
    const expectedSigningJwk = normalizePublicP256Jwk(matchedTrusted.signingPublicKeyJwk);
    if (expectedSigningJwk.x !== signingPubJwk.x || expectedSigningJwk.y !== signingPubJwk.y) {
      throw new E2eeCryptoError('UNTRUSTED_SIGNING_KEY', 'Khóa ký trang nhật ký không khớp.');
    }
    const recomputedTrustedFp = await computeDeviceKeyFingerprint(
      matchedTrusted.identityPublicKeyJwk,
      signingPubJwk,
    );
    if (recomputedTrustedFp.toLowerCase() !== senderFp) {
      throw new E2eeCryptoError('UNTRUSTED_SIGNING_KEY', 'Khóa ký trang nhật ký không khớp.');
    }
  } else if (
    params.trustedSigningFingerprints &&
    params.trustedSigningFingerprints.size > 0 &&
    !params.trustedSigningFingerprints.has(senderFp)
  ) {
    throw new E2eeCryptoError('UNTRUSTED_SIGNING_KEY', 'Khóa xác thực nhật ký không khớp.');
  }

  const subtle = getWebCrypto().subtle;
  const aadString = buildDiaryEntryAadString({
    userPublicId: params.userPublicId,
    entryPublicId: params.entryPublicId,
    entryDate: params.entryDate,
  });
  const aadBytes = utf8ToBytes(aadString);

  // Verify ECDSA P-256 signature over (AAD || senderKeyFingerprint || iv || ciphertext).
  const verifyKey = await subtle.importKey(
    'jwk',
    signingPubJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  const transcript = buildDiarySignatureTranscript({
    aadString,
    senderKeyFingerprint: senderFp,
    iv: params.cryptoHeader.iv,
    ciphertext: params.ciphertext,
  });
  const sigValid = await subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    verifyKey,
    base64UrlToBytes(params.cryptoHeader.signature),
    transcript,
  );
  if (!sigValid) {
    throw new E2eeCryptoError('INVALID_SIGNATURE', 'Chữ ký xác thực trang nhật ký không hợp lệ.');
  }

  // Filter local key materials to strictly exclude any bootstrap key material.
  const eligibleLocalKeys = params.localKeyMaterials.filter((mat) => {
    const fp = mat.keyFingerprint.trim().toLowerCase();
    return !(excludedFp && fp === excludedFp);
  });

  // Also cross-verify that the sender's signing JWK matches the fingerprint of the Sync/Sender key when held locally.
  const senderLocalMatch = eligibleLocalKeys.find(
    (mat) => mat.keyFingerprint.trim().toLowerCase() === senderFp,
  );
  if (senderLocalMatch) {
    const recomputedFp = await computeDeviceKeyFingerprint(
      senderLocalMatch.identityPublicKeyJwk,
      signingPubJwk,
    );
    if (recomputedFp.toLowerCase() !== senderFp) {
      throw new E2eeCryptoError('UNTRUSTED_SIGNING_KEY', 'Khóa ký trang nhật ký không khớp.');
    }
  }

  let rawDek: Uint8Array<ArrayBuffer> | null = null;
  for (const material of eligibleLocalKeys) {
    const fp = material.keyFingerprint.trim().toLowerCase();
    const wrappedEntry = params.cryptoHeader.wrappedKeys[fp];
    if (!wrappedEntry) {
      continue;
    }
    try {
      const unwrappingKey = await deriveWrappingAesKey({
        privateKey: material.identityPrivateKey,
        peerPublicJwk: wrappedEntry.ephemeralPublicKeyJwk,
        aadString,
        recipientFingerprint: fp,
      });
      const unwrappedBuf = await subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: base64UrlToBytes(wrappedEntry.iv),
          additionalData: aadBytes,
          tagLength: 128,
        },
        unwrappingKey,
        base64UrlToBytes(wrappedEntry.wrappedKey),
      );
      rawDek = new Uint8Array(unwrappedBuf);
      break;
    } catch {
      // Try next eligible local key (e.g. primary vs backup sync key).
    }
  }

  if (!rawDek || rawDek.byteLength !== 32) {
    rawDek?.fill(0);
    throw new E2eeCryptoError(
      'MISSING_WRAPPED_KEY',
      'Không thể mở khóa trang nhật ký này trên thiết bị hiện tại.',
    );
  }

  let decryptedBytes: Uint8Array<ArrayBuffer> | null = null;
  try {
    const dekKey = await subtle.importKey('raw', rawDek, { name: 'AES-GCM', length: 256 }, false, [
      'decrypt',
    ]);
    const plainBuf = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64UrlToBytes(params.cryptoHeader.iv),
        additionalData: aadBytes,
        tagLength: 128,
      },
      dekKey,
      base64UrlToBytes(params.ciphertext),
    );
    decryptedBytes = new Uint8Array(plainBuf);
    const parsed = JSON.parse(bytesToUtf8(decryptedBytes)) as Partial<DiaryDecryptedPayload>;
    if (parsed.v !== 1 || typeof parsed.text !== 'string') {
      throw new E2eeCryptoError('AAD_OR_CIPHERTEXT_TAMPERED', 'Dữ liệu nhật ký không hợp lệ.');
    }

    const safeImages = Array.isArray(parsed.images)
      ? parsed.images
          .map(sanitizeDecryptedImageMeta)
          .filter((item): item is DiaryDecryptedImageMeta => item !== null)
          .slice(0, MAX_DIARY_IMAGES)
      : [];

    return {
      v: 1,
      text: sanitizeDiaryPlaintext(parsed.text),
      images: safeImages,
    };
  } catch (error) {
    if (error instanceof E2eeCryptoError) {
      throw error;
    }
    throw new E2eeCryptoError(
      'AAD_OR_CIPHERTEXT_TAMPERED',
      'Không thể giải mã nội dung trang nhật ký.',
    );
  } finally {
    rawDek.fill(0);
    decryptedBytes?.fill(0);
  }
}

// ============================================================================
// Diary Image Binary E2EE (Bound to userPublicId + client-generated imagePublicId)
// ============================================================================

export async function encryptDiaryImageBinary(params: {
  readonly plainBytes: Uint8Array;
  readonly userPublicId: string;
  readonly imagePublicId: string;
}): Promise<{
  readonly ciphertextBytes: Uint8Array<ArrayBuffer>;
  readonly ciphertextSizeBytes: number;
  readonly ciphertextSha256: string;
  readonly fileKey: string;
  readonly fileIv: string;
}> {
  if (params.plainBytes.byteLength === 0) {
    throw new E2eeCryptoError('MEDIA_INVALID_TYPE', 'Dữ liệu ảnh trống.');
  }
  if (params.plainBytes.byteLength > MAX_DIARY_IMAGE_PLAIN_BYTES) {
    throw new E2eeCryptoError('MEDIA_TOO_LARGE', 'Ảnh vượt quá kích thước tối đa 10 MB.');
  }

  const subtle = getWebCrypto().subtle;
  const rawFileKey = randomBytes(32);
  const rawFileIv = randomBytes(12);
  const aadBytes = utf8ToBytes(
    buildDiaryMediaAadString({
      userPublicId: params.userPublicId,
      imagePublicId: params.imagePublicId,
    }),
  );

  try {
    const key = await subtle.importKey('raw', rawFileKey, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
    ]);
    const encryptedBuf = await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: rawFileIv,
        additionalData: aadBytes,
        tagLength: 128,
      },
      key,
      toOwnedArrayBufferBytes(params.plainBytes),
    );
    const ciphertextBytes = new Uint8Array(encryptedBuf);
    const ciphertextSha256 = await computeSha256Hex(ciphertextBytes);
    return {
      ciphertextBytes,
      ciphertextSizeBytes: ciphertextBytes.byteLength,
      ciphertextSha256,
      fileKey: bytesToBase64Url(rawFileKey),
      fileIv: bytesToBase64Url(rawFileIv),
    };
  } finally {
    rawFileKey.fill(0);
    rawFileIv.fill(0);
  }
}

export async function decryptDiaryImageBinary(params: {
  readonly ciphertextBytes: Uint8Array;
  readonly fileKey: string;
  readonly fileIv: string;
  readonly expectedSha256: string;
  readonly userPublicId: string;
  readonly imagePublicId: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  const expectedSha = params.expectedSha256.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(expectedSha)) {
    throw new E2eeCryptoError('MEDIA_INTEGRITY_MISMATCH', 'Mã kiểm tra ảnh không hợp lệ.');
  }
  const actualSha = await computeSha256Hex(params.ciphertextBytes);
  if (actualSha !== expectedSha) {
    throw new E2eeCryptoError('MEDIA_INTEGRITY_MISMATCH', 'Dữ liệu ảnh không toàn vẹn.');
  }

  const rawFileKey = base64UrlToBytes(params.fileKey);
  const rawFileIv = base64UrlToBytes(params.fileIv);
  if (rawFileKey.byteLength !== 32 || rawFileIv.byteLength !== 12) {
    rawFileKey.fill(0);
    rawFileIv.fill(0);
    throw new E2eeCryptoError('MEDIA_DECRYPT_FAILED', 'Khóa giải mã ảnh không hợp lệ.');
  }

  const aadBytes = utf8ToBytes(
    buildDiaryMediaAadString({
      userPublicId: params.userPublicId,
      imagePublicId: params.imagePublicId,
    }),
  );

  try {
    const subtle = getWebCrypto().subtle;
    const key = await subtle.importKey('raw', rawFileKey, { name: 'AES-GCM', length: 256 }, false, [
      'decrypt',
    ]);
    const plainBuf = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: rawFileIv,
        additionalData: aadBytes,
        tagLength: 128,
      },
      key,
      toOwnedArrayBufferBytes(params.ciphertextBytes),
    );
    return new Uint8Array(plainBuf);
  } catch (error) {
    if (error instanceof E2eeCryptoError) {
      throw error;
    }
    throw new E2eeCryptoError('MEDIA_DECRYPT_FAILED', 'Không thể giải mã ảnh nhật ký.');
  } finally {
    rawFileKey.fill(0);
    rawFileIv.fill(0);
  }
}
