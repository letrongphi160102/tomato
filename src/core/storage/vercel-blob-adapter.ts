import 'server-only';

import { BlobNotFoundError, del, head, put } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';

import {
  isValidAvatarStorageKey,
  isValidChatMediaStorageKey,
  isValidDiaryMediaStorageKey,
  isValidEncryptedMediaStorageKey,
  isValidManagedStorageKey,
} from '@/core/storage/local-fs-adapter';
import type {
  CreateEncryptedUploadGrantInput,
  EncryptedUploadGrant,
  MediaStorageProvider,
  PutMediaObjectInput,
  StoredMediaObject,
  VerifyUploadedObjectResult,
} from '@/core/storage/types';

const VERCEL_BLOB_HOST_SUFFIX = '.public.blob.vercel-storage.com';
const IMMUTABLE_BLOB_CACHE_MAX_AGE_SECONDS = 31_536_000; // 1 year (immutable CSPRNG filename)

function parseStoreIdFromReadWriteToken(token: string): string | null {
  const parts = token.split('_');
  const candidate = parts[3]?.trim() ?? '';
  if (!candidate || !/^[a-z0-9-]+$/i.test(candidate)) {
    return null;
  }
  return candidate;
}

function buildAuthoritativePublicBlobUrl(token: string, pathname: string): string {
  const storeId = parseStoreIdFromReadWriteToken(token);
  if (!storeId) {
    return pathname;
  }
  return `https://${storeId}.public.blob.vercel-storage.com/${pathname}`;
}

function isDeletableVercelBlobTarget(storageKey: string): boolean {
  if (isValidManagedStorageKey(storageKey)) {
    return true;
  }

  try {
    const parsed = new URL(storageKey);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase().endsWith(VERCEL_BLOB_HOST_SUFFIX)
    );
  } catch {
    return false;
  }
}

export interface VercelBlobStorageAdapterOptions {
  readonly token: string;
}

/**
 * Media storage adapter backed by Vercel Blob (zero-cost Hobby Free tier).
 * Serves files from an isolated `*.public.blob.vercel-storage.com` domain so TOMATO session cookies are never attached.
 * Aligned directly with `@vercel/blob@2.9.0`:
 * - Avatars (server-side): `put(pathname, body, { access: 'public', addRandomSuffix: false, ... })`
 * - E2EE chat ciphertext (direct client upload bypassing the 4.5MB Serverless body limit):
 *   + Mint short-lived tokens via `generateClientTokenFromReadWriteToken` pinned to `pathname`,
 *     `allowedContentTypes: ['application/octet-stream']`, and `maximumSizeInBytes: exactSizeBytes`.
 *   + Verify uploaded ciphertext via `head(expectedFullUrl, { token })` (constructing a trusted URL from the token's `storeId`).
 *   + Permanently delete on recall/cleanup via `del(urlOrPathname, { token })`.
 */
export class VercelBlobStorageAdapter implements MediaStorageProvider {
  public readonly provider = 'vercel_blob' as const;
  private readonly token: string;

  constructor(options: VercelBlobStorageAdapterOptions) {
    if (!options.token.trim()) {
      throw new Error('Thiếu BLOB_READ_WRITE_TOKEN cho VercelBlobStorageAdapter');
    }
    this.token = options.token;
  }

  async putObject(input: PutMediaObjectInput): Promise<StoredMediaObject> {
    if (
      !isValidAvatarStorageKey(input.storageKey) &&
      !isValidEncryptedMediaStorageKey(input.storageKey)
    ) {
      throw new Error('Khóa lưu trữ media không hợp lệ');
    }

    const blob = await put(input.storageKey, input.body, {
      access: 'public',
      addRandomSuffix: false,
      contentType: input.contentType,
      cacheControlMaxAge: IMMUTABLE_BLOB_CACHE_MAX_AGE_SECONDS,
      token: this.token,
    });

    return {
      // Store the full `blob.url` as the internal storageKey so `del(url, { token })` deletes the exact object in the store.
      storageKey: blob.url,
      url: blob.url,
      byteLength: input.body.byteLength,
      contentType: blob.contentType || input.contentType,
    };
  }

  async createEncryptedUploadGrant(
    input: CreateEncryptedUploadGrantInput,
  ): Promise<EncryptedUploadGrant> {
    const scope = input.mediaScope ?? 'chat';
    const isValidKey =
      scope === 'diary'
        ? isValidDiaryMediaStorageKey(input.storageKey)
        : isValidChatMediaStorageKey(input.storageKey);
    if (!isValidKey) {
      throw new Error('Khóa lưu trữ tệp đính kèm không hợp lệ');
    }

    // Lock down to the exact validated ciphertext size (exactSizeBytes) and accept only application/octet-stream.
    const clientToken = await generateClientTokenFromReadWriteToken({
      token: this.token,
      pathname: input.storageKey,
      allowedContentTypes: ['application/octet-stream'],
      maximumSizeInBytes: input.exactSizeBytes,
      validUntil: input.expiresAt.getTime(),
      addRandomSuffix: false,
      allowOverwrite: false,
      cacheControlMaxAge: IMMUTABLE_BLOB_CACHE_MAX_AGE_SECONDS,
    });

    return {
      uploadMode: 'vercel_blob',
      pathname: input.storageKey,
      clientToken,
      expiresAt: input.expiresAt.toISOString(),
    };
  }

  async verifyUploadedObject(
    storageKey: string,
    options: { readonly expectedSizeBytes: number },
  ): Promise<VerifyUploadedObjectResult | null> {
    if (!isValidEncryptedMediaStorageKey(storageKey)) {
      return null;
    }

    const authoritativeTarget = buildAuthoritativePublicBlobUrl(this.token, storageKey);
    try {
      const metadata = await head(authoritativeTarget, { token: this.token });
      if (
        metadata.pathname !== storageKey ||
        metadata.size !== options.expectedSizeBytes ||
        metadata.contentType !== 'application/octet-stream'
      ) {
        return null;
      }

      return {
        exists: true,
        url: metadata.url,
        byteLength: metadata.size,
        contentType: metadata.contentType,
      };
    } catch (error) {
      if (error instanceof BlobNotFoundError) {
        return null;
      }
      throw error;
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    if (!storageKey || !isDeletableVercelBlobTarget(storageKey)) {
      return;
    }

    const target = isValidEncryptedMediaStorageKey(storageKey)
      ? buildAuthoritativePublicBlobUrl(this.token, storageKey)
      : storageKey;

    try {
      await del(target, { token: this.token });
    } catch (error) {
      if (error instanceof BlobNotFoundError) {
        return;
      }
      throw error;
    }
  }
}
