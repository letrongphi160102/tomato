const CINEMA_ROOM_PATH_REGEX =
  /\/cinema\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:\?code=([A-HJ-NP-Z2-9]{6}))?/i;

export interface ParsedCinemaInvite {
  readonly roomPublicId: string;
  readonly inviteCode: string | null;
  readonly href: string;
}

export function buildCinemaInvitePath(roomPublicId: string, inviteCode?: string | null): string {
  const cleanId = roomPublicId.trim().toLowerCase();
  const cleanCode = inviteCode ? inviteCode.trim().toUpperCase() : '';
  return cleanCode
    ? `/cinema/${cleanId}?code=${encodeURIComponent(cleanCode)}`
    : `/cinema/${cleanId}`;
}

export function buildCinemaInviteShareUrl(
  origin: string,
  roomPublicId: string,
  inviteCode: string,
): string {
  const safeOrigin = origin.replace(/\/+$/, '');
  return `${safeOrigin}${buildCinemaInvitePath(roomPublicId, inviteCode)}`;
}

/**
 * Detects a safe internal TOMATO Cinema invite link inside decrypted DM plaintext.
 * Strictly validates same-origin (or relative `/cinema/...`) + UUIDv4 roomPublicId + optional 6-char code.
 */
export function extractCinemaInviteFromMessage(
  plaintext: string,
  currentOrigin?: string,
): ParsedCinemaInvite | null {
  if (!plaintext) {
    return null;
  }

  // Match either an absolute http(s) URL or a relative /cinema/... path
  const urlMatch = plaintext.match(/https?:\/\/[^\s]+|\/cinema\/[^\s]+/i);
  if (!urlMatch) {
    return null;
  }

  const candidate = urlMatch[0];
  if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
    try {
      const parsedUrl = new URL(candidate);
      if (currentOrigin) {
        const expected = new URL(currentOrigin);
        if (parsedUrl.origin !== expected.origin) {
          return null;
        }
      }
      const pathAndSearch = `${parsedUrl.pathname}${parsedUrl.search}`;
      const match = pathAndSearch.match(CINEMA_ROOM_PATH_REGEX);
      if (!match) {
        return null;
      }
      const roomPublicId = match[1]!.toLowerCase();
      const inviteCode = match[2] ? match[2].toUpperCase() : null;
      return {
        roomPublicId,
        inviteCode,
        href: buildCinemaInvitePath(roomPublicId, inviteCode),
      };
    } catch {
      return null;
    }
  }

  const match = candidate.match(CINEMA_ROOM_PATH_REGEX);
  if (!match) {
    return null;
  }
  const roomPublicId = match[1]!.toLowerCase();
  const inviteCode = match[2] ? match[2].toUpperCase() : null;
  return {
    roomPublicId,
    inviteCode,
    href: buildCinemaInvitePath(roomPublicId, inviteCode),
  };
}
