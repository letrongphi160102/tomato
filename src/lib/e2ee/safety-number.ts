import { getWebCrypto, utf8ToBytes } from '@/lib/e2ee/utils';

export interface SafetyNumberParticipantInput {
  readonly userPublicId: string;
  readonly keyFingerprints: readonly string[];
}

export interface SafetyNumberResult {
  /** 60-digit string formatted as 12 groups of 5 digits (e.g., `48291 03948 ...`). */
  readonly formatted: string;
  /** Array of 12 five-digit groups for rendering as a 3x4 or 4x3 grid in the Chat Info panel. */
  readonly groups: readonly string[];
}

function normalizeParticipant(input: SafetyNumberParticipantInput): string {
  const userId = input.userPublicId.trim().toLowerCase();
  const sortedFingerprints = Array.from(
    new Set(input.keyFingerprints.map((fp) => fp.trim().toLowerCase()).filter(Boolean)),
  ).sort();
  return `${userId}:${sortedFingerprints.join(',')}`;
}

/**
 * Compute a symmetric 60-digit Safety Number between two participants:
 * - Order-independent regardless of `(participantA, participantB)` vs `(participantB, participantA)`.
 * - Used for out-of-band verification in the Chat Info panel.
 */
export async function computeConversationSafetyNumber(
  participantA: SafetyNumberParticipantInput,
  participantB: SafetyNumberParticipantInput,
): Promise<SafetyNumberResult> {
  const normA = normalizeParticipant(participantA);
  const normB = normalizeParticipant(participantB);
  const ordered = [normA, normB].sort();

  const subtle = getWebCrypto().subtle;
  let digestBytes: Uint8Array<ArrayBuffer> = utf8ToBytes(
    `TOMATO-SAFETY-NUMBER-V1|${ordered[0]}|${ordered[1]}`,
  );

  // Run 64 rounds of iterative SHA-256 hashing to diffuse entropy evenly across all 12 five-digit groups.
  for (let i = 0; i < 64; i += 1) {
    const hashBuf = await subtle.digest('SHA-256', digestBytes);
    digestBytes = new Uint8Array(hashBuf);
  }

  const groups: string[] = [];
  // Derive 12 five-digit groups (60 digits) from the first 24 digest bytes (each group combines 2 bytes plus 1 mixed byte).
  for (let groupIdx = 0; groupIdx < 12; groupIdx += 1) {
    const offset = (groupIdx * 2) % (digestBytes.byteLength - 4);
    const value =
      ((digestBytes[offset]! << 24) >>> 0) +
      ((digestBytes[offset + 1]! << 16) >>> 0) +
      ((digestBytes[offset + 2]! << 8) >>> 0) +
      (digestBytes[offset + 3]! >>> 0) +
      groupIdx * 10007;
    const fiveDigits = (value % 100_000).toString(10).padStart(5, '0');
    groups.push(fiveDigits);
  }

  return {
    formatted: groups.join(' '),
    groups,
  };
}
