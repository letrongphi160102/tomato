import { authFetch } from '@/lib/auth-client';
import { clearCachedE2eeCryptoHelpers } from '@/lib/e2ee/cipher';
import {
  clearInMemoryKeystore,
  getBackupDeviceKeyMaterial,
  getBootstrapDeviceKeyMaterial,
  getOrCreatePrimaryDeviceKeyMaterial,
  importAndStoreBootstrapKeyMaterial,
  saveDeviceKeyMaterial,
} from '@/lib/e2ee/keystore';
import type { E2eePrivateJwk, E2eePublicJwk } from '@/lib/e2ee/types';
import type { E2eeKeyBackupDto } from '@/modules/chat';

const SESSION_STORAGE_REG_PREFIX = 'tomato_e2ee_reg:';
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 60_000;

export type BootstrapFetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const inFlightBootstrapByUser = new Map<string, Promise<boolean>>();
const registeredFingerprintByUser = new Map<string, string>();
const deviceRegisterCooldownUntilByUser = new Map<string, number>();

const inFlightBackupFetchByUser = new Map<string, Promise<E2eeKeyBackupDto | null>>();
const cachedServerBackupByUser = new Map<
  string,
  { readonly fetched: boolean; readonly backup: E2eeKeyBackupDto | null }
>();
const backupReadCooldownUntilByUser = new Map<string, number>();

function normalizeUserKey(userPublicId: string): string {
  return userPublicId.trim().toLowerCase();
}

function getSessionStorageKey(userPublicId: string): string {
  return `${SESSION_STORAGE_REG_PREFIX}${normalizeUserKey(userPublicId)}`;
}

function readRegisteredFingerprintFromSession(userPublicId: string): string | null {
  const norm = normalizeUserKey(userPublicId);
  const inMemory = registeredFingerprintByUser.get(norm);
  if (inMemory) {
    return inMemory;
  }
  if (typeof globalThis.sessionStorage === 'undefined') {
    return null;
  }
  try {
    const stored = globalThis.sessionStorage.getItem(getSessionStorageKey(norm));
    if (stored && /^[0-9a-f]{64}$/i.test(stored)) {
      const normalizedFp = stored.toLowerCase();
      registeredFingerprintByUser.set(norm, normalizedFp);
      return normalizedFp;
    }
  } catch {
    // Ignore if sessionStorage is blocked by the browser.
  }
  return null;
}

/**
 * Record that `(userPublicId, keyFingerprint)` has been registered with the server in the current session.
 * Security note: `keyFingerprint` is only a public SHA-256 hash (64 hex chars) and never contains private key material.
 */
export function markE2eeDeviceFingerprintRegistered(
  userPublicId: string,
  keyFingerprint: string,
): void {
  const normUser = normalizeUserKey(userPublicId);
  const normFp = keyFingerprint.trim().toLowerCase();
  if (!normUser || !normFp) {
    return;
  }
  registeredFingerprintByUser.set(normUser, normFp);
  if (typeof globalThis.sessionStorage !== 'undefined') {
    try {
      globalThis.sessionStorage.setItem(getSessionStorageKey(normUser), normFp);
    } catch {
      // Ignore if sessionStorage is unavailable.
    }
  }
}

export function isE2eeDeviceFingerprintRegisteredInSession(
  userPublicId: string,
  keyFingerprint: string,
): boolean {
  const recorded = readRegisteredFingerprintFromSession(userPublicId);
  return recorded !== null && recorded === keyFingerprint.trim().toLowerCase();
}

async function parseCooldownMsFromErrorResponse(response: Response): Promise<number> {
  const retryAfterHeader = response.headers.get('Retry-After');
  if (retryAfterHeader) {
    const parsedSec = Number(retryAfterHeader);
    if (Number.isFinite(parsedSec) && parsedSec > 0) {
      return Math.min(15 * 60 * 1000, Math.ceil(parsedSec * 1000));
    }
  }
  try {
    const body = (await response.clone().json()) as {
      readonly error?: { readonly retryAfterSeconds?: number };
    } | null;
    const retrySec = body?.error?.retryAfterSeconds;
    if (typeof retrySec === 'number' && Number.isFinite(retrySec) && retrySec > 0) {
      return Math.min(15 * 60 * 1000, Math.ceil(retrySec * 1000));
    }
  } catch {
    // Ignore if the response body is not JSON.
  }
  return DEFAULT_RATE_LIMIT_COOLDOWN_MS;
}

export interface EnsureE2eeDeviceRegisteredOptions {
  readonly fetchFn?: BootstrapFetchFn;
  readonly now?: () => number;
}

/**
 * Singleton promise initializing and registering the E2EE device key pair:
 * 1. Deduplicates concurrent in-flight calls -- immune to React StrictMode double-invocations and route transitions.
 * 2. Remembers registration state per `(userPublicId, keyFingerprint)` for the session so `POST /api/v1/e2ee/devices` runs only once.
 * 3. Honors `Retry-After` on `429` or `4xx` responses and never triggers retry loops.
 */
export async function ensureE2eeDeviceRegisteredSingleton(
  userPublicId: string,
  options: EnsureE2eeDeviceRegisteredOptions = {},
): Promise<boolean> {
  const normUser = normalizeUserKey(userPublicId);
  if (!normUser) {
    return false;
  }

  const nowFn = options.now ?? (() => Date.now());
  const fetchImpl = options.fetchFn ?? authFetch;

  const cooldownUntil = deviceRegisterCooldownUntilByUser.get(normUser) ?? 0;
  if (nowFn() < cooldownUntil) {
    return false;
  }

  const existingInFlight = inFlightBootstrapByUser.get(normUser);
  if (existingInFlight) {
    return existingInFlight;
  }

  const promise = (async (): Promise<boolean> => {
    try {
      const material = await getOrCreatePrimaryDeviceKeyMaterial(userPublicId);

      // If a device with this exact `keyFingerprint` was already registered in the current session,
      // return immediately WITHOUT calling POST /api/v1/e2ee/devices again.
      if (registeredFingerprintByUser.get(normUser) === material.keyFingerprint.toLowerCase()) {
        return true;
      }

      const sessionRecordedFp = readRegisteredFingerprintFromSession(normUser);
      if (sessionRecordedFp === material.keyFingerprint.toLowerCase()) {
        const localBootstrap = await getBootstrapDeviceKeyMaterial(userPublicId);
        if (localBootstrap) {
          registeredFingerprintByUser.set(normUser, material.keyFingerprint.toLowerCase());
          return true;
        }
      }

      const currentCooldown = deviceRegisterCooldownUntilByUser.get(normUser) ?? 0;
      if (nowFn() < currentCooldown) {
        return false;
      }

      const response = await fetchImpl('/api/v1/e2ee/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identityPublicKeyJwk: material.identityPublicKeyJwk,
          signingPublicKeyJwk: material.signingPublicKeyJwk,
          keyFingerprint: material.keyFingerprint,
          deviceLabel: 'Trình duyệt web',
        }),
      });

      if (!response.ok) {
        if (response.status === 429 || (response.status >= 400 && response.status < 500)) {
          const waitMs = await parseCooldownMsFromErrorResponse(response);
          deviceRegisterCooldownUntilByUser.set(normUser, nowFn() + waitMs);
        }
        return false;
      }

      const data = (await response.json()) as {
        readonly device?: { readonly devicePublicId?: string };
        readonly bootstrapKeyPair?: {
          readonly keyFingerprint: string;
          readonly identityPublicKeyJwk: E2eePublicJwk;
          readonly identityPrivateJwk: E2eePrivateJwk;
          readonly signingPublicKeyJwk: E2eePublicJwk;
          readonly signingPrivateJwk: E2eePrivateJwk;
        };
      };

      if (
        typeof data.device?.devicePublicId === 'string' &&
        data.device.devicePublicId !== material.devicePublicId
      ) {
        await saveDeviceKeyMaterial(
          {
            ...material,
            devicePublicId: data.device.devicePublicId,
          },
          'primary',
        );
      }

      if (data.bootstrapKeyPair) {
        await importAndStoreBootstrapKeyMaterial(userPublicId, data.bootstrapKeyPair);
      }

      markE2eeDeviceFingerprintRegistered(userPublicId, material.keyFingerprint);
      deviceRegisterCooldownUntilByUser.delete(normUser);
      return true;
    } catch {
      return false;
    } finally {
      inFlightBootstrapByUser.delete(normUser);
    }
  })();

  inFlightBootstrapByUser.set(normUser, promise);
  return promise;
}

export interface LazyFetchKeyBackupOptions {
  readonly hasKeyBackupOnServer?: boolean;
  readonly expectedBackupFingerprint?: string | null;
  readonly forceRefresh?: boolean;
  readonly fetchFn?: BootstrapFetchFn;
  readonly now?: () => number;
}

/**
 * Lazily fetch and deduplicate the PIN key backup via `GET /api/v1/e2ee/backup`:
 * - Skips the API call when `hasKeyBackupOnServer === false`.
 * - Skips the API call if local IndexedDB already holds a `backup` key matching `expectedBackupFingerprint` (unless `forceRefresh === true`).
 * - Fetches at most once per session into an in-memory cache and honors `Retry-After` on `429`.
 */
export async function fetchServerKeyBackupLazySingleton(
  userPublicId: string,
  options: LazyFetchKeyBackupOptions = {},
): Promise<E2eeKeyBackupDto | null> {
  const normUser = normalizeUserKey(userPublicId);
  if (!normUser) {
    return null;
  }

  if (options.hasKeyBackupOnServer === false) {
    cachedServerBackupByUser.set(normUser, { fetched: true, backup: null });
    return null;
  }

  if (!options.forceRefresh) {
    const cached = cachedServerBackupByUser.get(normUser);
    if (cached?.fetched) {
      return cached.backup;
    }

    if (options.expectedBackupFingerprint) {
      const localBackup = await getBackupDeviceKeyMaterial(userPublicId);
      if (
        localBackup &&
        localBackup.keyFingerprint.toLowerCase() ===
          options.expectedBackupFingerprint.trim().toLowerCase()
      ) {
        // Local IndexedDB already holds a valid sync key -> no need to re-download the backup blob from the server.
        return null;
      }
    }
  }

  const nowFn = options.now ?? (() => Date.now());
  const fetchImpl = options.fetchFn ?? authFetch;

  const cooldownUntil = backupReadCooldownUntilByUser.get(normUser) ?? 0;
  if (nowFn() < cooldownUntil) {
    return cachedServerBackupByUser.get(normUser)?.backup ?? null;
  }

  const existingInFlight = inFlightBackupFetchByUser.get(normUser);
  if (existingInFlight) {
    return existingInFlight;
  }

  const promise = (async (): Promise<E2eeKeyBackupDto | null> => {
    try {
      const response = await fetchImpl('/api/v1/e2ee/backup', {
        method: 'GET',
      });
      if (!response.ok) {
        if (response.status === 429 || (response.status >= 400 && response.status < 500)) {
          const waitMs = await parseCooldownMsFromErrorResponse(response);
          backupReadCooldownUntilByUser.set(normUser, nowFn() + waitMs);
        }
        return cachedServerBackupByUser.get(normUser)?.backup ?? null;
      }

      const data = (await response.json()) as { readonly backup?: E2eeKeyBackupDto | null };
      const backup = data.backup ?? null;
      cachedServerBackupByUser.set(normUser, { fetched: true, backup });
      backupReadCooldownUntilByUser.delete(normUser);
      return backup;
    } catch {
      return cachedServerBackupByUser.get(normUser)?.backup ?? null;
    } finally {
      inFlightBackupFetchByUser.delete(normUser);
    }
  })();

  inFlightBackupFetchByUser.set(normUser, promise);
  return promise;
}

export function setCachedServerKeyBackupInSession(
  userPublicId: string,
  backup: E2eeKeyBackupDto | null,
): void {
  const normUser = normalizeUserKey(userPublicId);
  if (!normUser) {
    return;
  }
  cachedServerBackupByUser.set(normUser, { fetched: true, backup });
}

/**
 * Reset all E2EE bootstrap singletons, backup caches, cooldown timers,
 * and `tomato_e2ee_reg:*` entries in `sessionStorage` on user logout.
 */
export function clearE2eeClientBootstrapState(): void {
  clearInMemoryKeystore();
  clearCachedE2eeCryptoHelpers();
  inFlightBootstrapByUser.clear();
  registeredFingerprintByUser.clear();
  deviceRegisterCooldownUntilByUser.clear();
  inFlightBackupFetchByUser.clear();
  cachedServerBackupByUser.clear();
  backupReadCooldownUntilByUser.clear();

  if (typeof globalThis.sessionStorage !== 'undefined') {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < globalThis.sessionStorage.length; i += 1) {
        const key = globalThis.sessionStorage.key(i);
        if (key && key.startsWith(SESSION_STORAGE_REG_PREFIX)) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        globalThis.sessionStorage.removeItem(key);
      }
    } catch {
      // Ignore if browser blocks sessionStorage access.
    }
  }
}
