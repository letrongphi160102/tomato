import 'server-only';

import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';

import { generateUuidV7 } from '@/core/crypto/id';
import { getDb, type Database, type DatabaseTransaction, type DbExecutor } from '@/core/db';
import {
  authIdentities,
  sessions,
  userHandleHistory,
  users,
  verificationTokens,
  type AuthIdentityRow,
  type SessionRow,
  type UserGender,
  type UserRow,
  type UserStatus,
  type VerificationTokenPurpose,
  type VerificationTokenRow,
} from '@/core/db/schema';

export interface IdentityWithUser {
  readonly user: UserRow;
  readonly identity: AuthIdentityRow;
}

export interface SessionWithUser {
  readonly session: SessionRow;
  readonly user: UserRow;
}

export interface CreatePendingUserParams {
  readonly userId: string;
  readonly publicId: string;
  readonly identityId: string;
  readonly emailNormalized: string;
  readonly username: string;
  readonly fullName: string;
  readonly gender: UserGender;
  readonly dateOfBirth: string;
  readonly passwordHash: string;
  readonly pepperVersion: number;
  readonly otpTokenHash: string;
  readonly otpExpiresAt: Date;
  readonly now: Date;
}

export type OverwritePendingUserOutcome =
  'overwritten' | 'not_pending' | 'not_expired' | 'not_found';

export interface OverwriteExpiredPendingUserParams {
  readonly userId: string;
  readonly identityId: string;
  readonly username: string;
  readonly fullName: string;
  readonly gender: UserGender;
  readonly dateOfBirth: string;
  readonly passwordHash: string;
  readonly pepperVersion: number;
  readonly otpTokenHash: string;
  readonly otpExpiresAt: Date;
  readonly expiryCutoff: Date;
  readonly now: Date;
}

export interface ReissueEmailVerifyTokenParams {
  readonly userId: string;
  readonly otpTokenHash: string;
  readonly otpExpiresAt: Date;
  readonly now: Date;
}

export interface ReissueVerificationTokenParams {
  readonly userId: string;
  readonly purpose: VerificationTokenPurpose;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly now: Date;
}

export interface UpdateIdentityPasswordHashParams {
  readonly identityId: string;
  readonly userId: string;
  readonly passwordHash: string;
  readonly pepperVersion: number;
  readonly expectedCurrentPasswordHash?: string;
  readonly now: Date;
}

export interface CreateSessionParams {
  readonly id: string;
  readonly publicId: string;
  readonly userId: string;
  readonly familyId: string;
  readonly refreshTokenHash: string;
  readonly deviceInfo: string;
  readonly ipAddress: string;
  readonly lastUsedAt: Date;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}

export interface RotateSessionInFamilyParams {
  readonly previousSessionId: string;
  readonly newSession: CreateSessionParams;
  readonly rotatedAt: Date;
}

export interface RevokeAllUserSessionsParams {
  readonly userId: string;
  readonly excludeSessionId?: string;
  readonly excludeFamilyId?: string;
  readonly revokedAt: Date;
  readonly reason: string;
}

export interface IncrementFailedLoginParams {
  readonly identityId: string;
  readonly userId: string;
  readonly lockThreshold: number;
  readonly now: Date;
}

export interface IncrementFailedLoginResult {
  readonly failedLoginAttempts: number;
  readonly lockedNow: boolean;
  readonly userStatus: UserStatus;
}

/**
 * Pure PostgreSQL data-access layer for the Auth & Session module
 * (strictly decoupled from business logic and HTTP/Next.js concerns).
 */
export class AuthRepository {
  private readonly getDefaultDb: () => Database;

  constructor(getDefaultDb: () => Database = () => getDb()) {
    this.getDefaultDb = getDefaultDb;
  }

  getDb(): Database {
    return this.getDefaultDb();
  }

  async findUserById(
    userId: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<UserRow | null> {
    const rows = await executor.select().from(users).where(eq(users.id, userId)).limit(1);
    return rows[0] ?? null;
  }

  async findUserByUsername(
    usernameNormalized: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<UserRow | null> {
    const rows = await executor
      .select()
      .from(users)
      .where(eq(users.username, usernameNormalized))
      .limit(1);
    return rows[0] ?? null;
  }

  async isHandleReservedByOtherUser(
    handleNormalized: string,
    excludeUserId: string | null,
    now: Date,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<boolean> {
    const conditions = [
      eq(userHandleHistory.oldHandleNormalized, handleNormalized),
      gt(userHandleHistory.reservedUntil, now),
    ];
    if (excludeUserId) {
      conditions.push(ne(userHandleHistory.userId, excludeUserId));
    }

    const rows = await executor
      .select({ id: userHandleHistory.id })
      .from(userHandleHistory)
      .where(and(...conditions))
      .limit(1);
    return rows.length > 0;
  }

  /**
   * Acquires a row lock on `users` within a DB transaction following the canonical lock order
   * (`users` -> `advisory(familyId)` -> `auth_identities`/`verification_tokens`/`sessions`)
   * to eliminate TOCTOU race conditions and deadlocks:
   * - `update`: serializes account state transitions, OTP issuance/verification, and `revokeAllUserSessions`.
   * - `share`: allows concurrent logins/refreshes across a user's devices while synchronizing strictly with `FOR UPDATE`.
   */
  async lockUserById(
    userId: string,
    tx: DatabaseTransaction,
    mode: 'update' | 'share' = 'update',
  ): Promise<UserRow | null> {
    const rows = await tx.select().from(users).where(eq(users.id, userId)).limit(1).for(mode);
    return rows[0] ?? null;
  }

  /**
   * Acquires a transaction-scoped advisory lock on `family_id` (64-bit SipHash) to strictly serialize
   * Refresh Token rotation, Reuse Detection, and session revocation within the same device chain,
   * preventing phantom inserts (e.g. RT3 surviving under `READ COMMITTED` isolation).
   */
  async acquireSessionFamilyLock(familyId: string, tx: DatabaseTransaction): Promise<void> {
    const lockKey = `tomato:session-family:${familyId}`;
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(CAST(${lockKey} AS text), CAST(0 AS bigint)))`,
    );
  }

  async findEmailIdentityWithUser(
    emailNormalized: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<IdentityWithUser | null> {
    const rows = await executor
      .select({
        user: users,
        identity: authIdentities,
      })
      .from(authIdentities)
      .innerJoin(users, eq(authIdentities.userId, users.id))
      .where(
        and(
          eq(authIdentities.provider, 'email_password'),
          eq(authIdentities.identifierNormalized, emailNormalized),
        ),
      )
      .limit(1);

    const match = rows[0];
    if (!match) {
      return null;
    }

    return {
      user: match.user,
      identity: match.identity,
    };
  }

  async findEmailIdentityByUserId(
    userId: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<AuthIdentityRow | null> {
    const rows = await executor
      .select()
      .from(authIdentities)
      .where(and(eq(authIdentities.userId, userId), eq(authIdentities.provider, 'email_password')))
      .limit(1);
    return rows[0] ?? null;
  }

  async createPendingUserWithIdentityAndOtp(
    params: CreatePendingUserParams,
    tx: DatabaseTransaction,
  ): Promise<void> {
    await tx.insert(users).values({
      id: params.userId,
      publicId: params.publicId,
      username: params.username,
      handle: params.username,
      handleNormalized: params.username,
      fullName: params.fullName,
      gender: params.gender,
      dateOfBirth: params.dateOfBirth,
      status: 'pending_verification',
      createdAt: params.now,
      updatedAt: params.now,
    });

    await tx.insert(authIdentities).values({
      id: params.identityId,
      userId: params.userId,
      provider: 'email_password',
      identifierNormalized: params.emailNormalized,
      passwordHash: params.passwordHash,
      pepperVersion: params.pepperVersion,
      createdAt: params.now,
      updatedAt: params.now,
    });

    await tx.insert(verificationTokens).values({
      id: generateUuidV7(),
      userId: params.userId,
      purpose: 'email_verify',
      tokenHash: params.otpTokenHash,
      attemptCount: 0,
      expiresAt: params.otpExpiresAt,
      createdAt: params.now,
    });
  }

  /**
   * Atomically overwrites an expired `pending_verification` account (>= 24h):
   * locks the `users` row `FOR UPDATE` before re-checking status and expiration
   * to prevent TOCTOU Account Takeover if the original owner verified into `active`
   * or another request already overwrote the record while Argon2id was hashing.
   */
  async overwriteExpiredPendingUserWithOtp(
    params: OverwriteExpiredPendingUserParams,
    tx: DatabaseTransaction,
  ): Promise<OverwritePendingUserOutcome> {
    const lockedUser = await this.lockUserById(params.userId, tx, 'update');
    if (!lockedUser) {
      return 'not_found';
    }
    if (lockedUser.status !== 'pending_verification') {
      return 'not_pending';
    }
    if (lockedUser.updatedAt.getTime() > params.expiryCutoff.getTime()) {
      return 'not_expired';
    }

    const updatedUsers = await tx
      .update(users)
      .set({
        username: params.username,
        handle: params.username,
        handleNormalized: params.username,
        fullName: params.fullName,
        gender: params.gender,
        dateOfBirth: params.dateOfBirth,
        updatedAt: params.now,
      })
      .where(and(eq(users.id, params.userId), eq(users.status, 'pending_verification')))
      .returning({ id: users.id });

    if (updatedUsers.length === 0) {
      return 'not_pending';
    }

    await tx
      .update(authIdentities)
      .set({
        passwordHash: params.passwordHash,
        pepperVersion: params.pepperVersion,
        verifiedAt: null,
        failedLoginAttempts: 0,
        updatedAt: params.now,
      })
      .where(
        and(eq(authIdentities.id, params.identityId), eq(authIdentities.userId, params.userId)),
      );

    await this.reissueEmailVerifyToken(
      {
        userId: params.userId,
        otpTokenHash: params.otpTokenHash,
        otpExpiresAt: params.otpExpiresAt,
        now: params.now,
      },
      tx,
    );

    return 'overwritten';
  }

  /**
   * Invalidates all unconsumed tokens/OTPs for the same `purpose` and inserts a new record
   * within a single transaction so at most one active token exists per purpose at any time.
   */
  async reissueVerificationToken(
    params: ReissueVerificationTokenParams,
    tx: DatabaseTransaction,
  ): Promise<void> {
    await tx
      .update(verificationTokens)
      .set({ consumedAt: params.now })
      .where(
        and(
          eq(verificationTokens.userId, params.userId),
          eq(verificationTokens.purpose, params.purpose),
          isNull(verificationTokens.consumedAt),
        ),
      );

    await tx.insert(verificationTokens).values({
      id: generateUuidV7(),
      userId: params.userId,
      purpose: params.purpose,
      tokenHash: params.tokenHash,
      attemptCount: 0,
      expiresAt: params.expiresAt,
      createdAt: params.now,
    });
  }

  /**
   * Invalidates all previously unconsumed email-verification OTPs before inserting a new one
   * within the same transaction so at most one active OTP exists at any time.
   */
  async reissueEmailVerifyToken(
    params: ReissueEmailVerifyTokenParams,
    tx: DatabaseTransaction,
  ): Promise<void> {
    await this.reissueVerificationToken(
      {
        userId: params.userId,
        purpose: 'email_verify',
        tokenHash: params.otpTokenHash,
        expiresAt: params.otpExpiresAt,
        now: params.now,
      },
      tx,
    );
  }

  /**
   * Performs an unlocked read of the latest unconsumed OTP by `purpose` as a lightweight pre-check
   * before running CPU-intensive Argon2id; authoritative validation still runs `FOR UPDATE` inside a transaction.
   */
  async findLatestUnconsumedTokenByPurpose(
    userId: string,
    purpose: VerificationTokenPurpose,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<VerificationTokenRow | null> {
    const rows = await executor
      .select()
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.userId, userId),
          eq(verificationTokens.purpose, purpose),
          isNull(verificationTokens.consumedAt),
        ),
      )
      .orderBy(desc(verificationTokens.createdAt))
      .limit(1);

    return rows[0] ?? null;
  }

  /**
   * Locks the latest unconsumed OTP row `FOR UPDATE` by `purpose`
   * to prevent concurrent failed OTP attempts from racing past the 5-attempt threshold.
   */
  async lockLatestUnconsumedTokenByPurpose(
    userId: string,
    purpose: VerificationTokenPurpose,
    tx: DatabaseTransaction,
  ): Promise<VerificationTokenRow | null> {
    const rows = await tx
      .select()
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.userId, userId),
          eq(verificationTokens.purpose, purpose),
          isNull(verificationTokens.consumedAt),
        ),
      )
      .orderBy(desc(verificationTokens.createdAt))
      .limit(1)
      .for('update');

    return rows[0] ?? null;
  }

  /**
   * Locks the latest active `email_verify` OTP row `FOR UPDATE` to prevent
   * concurrent failed OTP attempts from racing past the 5-attempt threshold.
   */
  async lockLatestUnconsumedEmailVerifyToken(
    userId: string,
    tx: DatabaseTransaction,
  ): Promise<VerificationTokenRow | null> {
    return this.lockLatestUnconsumedTokenByPurpose(userId, 'email_verify', tx);
  }

  async findVerificationTokenByHash(
    purpose: VerificationTokenPurpose,
    tokenHash: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<VerificationTokenRow | null> {
    const rows = await executor
      .select()
      .from(verificationTokens)
      .where(
        and(eq(verificationTokens.purpose, purpose), eq(verificationTokens.tokenHash, tokenHash)),
      )
      .orderBy(desc(verificationTokens.createdAt))
      .limit(1);
    return rows[0] ?? null;
  }

  /**
   * Performs an unlocked lookup of a token/ticket matching `(user_id, purpose, token_hash)`
   * as a lightweight pre-check before spending CPU on Argon2id in Step 2 of password change.
   */
  async findVerificationTokenByHashForUser(
    userId: string,
    purpose: VerificationTokenPurpose,
    tokenHash: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<VerificationTokenRow | null> {
    const rows = await executor
      .select()
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.userId, userId),
          eq(verificationTokens.purpose, purpose),
          eq(verificationTokens.tokenHash, tokenHash),
        ),
      )
      .orderBy(desc(verificationTokens.createdAt))
      .limit(1);
    return rows[0] ?? null;
  }

  /**
   * Locks the `verification_tokens` row `FOR UPDATE` by `(user_id, purpose, token_hash)`
   * AFTER locking `users FOR UPDATE` to prevent concurrent replay of a password-change ticket.
   */
  async lockVerificationTokenByHashForUser(
    userId: string,
    purpose: VerificationTokenPurpose,
    tokenHash: string,
    tx: DatabaseTransaction,
  ): Promise<VerificationTokenRow | null> {
    const rows = await tx
      .select()
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.userId, userId),
          eq(verificationTokens.purpose, purpose),
          eq(verificationTokens.tokenHash, tokenHash),
        ),
      )
      .orderBy(desc(verificationTokens.createdAt))
      .limit(1)
      .for('update');
    return rows[0] ?? null;
  }

  /**
   * Locks the `verification_tokens` row `FOR UPDATE` AFTER locking `users FOR UPDATE`
   * to preserve canonical lock ordering, prevent deadlocks, and block concurrent replay of a password-reset token.
   */
  async lockVerificationTokenById(
    tokenId: string,
    userId: string,
    tx: DatabaseTransaction,
  ): Promise<VerificationTokenRow | null> {
    const rows = await tx
      .select()
      .from(verificationTokens)
      .where(and(eq(verificationTokens.id, tokenId), eq(verificationTokens.userId, userId)))
      .limit(1)
      .for('update');
    return rows[0] ?? null;
  }

  async consumeAllUnconsumedTokensByPurpose(
    userId: string,
    purpose: VerificationTokenPurpose,
    consumedAt: Date,
    tx: DatabaseTransaction,
  ): Promise<void> {
    await tx
      .update(verificationTokens)
      .set({ consumedAt })
      .where(
        and(
          eq(verificationTokens.userId, userId),
          eq(verificationTokens.purpose, purpose),
          isNull(verificationTokens.consumedAt),
        ),
      );
  }

  /**
   * Unlocks an account from `locked` back to `active` upon a successful password reset.
   * Matches `status = 'locked'` strictly so `suspended` or `deleted` accounts are never inadvertently unlocked.
   */
  async unlockLockedUser(userId: string, now: Date, tx: DatabaseTransaction): Promise<boolean> {
    const rows = await tx
      .update(users)
      .set({
        status: 'active',
        updatedAt: now,
      })
      .where(and(eq(users.id, userId), eq(users.status, 'locked')))
      .returning({ id: users.id });
    return rows.length > 0;
  }

  async updateVerificationTokenAttempt(
    tokenId: string,
    userId: string,
    attemptCount: number,
    consumedAt: Date | null,
    tx: DatabaseTransaction,
  ): Promise<void> {
    await tx
      .update(verificationTokens)
      .set({
        attemptCount,
        consumedAt,
      })
      .where(and(eq(verificationTokens.id, tokenId), eq(verificationTokens.userId, userId)));
  }

  async consumeVerificationToken(
    tokenId: string,
    userId: string,
    consumedAt: Date,
    tx: DatabaseTransaction,
  ): Promise<void> {
    await tx
      .update(verificationTokens)
      .set({ consumedAt })
      .where(and(eq(verificationTokens.id, tokenId), eq(verificationTokens.userId, userId)));
  }

  async activateUserAndConsumeEmailVerifyTokens(
    userId: string,
    identityId: string,
    now: Date,
    tx: DatabaseTransaction,
  ): Promise<boolean> {
    const updatedUsers = await tx
      .update(users)
      .set({
        status: 'active',
        updatedAt: now,
      })
      .where(and(eq(users.id, userId), eq(users.status, 'pending_verification')))
      .returning({ id: users.id });

    if (updatedUsers.length === 0) {
      return false;
    }

    await tx
      .update(authIdentities)
      .set({
        verifiedAt: now,
        updatedAt: now,
      })
      .where(and(eq(authIdentities.id, identityId), eq(authIdentities.userId, userId)));

    await tx
      .update(verificationTokens)
      .set({ consumedAt: now })
      .where(
        and(
          eq(verificationTokens.userId, userId),
          eq(verificationTokens.purpose, 'email_verify'),
          isNull(verificationTokens.consumedAt),
        ),
      );

    return true;
  }

  async updateIdentityPasswordHash(
    params: UpdateIdentityPasswordHashParams,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<boolean> {
    const conditions = [
      eq(authIdentities.id, params.identityId),
      eq(authIdentities.userId, params.userId),
    ];
    if (params.expectedCurrentPasswordHash !== undefined) {
      conditions.push(eq(authIdentities.passwordHash, params.expectedCurrentPasswordHash));
    }

    const updated = await executor
      .update(authIdentities)
      .set({
        passwordHash: params.passwordHash,
        pepperVersion: params.pepperVersion,
        updatedAt: params.now,
      })
      .where(and(...conditions))
      .returning({ id: authIdentities.id });

    return updated.length > 0;
  }

  async resetFailedLoginAttempts(
    identityId: string,
    userId: string,
    now: Date,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<void> {
    await executor
      .update(authIdentities)
      .set({
        failedLoginAttempts: 0,
        updatedAt: now,
      })
      .where(and(eq(authIdentities.id, identityId), eq(authIdentities.userId, userId)));
  }

  /**
   * Atomically increments `auth_identities.failed_login_attempts` inside a DB transaction holding `users FOR UPDATE`
   * to prevent race conditions across concurrent failed login attempts from multiple IPs (Section 4.2):
   * - Transitions `active -> locked` exactly once upon reaching `>= lockThreshold`.
   * - Never overwrites `pending_verification`, `suspended`, or `deleted` states to `locked`.
   */
  async incrementFailedLoginAttemptsAndMaybeLock(
    params: IncrementFailedLoginParams,
    tx: DatabaseTransaction,
  ): Promise<IncrementFailedLoginResult | null> {
    const lockedUser = await this.lockUserById(params.userId, tx, 'update');
    if (!lockedUser) {
      return null;
    }

    if (lockedUser.status !== 'active') {
      const identity = await this.findEmailIdentityByUserId(lockedUser.id, tx);
      return {
        failedLoginAttempts: identity?.failedLoginAttempts ?? 0,
        lockedNow: false,
        userStatus: lockedUser.status,
      };
    }

    const updatedIdentities = await tx
      .update(authIdentities)
      .set({
        failedLoginAttempts: sql`${authIdentities.failedLoginAttempts} + 1`,
        updatedAt: params.now,
      })
      .where(
        and(eq(authIdentities.id, params.identityId), eq(authIdentities.userId, params.userId)),
      )
      .returning({ failedLoginAttempts: authIdentities.failedLoginAttempts });

    const nextAttempts = updatedIdentities[0]?.failedLoginAttempts;
    if (nextAttempts === undefined) {
      return null;
    }

    let lockedNow = false;
    let nextStatus: UserStatus = lockedUser.status;
    if (nextAttempts >= params.lockThreshold) {
      const lockedRows = await tx
        .update(users)
        .set({
          status: 'locked',
          updatedAt: params.now,
        })
        .where(and(eq(users.id, params.userId), eq(users.status, 'active')))
        .returning({ id: users.id });

      if (lockedRows.length > 0) {
        lockedNow = true;
        nextStatus = 'locked';
      }
    }

    return {
      failedLoginAttempts: nextAttempts,
      lockedNow,
      userStatus: nextStatus,
    };
  }

  async createSession(
    params: CreateSessionParams,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<SessionRow> {
    const rows = await executor
      .insert(sessions)
      .values({
        id: params.id,
        publicId: params.publicId,
        userId: params.userId,
        familyId: params.familyId,
        refreshTokenHash: params.refreshTokenHash,
        deviceInfo: params.deviceInfo,
        ipAddress: params.ipAddress,
        lastUsedAt: params.lastUsedAt,
        expiresAt: params.expiresAt,
        createdAt: params.createdAt,
      })
      .returning();

    const created = rows[0];
    if (!created) {
      throw new Error('Không thể tạo bản ghi phiên đăng nhập mới');
    }
    return created;
  }

  async findSessionWithUserByPublicId(
    sessionPublicId: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<SessionWithUser | null> {
    const rows = await executor
      .select({
        session: sessions,
        user: users,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(eq(sessions.publicId, sessionPublicId))
      .limit(1);

    const match = rows[0];
    if (!match) {
      return null;
    }

    return {
      session: match.session,
      user: match.user,
    };
  }

  /**
   * Queries a session scoped to its owner `user_id` directly in SQL (defense-in-depth against IDOR).
   */
  async findSessionByPublicIdForUser(
    sessionPublicId: string,
    userId: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<SessionRow | null> {
    const rows = await executor
      .select()
      .from(sessions)
      .where(and(eq(sessions.publicId, sessionPublicId), eq(sessions.userId, userId)))
      .limit(1);
    return rows[0] ?? null;
  }

  async findSessionByRefreshTokenHash(
    refreshTokenHash: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<SessionRow | null> {
    const rows = await executor
      .select()
      .from(sessions)
      .where(eq(sessions.refreshTokenHash, refreshTokenHash))
      .limit(1);
    return rows[0] ?? null;
  }

  /**
   * Acquires multi-layered synchronization locks inside a DB transaction following canonical lock order
   * (`users FOR SHARE` -> `pg_advisory_xact_lock(familyId)` -> `sessions FOR UPDATE`) to eliminate:
   * 1. Race conditions when two `/refresh` requests submit the same Refresh Token concurrently.
   * 2. Phantom inserts (RT3 surviving) when `RT1` Reuse Detection runs concurrently with `RT2 -> RT3` rotation.
   * 3. Race conditions between `/refresh` inserting a new RT and `revokeAllUserSessions` (`users FOR UPDATE`).
   */
  async lockSessionByRefreshTokenHash(
    refreshTokenHash: string,
    tx: DatabaseTransaction,
  ): Promise<SessionRow | null> {
    const metaRows = await tx
      .select({
        userId: sessions.userId,
        familyId: sessions.familyId,
      })
      .from(sessions)
      .where(eq(sessions.refreshTokenHash, refreshTokenHash))
      .limit(1);

    const meta = metaRows[0];
    if (!meta) {
      return null;
    }

    await this.lockUserById(meta.userId, tx, 'share');
    await this.acquireSessionFamilyLock(meta.familyId, tx);

    const rows = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.refreshTokenHash, refreshTokenHash))
      .limit(1)
      .for('update');
    return rows[0] ?? null;
  }

  /**
   * Rotates a Refresh Token using the Append-Only Rotated Rows model (Option 1A):
   * marks the previous row as rotated (`token_rotated`) while retaining the RT1 hash in the table
   * for Reuse Detection, and inserts the new RT2 row under the same `family_id`.
   */
  async rotateSessionInFamily(
    params: RotateSessionInFamilyParams,
    tx: DatabaseTransaction,
  ): Promise<SessionRow | null> {
    const rotated = await tx
      .update(sessions)
      .set({
        revokedAt: params.rotatedAt,
        revokeReason: 'token_rotated',
      })
      .where(
        and(
          eq(sessions.id, params.previousSessionId),
          eq(sessions.userId, params.newSession.userId),
          isNull(sessions.revokedAt),
        ),
      )
      .returning({ id: sessions.id });

    if (rotated.length === 0) {
      return null;
    }

    return this.createSession(params.newSession, tx);
  }

  /**
   * Atomically revokes ALL unrevoked sessions matching `(family_id, user_id)` (Reuse Detection).
   * Updates only `revoked_at IS NULL` rows to preserve the `token_rotated` audit trail of earlier rotations.
   */
  async revokeSessionFamily(
    familyId: string,
    userId: string,
    revokedAt: Date,
    reason: string,
    tx: DatabaseTransaction,
  ): Promise<readonly string[]> {
    const rows = await tx
      .update(sessions)
      .set({
        revokedAt,
        revokeReason: reason,
      })
      .where(
        and(
          eq(sessions.familyId, familyId),
          eq(sessions.userId, userId),
          isNull(sessions.revokedAt),
        ),
      )
      .returning({ id: sessions.id });

    return rows.map((row) => row.id);
  }

  async revokeSessionById(
    sessionId: string,
    userId: string,
    revokedAt: Date,
    reason: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<boolean> {
    const rows = await executor
      .update(sessions)
      .set({
        revokedAt,
        revokeReason: reason,
      })
      .where(
        and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)),
      )
      .returning({ id: sessions.id });

    return rows.length > 0;
  }

  async listActiveSessionsByUserId(
    userId: string,
    now: Date,
    idleCutoff: Date,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<SessionRow[]> {
    return executor
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
          gt(sessions.lastUsedAt, idleCutoff),
        ),
      )
      .orderBy(desc(sessions.lastUsedAt), desc(sessions.createdAt));
  }

  /**
   * Updates `last_used_at` for an active session
   * (throttled to once every 5 minutes in `authenticateAccessToken` for accurate Online presence tracking).
   */
  async touchSessionLastUsedAt(
    sessionId: string,
    userId: string,
    now: Date,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<void> {
    await executor
      .update(sessions)
      .set({ lastUsedAt: now })
      .where(
        and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)),
      );
  }

  /**
   * Fetches the user's active devices and recent login history, strictly grouped by `family_id`:
   * - Returns only the single latest representative row per Refresh Token rotation chain (`family_id`),
   *   excluding intermediate `revoke_reason = 'token_rotated'` rows.
   * - Filters `revoke_reason IS DISTINCT FROM 'password_changed_rotated'` in the outer query to avoid
   *   spurious history entries when the current device rotates into a new `family_id` on password change.
   */
  async listLatestSessionsPerFamilyByUserId(
    userId: string,
    limit: number,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<SessionRow[]> {
    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
    const result = await executor.execute(sql`
      SELECT
        id,
        public_id,
        user_id,
        family_id,
        refresh_token_hash,
        device_info,
        ip_address,
        last_used_at,
        expires_at,
        revoked_at,
        revoke_reason,
        created_at
      FROM (
        SELECT DISTINCT ON (family_id)
          id,
          public_id,
          user_id,
          family_id,
          refresh_token_hash,
          device_info,
          ip_address,
          last_used_at,
          expires_at,
          revoked_at,
          revoke_reason,
          created_at
        FROM sessions
        WHERE user_id = ${userId}::uuid
        ORDER BY
          family_id,
          (revoked_at IS NULL) DESC,
          last_used_at DESC,
          id DESC
      ) AS latest_per_family
      WHERE revoke_reason IS DISTINCT FROM 'password_changed_rotated'
      ORDER BY last_used_at DESC, id DESC
      LIMIT ${safeLimit}
    `);

    const rawRows = (
      result as unknown as {
        readonly rows: ReadonlyArray<{
          readonly id: string;
          readonly public_id: string;
          readonly user_id: string;
          readonly family_id: string;
          readonly refresh_token_hash: string;
          readonly device_info: string | null;
          readonly ip_address: string;
          readonly last_used_at: Date | string;
          readonly expires_at: Date | string;
          readonly revoked_at: Date | string | null;
          readonly revoke_reason: string | null;
          readonly created_at: Date | string;
        }>;
      }
    ).rows;

    return rawRows.map((row) => ({
      id: row.id,
      publicId: row.public_id,
      userId: row.user_id,
      familyId: row.family_id,
      refreshTokenHash: row.refresh_token_hash,
      deviceInfo: row.device_info,
      ipAddress: row.ip_address,
      lastUsedAt: row.last_used_at instanceof Date ? row.last_used_at : new Date(row.last_used_at),
      expiresAt: row.expires_at instanceof Date ? row.expires_at : new Date(row.expires_at),
      revokedAt:
        row.revoked_at === null
          ? null
          : row.revoked_at instanceof Date
            ? row.revoked_at
            : new Date(row.revoked_at),
      revokeReason: row.revoke_reason,
      createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    }));
  }

  async revokeAllUserSessions(
    params: RevokeAllUserSessionsParams,
    tx: DatabaseTransaction,
  ): Promise<number> {
    // Requires `tx: DatabaseTransaction` so the `users FOR UPDATE` lock is held until the update
    // commits, strictly synchronizing with concurrent `/refresh` transactions (`users FOR SHARE`).
    await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, params.userId))
      .limit(1)
      .for('update');

    const conditions = [eq(sessions.userId, params.userId), isNull(sessions.revokedAt)];
    if (params.excludeSessionId) {
      conditions.push(ne(sessions.id, params.excludeSessionId));
    }
    if (params.excludeFamilyId) {
      conditions.push(ne(sessions.familyId, params.excludeFamilyId));
    }

    const rows = await tx
      .update(sessions)
      .set({
        revokedAt: params.revokedAt,
        revokeReason: params.reason,
      })
      .where(and(...conditions))
      .returning({ id: sessions.id });

    return rows.length;
  }
}
