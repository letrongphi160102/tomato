import 'server-only';

import '@/core/validation/zod-config';
import { z } from 'zod';

import {
  DB_MAX_DIARY_CIPHERTEXT_LENGTH,
  DB_MAX_DIARY_IMAGE_CIPHERTEXT_BYTES,
} from '@/core/db/schema';
import { isValidIanaTimeZone, parseCalendarDateParts } from '@/modules/diary/diary-time';

export const MAX_DIARY_IMAGES_PER_ENTRY = 6;
export const MAX_DIARY_WRAPPED_KEYS = 15;
export const MAX_DIARY_CIPHERTEXT_LENGTH = DB_MAX_DIARY_CIPHERTEXT_LENGTH;
export const MAX_DIARY_IMAGE_CIPHERTEXT_BYTES = DB_MAX_DIARY_IMAGE_CIPHERTEXT_BYTES;
export const DIARY_UPLOAD_TOKEN_TTL_MS = 5 * 60 * 1000;
export const DIARY_PENDING_IMAGE_ORPHAN_EXPIRY_MS = 2 * 60 * 60 * 1000;
export const MAX_ACTIVE_PENDING_DIARY_IMAGES_PER_USER = 18;
export const DIARY_LAZY_GC_BATCH_LIMIT = 10;
export const DIARY_MAINTENANCE_BATCH_LIMIT = 50;
export const DIARY_OUTBOX_MAX_ATTEMPTS = 10;

// Accept only UUIDv4 for public_id; reject internal UUIDv7 to prevent primary key confusion.
const PUBLIC_UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;
const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;
const ENTRY_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_STRING_REGEX = /^(\d{4})-(0[1-9]|1[0-2])$/;

export const diaryPublicIdParamSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(PUBLIC_UUID_V4_REGEX, 'Định danh công khai không hợp lệ.');

const p256PublicJwkSchema = z
  .object({
    kty: z.literal('EC'),
    crv: z.literal('P-256'),
    x: z.string().trim().min(40).max(64).regex(BASE64URL_REGEX),
    y: z.string().trim().min(40).max(64).regex(BASE64URL_REGEX),
    ext: z.boolean().optional(),
    key_ops: z.array(z.string().max(32)).max(4).optional(),
  })
  .strict();

const wrappedDiaryKeyEntrySchema = z
  .object({
    ephemeralPublicKeyJwk: p256PublicJwkSchema,
    iv: z.string().trim().min(12).max(32).regex(BASE64URL_REGEX),
    wrappedKey: z.string().trim().min(32).max(256).regex(BASE64URL_REGEX),
  })
  .strict();

export const diaryCryptoHeaderSchema = z
  .object({
    v: z.literal(1),
    alg: z.literal('ECDH-P256-HKDF-AES256GCM'),
    iv: z.string().trim().min(12).max(32).regex(BASE64URL_REGEX),
    senderDevicePublicId: diaryPublicIdParamSchema,
    senderKeyFingerprint: z.string().trim().toLowerCase().regex(SHA256_HEX_REGEX),
    senderSigningPublicKeyJwk: p256PublicJwkSchema,
    signature: z.string().trim().min(64).max(256).regex(BASE64URL_REGEX),
    wrappedKeys: z
      .record(z.string().trim().toLowerCase().regex(SHA256_HEX_REGEX), wrappedDiaryKeyEntrySchema)
      .refine((map) => {
        const count = Object.keys(map).length;
        return count >= 1 && count <= MAX_DIARY_WRAPPED_KEYS;
      }, 'Số lượng khóa bọc không hợp lệ.'),
  })
  .strict();

const diaryDateStringSchema = z
  .string()
  .trim()
  .regex(ENTRY_DATE_REGEX, 'Ngày không hợp lệ (định dạng YYYY-MM-DD).')
  .refine((val) => {
    try {
      parseCalendarDateParts(val);
      return true;
    } catch {
      return false;
    }
  }, 'Ngày không tồn tại trên lịch.');

const uniqueImagePublicIdsSchema = z
  .array(diaryPublicIdParamSchema)
  .max(MAX_DIARY_IMAGES_PER_ENTRY, 'Mỗi trang nhật ký chỉ có thể đính kèm tối đa 6 ảnh.')
  .refine((ids) => new Set(ids).size === ids.length, 'Danh sách ảnh chứa mã trùng lặp.');

export const createDiaryEntryInputSchema = z
  .object({
    entryPublicId: diaryPublicIdParamSchema,
    expectedEntryDate: diaryDateStringSchema,
    ciphertext: z
      .string()
      .trim()
      .min(16)
      .max(MAX_DIARY_CIPHERTEXT_LENGTH)
      .regex(BASE64URL_REGEX),
    cryptoHeader: diaryCryptoHeaderSchema,
    imagePublicIds: uniqueImagePublicIdsSchema.default([]),
  })
  .strict();

export const updateDiaryEntryInputSchema = z
  .object({
    version: z.number().int().min(1).max(1_000_000).optional(),
    ciphertext: z
      .string()
      .trim()
      .min(16)
      .max(MAX_DIARY_CIPHERTEXT_LENGTH)
      .regex(BASE64URL_REGEX),
    cryptoHeader: diaryCryptoHeaderSchema,
    imagePublicIds: uniqueImagePublicIdsSchema.default([]),
  })
  .strict();

export const createDiaryImageUploadTokenInputSchema = z
  .object({
    imagePublicId: diaryPublicIdParamSchema,
    ciphertextSizeBytes: z
      .number()
      .int()
      .min(1)
      .max(MAX_DIARY_IMAGE_CIPHERTEXT_BYTES, 'Ảnh đính kèm vượt quá giới hạn tối đa 10 MB.'),
    ciphertextSha256: z.string().trim().toLowerCase().regex(SHA256_HEX_REGEX),
    width: z.number().int().min(1).max(8192),
    height: z.number().int().min(1).max(8192),
    entryPublicId: diaryPublicIdParamSchema.optional(),
  })
  .strict();

export const diaryCalendarQuerySchema = z
  .object({
    year: z.coerce.number().int().min(2000).max(2100),
    month: z.coerce.number().int().min(1).max(12),
  })
  .strict();

export const diaryListEntriesQuerySchema = z
  .object({
    cursor: z.string().trim().min(1).max(256).regex(BASE64URL_REGEX).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    month: z.string().trim().regex(MONTH_STRING_REGEX).optional(),
    includeImages: z
      .enum(['true', 'false', '1', '0'])
      .transform((val) => val === 'true' || val === '1')
      .default(true),
  })
  .strict();

export const diaryImageDownloadQuerySchema = z
  .object({
    download: z
      .enum(['1', 'true', '0', 'false'])
      .transform((val) => val === '1' || val === 'true')
      .optional(),
  })
  .strict();

export const updateUserTimezoneInputSchema = z
  .object({
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine((val) => isValidIanaTimeZone(val), 'Múi giờ không hợp lệ.'),
    mode: z.enum(['init', 'manual']).default('manual'),
  })
  .strict();

export interface DiaryCursorPayload {
  readonly entryDate: string;
  readonly entryPublicId: string;
}

export function encodeDiaryCursor(payload: DiaryCursorPayload): string {
  return Buffer.from(
    JSON.stringify({ d: payload.entryDate, p: payload.entryPublicId }),
    'utf8',
  ).toString('base64url');
}

export function decodeDiaryCursor(raw: string): DiaryCursorPayload | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      readonly d?: unknown;
      readonly p?: unknown;
    };
    const dateResult = diaryDateStringSchema.safeParse(parsed.d);
    const idResult = diaryPublicIdParamSchema.safeParse(parsed.p);
    if (!dateResult.success || !idResult.success) {
      return null;
    }
    return {
      entryDate: dateResult.data,
      entryPublicId: idResult.data,
    };
  } catch {
    return null;
  }
}

export function parseIfMatchVersionHeader(rawHeader: string | null | undefined): number | null {
  if (!rawHeader) {
    return null;
  }
  const trimmed = rawHeader.trim();
  const match = /^(?:W\/)?"?v?(\d+)"?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const parsed = Number.parseInt(match[1] ?? '', 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 1_000_000) {
    return null;
  }
  return parsed;
}

export function formatDiaryVersionEtag(version: number): string {
  return `"v${version}"`;
}
