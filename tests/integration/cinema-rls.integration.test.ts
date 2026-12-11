import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { OfflineVideoMetadataProvider } from '@/core/cinema/offline-metadata-adapter';
import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import { closeDatabasePool, getDb } from '@/core/db';
import {
  blocks,
  cinemaChatMessages,
  cinemaQueueItems,
  cinemaRoomMembers,
  cinemaRooms,
  follows,
  users,
} from '@/core/db/schema';
import { InMemoryRealtimeAdapter } from '@/core/realtime/in-memory-adapter';
import type { RateLimiter } from '@/core/redis';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { CinemaRepository, CinemaService } from '@/modules/cinema';

const HAS_DATABASE_URL = Boolean(process.env.DATABASE_URL?.trim());

function createAllowAllRateLimiter(): RateLimiter {
  return {
    consume: async () => ({
      allowed: true,
      limit: 1000,
      remaining: 999,
      resetAt: Date.now() + 60_000,
      retryAfterSeconds: 0,
    }),
  } as unknown as RateLimiter;
}

describe.skipIf(!HAS_DATABASE_URL)('Cinema PostgreSQL RLS & Migration 0016 Integration', () => {
  const createdUserIds: string[] = [];

  async function seedUser(suffix: string): Promise<{
    readonly id: string;
    readonly publicId: string;
    readonly principal: AuthenticatedPrincipal;
  }> {
    const db = getDb();
    const id = generateUuidV7();
    const publicId = generatePublicId();
    const handle = `cinema_${suffix}_${publicId.slice(0, 8)}`;

    await db.insert(users).values({
      id,
      publicId,
      username: handle,
      handle,
      handleNormalized: handle.toLowerCase(),
      fullName: `Cinema ${suffix}`,
      gender: 'other',
      dateOfBirth: '1998-01-01',
      status: 'active',
    });
    createdUserIds.push(id);

    const principal = {
      session: { id: generateUuidV7(), publicId: generatePublicId() },
      user: {
        id,
        publicId,
        username: handle,
        handle,
        handleNormalized: handle.toLowerCase(),
        fullName: `Cinema ${suffix}`,
        status: 'active',
      },
    } as unknown as AuthenticatedPrincipal;

    return { id, publicId, principal };
  }

  async function makeMutual(aId: string, bId: string): Promise<void> {
    const db = getDb();
    await db.insert(follows).values([
      { id: generateUuidV7(), followerId: aId, followeeId: bId, status: 'following' },
      { id: generateUuidV7(), followerId: bId, followeeId: aId, status: 'following' },
    ]);
  }

  async function ensureCinemaRlsVerifyRole(): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(727016)`);
      await tx.execute(sql`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tomato_rls_verify_role') THEN
            CREATE ROLE tomato_rls_verify_role NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
          END IF;
        END
        $$;
      `);
      await tx.execute(sql`GRANT USAGE ON SCHEMA public TO tomato_rls_verify_role`);
      await tx.execute(
        sql`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "cinema_rooms", "cinema_room_members", "cinema_queue_items", "cinema_chat_messages" TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."app_current_user_id"() TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."app_has_block_between"(uuid, uuid) TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."app_are_mutual_followers"(uuid, uuid) TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."app_is_cinema_room_owner"(uuid) TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."app_is_cinema_room_member"(uuid) TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."app_can_access_cinema_room"(uuid) TO tomato_rls_verify_role`,
      );
    });
  }

  async function queryAsNoBypassRls<T>(
    actorUserId: string | null,
    fn: (tx: Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0]) => Promise<T>,
  ): Promise<T> {
    const db = getDb();
    return db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ROLE tomato_rls_verify_role`);
      await tx.execute(sql`SELECT set_config('app.current_user_id', ${actorUserId ?? ''}, true)`);
      return fn(tx);
    });
  }

  beforeEach(async () => {
    if (createdUserIds.length > 0) {
      const db = getDb();
      await db.delete(users).where(inArray(users.id, createdUserIds));
      createdUserIds.length = 0;
    }
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      const db = getDb();
      await db.delete(users).where(inArray(users.id, createdUserIds));
      createdUserIds.length = 0;
    }
    await closeDatabasePool();
  });

  it('enforces 1-active-room partial unique index, NOBYPASSRLS isolation, deferred queue reorder, kick ban, live block eviction, and cleanup', async () => {
    await ensureCinemaRlsVerifyRole();

    const db = getDb();
    const realtime = new InMemoryRealtimeAdapter({ isolated: true });
    const service = new CinemaService({
      repository: new CinemaRepository(db),
      realtimeProvider: realtime,
      rateLimiter: createAllowAllRateLimiter(),
      metadataProvider: new OfflineVideoMetadataProvider(),
    });

    const owner = await seedUser('owner');
    const friend = await seedUser('friend');
    const stranger = await seedUser('stranger');
    await makeMutual(owner.id, friend.id);

    // 1. Owner creates room with initial YouTube video
    const created = await service.createRoom(owner.principal, {
      title: 'RLS Screening Room',
      visibility: 'mutual_friends',
      initialYoutubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
    });

    // 2. Partial unique index enforces max 1 active room per owner
    await expect(
      service.createRoom(owner.principal, { title: 'Duplicate Room' }),
    ).rejects.toMatchObject({ status: 409, code: 'CINEMA_ACTIVE_ROOM_EXISTS' });

    // 3. Direct PostgreSQL 16 NOBYPASSRLS checks:
    //    - Unset user sees 0 rows across cinema tables
    const unsetRooms = await queryAsNoBypassRls(null, (tx) =>
      tx.select().from(cinemaRooms).where(eq(cinemaRooms.publicId, created.room.public_id)),
    );
    expect(unsetRooms).toHaveLength(0);

    //    - Stranger sees 0 rows on cinema_rooms, members, queue
    const strangerRooms = await queryAsNoBypassRls(stranger.id, (tx) =>
      tx.select().from(cinemaRooms).where(eq(cinemaRooms.publicId, created.room.public_id)),
    );
    expect(strangerRooms).toHaveLength(0);

    const strangerQueue = await queryAsNoBypassRls(stranger.id, (tx) =>
      tx.select().from(cinemaQueueItems),
    );
    expect(strangerQueue.filter((q) => q.sourceVideoId === 'dQw4w9WgXcQ')).toHaveLength(0);

    //    - Mutual friend CAN discover active mutual_friends room under NOBYPASSRLS
    const friendDiscoveredRooms = await queryAsNoBypassRls(friend.id, (tx) =>
      tx.select().from(cinemaRooms).where(eq(cinemaRooms.publicId, created.room.public_id)),
    );
    expect(friendDiscoveredRooms).toHaveLength(1);

    // 4. Friend joins, appends a 2nd video, owner reorders queue (tests DEFERRABLE INITIALLY DEFERRED unique constraint)
    await service.joinRoom(friend.principal, created.room.public_id, {});
    const secondItem = await service.addQueueItem(friend.principal, created.room.public_id, {
      youtubeUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    });
    const firstItemPublicId = created.queue[0]!.public_id;
    const reordered = await service.reorderQueue(owner.principal, created.room.public_id, {
      orderedItemPublicIds: [secondItem.item.public_id, firstItemPublicId],
    });
    expect(reordered.queue.map((q) => q.public_id)).toEqual([
      secondItem.item.public_id,
      firstItemPublicId,
    ]);

    // 4b. Removing the active video switches to the remaining item, and removing the last active
    //     video resets currentQueueItemPublicId to null + playbackState='idle' without FK errors.
    const afterFirstRemove = await service.removeQueueItem(
      owner.principal,
      created.room.public_id,
      firstItemPublicId,
    );
    expect(afterFirstRemove.room.currentQueueItemPublicId).toBe(secondItem.item.public_id);
    expect(afterFirstRemove.room.playbackState).toBe('paused');

    const afterLastRemove = await service.removeQueueItem(
      owner.principal,
      created.room.public_id,
      secondItem.item.public_id,
    );
    expect(afterLastRemove.room.currentQueueItemPublicId).toBeNull();
    expect(afterLastRemove.room.playbackState).toBe('idle');

    // 5. Friend sends chat + Danmaku and reads under NOBYPASSRLS; stranger still sees 0 chat rows
    await service.sendChatMessage(friend.principal, created.room.public_id, {
      body: 'Xin chào phòng chiếu!',
      flyAsDanmaku: true,
      danmakuColor: '#FFFFFF',
      danmakuPosition: 'scroll',
    });

    const friendChatRows = await queryAsNoBypassRls(friend.id, (tx) =>
      tx.select().from(cinemaChatMessages),
    );
    expect(friendChatRows.some((m) => m.body === 'Xin chào phòng chiếu!')).toBe(true);

    const strangerChatRows = await queryAsNoBypassRls(stranger.id, (tx) =>
      tx.select().from(cinemaChatMessages),
    );
    expect(strangerChatRows.some((m) => m.body === 'Xin chào phòng chiếu!')).toBe(false);

    // 6. Live block eviction via SQL helper + block row
    await db.transaction(async (tx) => {
      await tx.insert(blocks).values({
        id: generateUuidV7(),
        blockerId: owner.id,
        blockedId: friend.id,
      });
      const dispatches = await service.evictActiveRoomMembersOnBlockInTx(tx, {
        blockerId: owner.id,
        blockerPublicId: owner.publicId,
        blockedId: friend.id,
        blockedPublicId: friend.publicId,
        now: new Date(),
      });
      expect(dispatches.length).toBeGreaterThan(0);
    });

    // Blocked friend can no longer see room, members, or chat messages under NOBYPASSRLS
    const blockedRoomRows = await queryAsNoBypassRls(friend.id, (tx) =>
      tx.select().from(cinemaRooms).where(eq(cinemaRooms.publicId, created.room.public_id)),
    );
    expect(blockedRoomRows).toHaveLength(0);

    const blockedChatRows = await queryAsNoBypassRls(friend.id, (tx) =>
      tx.select().from(cinemaChatMessages),
    );
    expect(blockedChatRows.some((m) => m.body === 'Xin chào phòng chiếu!')).toBe(false);

    // 7. Stranger joins via valid invite code, gets kicked, is barred from rejoining, and loses RLS visibility
    await service.joinRoomByCode(stranger.principal, { inviteCode: created.room.inviteCode });
    const strangerMembersWhileInside = await queryAsNoBypassRls(stranger.id, (tx) =>
      tx.select().from(cinemaRoomMembers),
    );
    expect(strangerMembersWhileInside.length).toBeGreaterThanOrEqual(1);

    await service.kickMember(owner.principal, created.room.public_id, stranger.publicId);
    await expect(
      service.joinRoomByCode(stranger.principal, { inviteCode: created.room.inviteCode }),
    ).rejects.toMatchObject({ status: 404 });

    const kickedRoomRows = await queryAsNoBypassRls(stranger.id, (tx) =>
      tx.select().from(cinemaRooms).where(eq(cinemaRooms.publicId, created.room.public_id)),
    );
    expect(kickedRoomRows).toHaveLength(0);

    // 8. Owner ends room and scheduled cleanup purges old ended rooms
    await service.endRoom(owner.principal, created.room.public_id);
    await db.execute(
      sql`UPDATE "public"."cinema_rooms" SET "ended_at" = NOW() - INTERVAL '48 hours' WHERE "public_id" = ${created.room.public_id}`,
    );
    const cleanupStats = await service.runMaintenanceCleanup(50);
    expect(cleanupStats.purgedEndedCount).toBeGreaterThanOrEqual(1);
  });

  it('enforces 6-user capacity cap and sweeps stale members with host handoff via cinema_sweep_stale_members', async () => {
    const db = getDb();
    const realtime = new InMemoryRealtimeAdapter({ isolated: true });
    const service = new CinemaService({
      repository: new CinemaRepository(db),
      realtimeProvider: realtime,
      rateLimiter: createAllowAllRateLimiter(),
      metadataProvider: new OfflineVideoMetadataProvider(),
    });

    const owner = await seedUser('cap_owner');
    const guests = await Promise.all([
      seedUser('cap_g1'),
      seedUser('cap_g2'),
      seedUser('cap_g3'),
      seedUser('cap_g4'),
      seedUser('cap_g5'),
      seedUser('cap_g6'),
    ]);

    const created = await service.createRoom(owner.principal, {
      title: 'Full House Room',
      visibility: 'invite_only',
    });

    // Guests 1..5 fill seats 2..6
    for (let i = 0; i < 5; i += 1) {
      const guest = guests[i]!;
      await service.joinRoomByCode(guest.principal, { inviteCode: created.room.inviteCode });
    }

    // 7th user rejected with 409 CINEMA_ROOM_FULL
    const seventh = guests[5]!;
    await expect(
      service.joinRoomByCode(seventh.principal, { inviteCode: created.room.inviteCode }),
    ).rejects.toMatchObject({ status: 409, code: 'CINEMA_ROOM_FULL' });

    // Backdate owner's last_seen_at past stale threshold -> guest 1 heartbeat sweeps owner and hands off active host
    await db.execute(
      sql`UPDATE "public"."cinema_room_members" SET "last_seen_at" = NOW() - INTERVAL '5 minutes' WHERE "user_id" = ${owner.id}`,
    );

    const hb = await service.heartbeatRoom(guests[0]!.principal, created.room.public_id);
    expect(hb.ok).toBe(true);

    const afterSweep = await service.getRoomSnapshot(guests[0]!.principal, created.room.public_id);
    expect(afterSweep.room.activeHostPublicId).toBe(guests[0]!.publicId);

    // Swept seat is now free so the 7th user can join cleanly
    const admittedSeventh = await service.joinRoomByCode(seventh.principal, {
      inviteCode: created.room.inviteCode,
    });
    expect(admittedSeventh.members).toHaveLength(6);

    await service.endRoom(owner.principal, created.room.public_id);
  });
});
