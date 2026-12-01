const STORAGE_KEY = 'tomato:pending-email-verification';
const PENDING_HINT_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface PendingVerificationHint {
  readonly email: string;
  /** Timestamp (ms) when temporary state was saved, used to enforce the 30-minute client verification TTL. */
  readonly savedAt: number;
  /** Timestamp (ms) of the most recent OTP send for the 60s cooldown; set to `0` when redirected from `/login` without a fresh send. */
  readonly sentAt: number;
  readonly notice?: string;
}

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined = undefined;
let cachedHint: PendingVerificationHint | null = null;

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Temporarily store the email and OTP send timestamp in client `sessionStorage` to avoid exposing the email in the URL/Referer
 * when navigating `/register` -> `/verify-email`. Never store passwords, OTPs, or tokens.
 */
export function savePendingVerificationHint(hint: PendingVerificationHint): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const serialized = JSON.stringify(hint);
    window.sessionStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedHint = hint;
    notifyListeners();
  } catch {
    // Ignore if the browser blocks storage in strict private browsing mode.
  }
}

export function loadPendingVerificationHint(): PendingVerificationHint | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedHint;
    }
    if (!raw) {
      cachedRaw = null;
      cachedHint = null;
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<PendingVerificationHint>;
    const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : parsed.sentAt;
    if (
      typeof parsed.email !== 'string' ||
      typeof parsed.sentAt !== 'number' ||
      typeof savedAt !== 'number' ||
      Date.now() - savedAt > PENDING_HINT_TTL_MS
    ) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      cachedRaw = null;
      cachedHint = null;
      return null;
    }
    cachedRaw = raw;
    cachedHint = {
      email: parsed.email,
      savedAt,
      sentAt: parsed.sentAt,
      notice: typeof parsed.notice === 'string' ? parsed.notice : undefined,
    };
    return cachedHint;
  } catch {
    return null;
  }
}

export function subscribePendingVerificationHint(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearPendingVerificationHint(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
    cachedRaw = null;
    cachedHint = null;
    notifyListeners();
  } catch {
    // Ignore storage errors.
  }
}
