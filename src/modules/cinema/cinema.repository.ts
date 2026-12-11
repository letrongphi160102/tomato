import 'server-only';

import { and, asc, desc, eq, gt, isNull, lt, ne, sql } from 'drizzle-orm';

import type { ResolvedVideoMetadata } from '@/core/cinema/types';
import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import { getDb, type Database, type DatabaseTransaction } from '@/core/db';
import { extractPostgresConstraintName, isPostgresUniqueViolation } from '@/core/db/errors';
import { applyRlsSessionContext, withRlsContext } from '@/core/db/rls';
import {
  cinemaChatMessages,
  cinemaQueueItems,
  cinemaRoomMembers,
  cinemaRooms,
  users,
  type CinemaDanmakuPosition,
  type CinemaPlaybackState,
  type CinemaRoomControlMode,
  type CinemaRoomStatus,
  type CinemaRoomVisibility,
  type CinemaVideoSource,
} from '@/core/db/schema';
import {
  CINEMA_CHAT_DEFAULT_LIMIT,
  CINEMA_MAX_QUEUE_ITEMS,
  type CinemaDanmakuColor,
} from '@/modules/cinema/cinema.schemas';

export interface CinemaUserSummaryRecord {
  readonly userId: string;
  readonly public_id: string;
  readonly handle: string;
  readonly fullName: string;
  readonly avatarUrl: string | null;
}

export interface CinemaMemberRecord {
  readonly userId: string;
  readonly public_id: string;
  readonly handle: string;
  readonly fullName: string;
  readonly avatarUrl: string | null;
  readonly isOwner: boolean;
  readonly isActiveHost: boolean;
  readonly joinedAt: Date;
  readonly lastSeenAt: Date;
  readonly voiceJoined: boolean;
  readonly voiceMuted: boolean;
}

export interface CinemaQueueItemRecord {
  readonly id: string;
  readonly public_id: string;
  readonly sourceType: CinemaVideoSource;
  readonly sourceVideoId: string;
  readonly title: string;
  readonly channelName: string | null;
  readonly thumbnailUrl: string | null;
  readonly durationSec: number | null;
  readonly position: number;
  readonly addedBy: CinemaUserSummaryRecord;
  readonly createdAt: Date;
}

export interface CinemaChatMessageRecord {
  readonly id: string;
  readonly public_id: string;
  readonly seq: number;
  readonly body: string;
  readonly flyAsDanmaku: boolean;
  readonly danmakuColor: string;
  readonly danmakuPosition: CinemaDanmakuPosition;
  readonly videoTimeSec: number | null;
  readonly sender: CinemaUserSummaryRecord;
  readonly createdAt: Date;
}

export interface CinemaRoomCoreRecord {
  readonly id: string;
  readonly public_id: string;
  readonly ownerId: string;
  readonly ownerPublicId: string;
  readonly activeHostId: string | null;
  readonly activeHostPublicId: string | null;
  readonly title: string;
  readonly visibility: CinemaRoomVisibility;
  readonly controlMode: CinemaRoomControlMode;
  readonly status: CinemaRoomStatus;
  readonly inviteCode: string;
  readonly maxParticipants: number;
  readonly currentQueueItemId: string | null;
  readonly currentQueueItemPublicId: string | null;
  readonly playbackState: CinemaPlaybackState;
  readonly playbackAnchorSec: number;
  readonly playbackAnchorAt: Date;
  readonly playbackRate: number;
  readonly stateVersion: number;
  readonly nextChatSeq: number;
  readonly lastActivityAt: Date;
  readonly createdAt: Date;
  readonly endedAt: Date | null;
}

export interface CinemaRoomSnapshotRecord {
  readonly room: CinemaRoomCoreRecord;
  readonly owner: CinemaUserSummaryRecord;
  readonly members: readonly CinemaMemberRecord[];
  readonly queue: readonly CinemaQueueItemRecord[];
  readonly recentMessages: readonly CinemaChatMessageRecord[];
  readonly isActorActiveMember: boolean;
}

export interface CinemaLobbyRoomRecord {
  readonly public_id: string;
  readonly title: string;
  readonly visibility: CinemaRoomVisibility;
  readonly controlMode: CinemaRoomControlMode;
  readonly inviteCode: string | null;
  readonly maxParticipants: number;
  readonly activeMemberCount: number;
  readonly voiceActiveCount: number;
  readonly playbackState: CinemaPlaybackState;
  readonly currentVideoTitle: string | null;
  readonly currentThumbnailUrl: string | null;
  readonly owner: CinemaUserSummaryRecord;
  readonly activeMemberAvatars: readonly CinemaUserSummaryRecord[];
  readonly lastActivityAt: Date;
  readonly createdAt: Date;
}

export interface CinemaBlockEvictionRecord {
  readonly roomPublicId: string;
  readonly evictedUserPublicId: string;
  readonly newActiveHostPublicId: string | null;
  readonly remainingMemberPublicIds: readonly string[];
}

export interface CinemaCleanupStatsRecord {
  readonly closedIdleCount: number;
  readonly purgedEndedCount: number;
}

export interface CreateCinemaRoomRepoParams {
  readonly title: string;
  readonly visibility: CinemaRoomVisibility;
  readonly controlMode: CinemaRoomControlMode;
  readonly inviteCode: string;
  readonly initialVideo?: ResolvedVideoMetadata | null;
  readonly idleCutoff: Date;
  readonly now: Date;
}

export type CreateCinemaRoomRepoResult =
  | { readonly outcome: 'created'; readonly snapshot: CinemaRoomSnapshotRecord }
  | { readonly outcome: 'active_room_exists'; readonly activeRoomPublicId: string }
  | { readonly outcome: 'invite_code_collision' };

export type AdmitCinemaMemberRepoResult =
  | {
      readonly outcome: 'ok';
      readonly snapshot: CinemaRoomSnapshotRecord;
      readonly wasAlreadyActive: boolean;
      readonly activeHostPublicId: string | null;
      readonly recipientPublicIds: readonly string[];
    }
  | { readonly outcome: 'not_found' }
  | { readonly outcome: 'room_full' };

export interface CinemaRepositoryLike {
  listLobbyRooms(
    actorUserId: string,
    staleCutoff: Date,
    idleCutoff: Date,
    now: Date,
  ): Promise<{
    readonly myActiveRoom: CinemaLobbyRoomRecord | null;
    readonly friendRooms: readonly CinemaLobbyRoomRecord[];
  }>;
  createRoom(
    actorUserId: string,
    params: CreateCinemaRoomRepoParams,
  ): Promise<CreateCinemaRoomRepoResult>;
  admitMember(
    actorUserId: string,
    params: {
      readonly roomPublicId: string | null;
      readonly inviteCode: string | null;
      readonly staleCutoff: Date;
      readonly now: Date;
    },
  ): Promise<AdmitCinemaMemberRepoResult>;
  getRoomSnapshot(
    actorUserId: string,
    roomPublicId: string,
    staleCutoff: Date,
    now: Date,
  ): Promise<CinemaRoomSnapshotRecord | null>;
  leaveRoom(
    actorUserId: string,
    roomPublicId: string,
    now: Date,
  ): Promise<{
    readonly roomPublicId: string;
    readonly left: boolean;
    readonly newActiveHostPublicId: string | null;
    readonly recipientPublicIds: readonly string[];
  } | null>;
  heartbeatRoom(
    actorUserId: string,
    roomPublicId: string,
    staleCutoff: Date,
    now: Date,
  ): Promise<{
    readonly room: CinemaRoomCoreRecord;
    readonly sweptUserPublicIds: readonly string[];
    readonly recipientPublicIds: readonly string[];
    readonly activeHostChanged: boolean;
  } | null>;
  endRoom(
    actorUserId: string,
    roomPublicId: string,
    now: Date,
  ): Promise<{
    readonly roomPublicId: string;
    readonly endedAt: Date;
    readonly recipientPublicIds: readonly string[];
  } | null>;
  kickMember(
    actorUserId: string,
    roomPublicId: string,
    targetPublicId: string,
    now: Date,
  ): Promise<
    | {
        readonly outcome: 'kicked';
        readonly roomPublicId: string;
        readonly targetPublicId: string;
        readonly newActiveHostPublicId: string | null;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'forbidden' | 'cannot_kick_self' | 'member_not_found' }
  >;
  updateRoomSettings(
    actorUserId: string,
    roomPublicId: string,
    params: {
      readonly title?: string;
      readonly visibility?: CinemaRoomVisibility;
      readonly controlMode?: CinemaRoomControlMode;
      readonly now: Date;
    },
  ): Promise<
    | {
        readonly outcome: 'updated';
        readonly room: CinemaRoomCoreRecord;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'forbidden' | 'room_ended' }
  >;
  rotateInviteCode(
    actorUserId: string,
    roomPublicId: string,
    newInviteCode: string,
    now: Date,
  ): Promise<
    | {
        readonly outcome: 'rotated';
        readonly room: CinemaRoomCoreRecord;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'forbidden' | 'room_ended' | 'invite_code_collision' }
  >;
  syncPlayback(
    actorUserId: string,
    roomPublicId: string,
    params: {
      readonly action:
        'play' | 'pause' | 'seek' | 'rate' | 'select_item' | 'report_duration' | 'track_ended';
      readonly itemPublicId?: string;
      readonly positionSec?: number;
      readonly playbackRate?: number;
      readonly durationSec?: number;
      readonly expectedStateVersion?: number;
      readonly now: Date;
    },
  ): Promise<
    | {
        readonly outcome: 'synced';
        readonly room: CinemaRoomCoreRecord;
        readonly deduplicated: boolean;
        readonly queueChanged: boolean;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'host_only' | 'room_ended' | 'item_not_found' }
  >;
  addQueueItem(
    actorUserId: string,
    roomPublicId: string,
    video: ResolvedVideoMetadata,
    now: Date,
  ): Promise<
    | {
        readonly outcome: 'added';
        readonly item: CinemaQueueItemRecord;
        readonly room: CinemaRoomCoreRecord;
        readonly autoSelected: boolean;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'room_ended' | 'queue_full' }
  >;
  removeQueueItem(
    actorUserId: string,
    roomPublicId: string,
    itemPublicId: string,
    now: Date,
  ): Promise<
    | {
        readonly outcome: 'removed';
        readonly room: CinemaRoomCoreRecord;
        readonly playbackChanged: boolean;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'host_only' | 'room_ended' | 'item_not_found' }
  >;
  reorderQueue(
    actorUserId: string,
    roomPublicId: string,
    orderedItemPublicIds: readonly string[],
    now: Date,
  ): Promise<
    | {
        readonly outcome: 'reordered';
        readonly room: CinemaRoomCoreRecord;
        readonly queue: readonly CinemaQueueItemRecord[];
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'host_only' | 'room_ended' | 'invalid_order' }
  >;
  listMessages(
    actorUserId: string,
    roomPublicId: string,
    afterSeq: number,
    limit: number,
  ): Promise<readonly CinemaChatMessageRecord[] | null>;
  createChatMessage(
    actorUserId: string,
    roomPublicId: string,
    params: {
      readonly body: string;
      readonly flyAsDanmaku: boolean;
      readonly danmakuColor: CinemaDanmakuColor;
      readonly danmakuPosition: CinemaDanmakuPosition;
      readonly videoTimeSec: number | null;
      readonly now: Date;
    },
  ): Promise<
    | {
        readonly outcome: 'created';
        readonly message: CinemaChatMessageRecord;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'room_ended' }
  >;
  getActiveMemberRecipientPublicIds(
    actorUserId: string,
    roomPublicId: string,
  ): Promise<{
    readonly roomPublicId: string;
    readonly recipientPublicIds: readonly string[];
  } | null>;
  updateVoiceState(
    actorUserId: string,
    roomPublicId: string,
    params: {
      readonly voiceJoined: boolean;
      readonly voiceMuted?: boolean;
      readonly now: Date;
    },
  ): Promise<
    | {
        readonly outcome: 'updated';
        readonly roomPublicId: string;
        readonly voiceJoined: boolean;
        readonly voiceMuted: boolean;
        readonly activeHostPublicId: string | null;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'room_ended' }
  >;
  verifyVoiceSignalTarget(
    actorUserId: string,
    roomPublicId: string,
    targetPublicId: string,
  ): Promise<{ readonly roomPublicId: string; readonly targetPublicId: string } | null>;
  evictActiveMembersOnBlockInTx(
    tx: DatabaseTransaction,
    blockerId: string,
    blockedId: string,
    now: Date,
  ): Promise<readonly CinemaBlockEvictionRecord[]>;
  runMaintenanceCleanup(
    idleCutoff: Date,
    purgeCutoff: Date,
    limit: number,
  ): Promise<CinemaCleanupStatsRecord>;
}

function canActorControlInRoom(
  actorUserId: string,
  room: {
    readonly ownerId: string;
    readonly activeHostId: string | null;
    readonly controlMode: CinemaRoomControlMode;
  },
): boolean {
  if (room.controlMode === 'collaborative') {
    return true;
  }
  return actorUserId === room.ownerId || actorUserId === room.activeHostId;
}

export function resolveNextActiveQueueItemId(params: {
  readonly currentQueueItemId: string | null;
  readonly targetId: string;
  readonly targetIndex: number;
  readonly remainingIds: readonly string[];
}): { readonly removingActive: boolean; readonly nextActiveItemId: string | null } {
  const removingActive = params.currentQueueItemId === params.targetId;
  if (!removingActive) {
    return { removingActive: false, nextActiveItemId: params.currentQueueItemId };
  }
  if (params.remainingIds.length === 0) {
    return { removingActive: true, nextActiveItemId: null };
  }
  const nextIdx = Math.min(Math.max(0, params.targetIndex), params.remainingIds.length - 1);
  return {
    removingActive: true,
    nextActiveItemId: params.remainingIds[nextIdx] ?? null,
  };
}

export class CinemaRepository implements CinemaRepositoryLike {
  private readonly db: Database;

  constructor(db: Database = getDb()) {
    this.db = db;
  }

  private async loadRoomSnapshotInTx(
    tx: DatabaseTransaction,
    actorUserId: string,
    roomId: string,
  ): Promise<CinemaRoomSnapshotRecord | null> {
    const [roomRow] = await tx
      .select()
      .from(cinemaRooms)
      .where(eq(cinemaRooms.id, roomId))
      .limit(1);

    if (!roomRow) {
      return null;
    }

    const [ownerRow] = await tx
      .select({
        userId: users.id,
        public_id: users.publicId,
        handle: users.handle,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .where(eq(users.id, roomRow.ownerId))
      .limit(1);

    if (!ownerRow) {
      return null;
    }

    const memberRows = await tx
      .select({
        userId: cinemaRoomMembers.userId,
        public_id: users.publicId,
        handle: users.handle,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        joinedAt: cinemaRoomMembers.joinedAt,
        lastSeenAt: cinemaRoomMembers.lastSeenAt,
        voiceJoined: cinemaRoomMembers.voiceJoined,
        voiceMuted: cinemaRoomMembers.voiceMuted,
      })
      .from(cinemaRoomMembers)
      .innerJoin(users, eq(users.id, cinemaRoomMembers.userId))
      .where(
        and(
          eq(cinemaRoomMembers.roomId, roomRow.id),
          isNull(cinemaRoomMembers.leftAt),
          isNull(cinemaRoomMembers.kickedAt),
        ),
      )
      .orderBy(asc(cinemaRoomMembers.joinedAt));

    const queueRows = await tx
      .select({
        id: cinemaQueueItems.id,
        public_id: cinemaQueueItems.publicId,
        sourceType: cinemaQueueItems.sourceType,
        sourceVideoId: cinemaQueueItems.sourceVideoId,
        title: cinemaQueueItems.title,
        channelName: cinemaQueueItems.channelName,
        thumbnailUrl: cinemaQueueItems.thumbnailUrl,
        durationSec: cinemaQueueItems.durationSec,
        position: cinemaQueueItems.position,
        createdAt: cinemaQueueItems.createdAt,
        addedByUserId: users.id,
        addedByPublicId: users.publicId,
        addedByHandle: users.handle,
        addedByFullName: users.fullName,
        addedByAvatarUrl: users.avatarUrl,
      })
      .from(cinemaQueueItems)
      .innerJoin(users, eq(users.id, cinemaQueueItems.addedByUserId))
      .where(eq(cinemaQueueItems.roomId, roomRow.id))
      .orderBy(asc(cinemaQueueItems.position));

    const isActorActiveMember = memberRows.some((m) => m.userId === actorUserId);

    const recentMessagesDesc = isActorActiveMember
      ? await tx
          .select({
            id: cinemaChatMessages.id,
            public_id: cinemaChatMessages.publicId,
            seq: cinemaChatMessages.seq,
            body: cinemaChatMessages.body,
            flyAsDanmaku: cinemaChatMessages.flyAsDanmaku,
            danmakuColor: cinemaChatMessages.danmakuColor,
            danmakuPosition: cinemaChatMessages.danmakuPosition,
            videoTimeSec: cinemaChatMessages.videoTimeSec,
            createdAt: cinemaChatMessages.createdAt,
            senderUserId: users.id,
            senderPublicId: users.publicId,
            senderHandle: users.handle,
            senderFullName: users.fullName,
            senderAvatarUrl: users.avatarUrl,
          })
          .from(cinemaChatMessages)
          .innerJoin(users, eq(users.id, cinemaChatMessages.senderId))
          .where(eq(cinemaChatMessages.roomId, roomRow.id))
          .orderBy(desc(cinemaChatMessages.seq))
          .limit(CINEMA_CHAT_DEFAULT_LIMIT)
      : [];

    const activeHostMember = memberRows.find((m) => m.userId === roomRow.activeHostId);
    let activeHostPublicId = activeHostMember?.public_id ?? null;
    if (!activeHostPublicId && roomRow.activeHostId === ownerRow.userId) {
      activeHostPublicId = ownerRow.public_id;
    }

    const currentItem = queueRows.find((q) => q.id === roomRow.currentQueueItemId) ?? null;

    const core: CinemaRoomCoreRecord = {
      id: roomRow.id,
      public_id: roomRow.publicId,
      ownerId: roomRow.ownerId,
      ownerPublicId: ownerRow.public_id,
      activeHostId: roomRow.activeHostId,
      activeHostPublicId,
      title: roomRow.title,
      visibility: roomRow.visibility,
      controlMode: roomRow.controlMode,
      status: roomRow.status,
      inviteCode: roomRow.inviteCode,
      maxParticipants: roomRow.maxParticipants,
      currentQueueItemId: roomRow.currentQueueItemId,
      currentQueueItemPublicId: currentItem?.public_id ?? null,
      playbackState: roomRow.playbackState,
      playbackAnchorSec: roomRow.playbackAnchorSec,
      playbackAnchorAt: roomRow.playbackAnchorAt,
      playbackRate: roomRow.playbackRate,
      stateVersion: roomRow.stateVersion,
      nextChatSeq: roomRow.nextChatSeq,
      lastActivityAt: roomRow.lastActivityAt,
      createdAt: roomRow.createdAt,
      endedAt: roomRow.endedAt,
    };

    const members: CinemaMemberRecord[] = memberRows.map((m) => ({
      userId: m.userId,
      public_id: m.public_id,
      handle: m.handle,
      fullName: m.fullName,
      avatarUrl: m.avatarUrl,
      isOwner: m.userId === roomRow.ownerId,
      isActiveHost: m.userId === roomRow.activeHostId,
      joinedAt: m.joinedAt,
      lastSeenAt: m.lastSeenAt,
      voiceJoined: m.voiceJoined,
      voiceMuted: m.voiceMuted,
    }));

    const queue: CinemaQueueItemRecord[] = queueRows.map((q) => ({
      id: q.id,
      public_id: q.public_id,
      sourceType: q.sourceType,
      sourceVideoId: q.sourceVideoId,
      title: q.title,
      channelName: q.channelName,
      thumbnailUrl: q.thumbnailUrl,
      durationSec: q.durationSec,
      position: q.position,
      addedBy: {
        userId: q.addedByUserId,
        public_id: q.addedByPublicId,
        handle: q.addedByHandle,
        fullName: q.addedByFullName,
        avatarUrl: q.addedByAvatarUrl,
      },
      createdAt: q.createdAt,
    }));

    const recentMessages: CinemaChatMessageRecord[] = recentMessagesDesc.reverse().map((msg) => ({
      id: msg.id,
      public_id: msg.public_id,
      seq: msg.seq,
      body: msg.body,
      flyAsDanmaku: msg.flyAsDanmaku,
      danmakuColor: msg.danmakuColor,
      danmakuPosition: msg.danmakuPosition,
      videoTimeSec: msg.videoTimeSec,
      sender: {
        userId: msg.senderUserId,
        public_id: msg.senderPublicId,
        handle: msg.senderHandle,
        fullName: msg.senderFullName,
        avatarUrl: msg.senderAvatarUrl,
      },
      createdAt: msg.createdAt,
    }));

    return {
      room: core,
      owner: ownerRow,
      members,
      queue,
      recentMessages,
      isActorActiveMember,
    };
  }

  private async getActiveRecipientPublicIdsInTx(
    tx: DatabaseTransaction,
    roomId: string,
  ): Promise<string[]> {
    const rows = await tx
      .select({ publicId: users.publicId })
      .from(cinemaRoomMembers)
      .innerJoin(users, eq(users.id, cinemaRoomMembers.userId))
      .where(
        and(
          eq(cinemaRoomMembers.roomId, roomId),
          isNull(cinemaRoomMembers.leftAt),
          isNull(cinemaRoomMembers.kickedAt),
        ),
      );
    return rows.map((r) => r.publicId);
  }

  private async buildLobbyEntryInTx(
    tx: DatabaseTransaction,
    actorUserId: string,
    roomRow: typeof cinemaRooms.$inferSelect,
  ): Promise<CinemaLobbyRoomRecord | null> {
    const [ownerRow] = await tx
      .select({
        userId: users.id,
        public_id: users.publicId,
        handle: users.handle,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .where(eq(users.id, roomRow.ownerId))
      .limit(1);

    if (!ownerRow) {
      return null;
    }

    const activeMembers = await tx
      .select({
        userId: users.id,
        public_id: users.publicId,
        handle: users.handle,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        voiceJoined: cinemaRoomMembers.voiceJoined,
      })
      .from(cinemaRoomMembers)
      .innerJoin(users, eq(users.id, cinemaRoomMembers.userId))
      .where(
        and(
          eq(cinemaRoomMembers.roomId, roomRow.id),
          isNull(cinemaRoomMembers.leftAt),
          isNull(cinemaRoomMembers.kickedAt),
        ),
      )
      .orderBy(asc(cinemaRoomMembers.joinedAt));

    let currentVideoTitle: string | null = null;
    let currentThumbnailUrl: string | null = null;
    if (roomRow.currentQueueItemId) {
      const [item] = await tx
        .select({
          title: cinemaQueueItems.title,
          thumbnailUrl: cinemaQueueItems.thumbnailUrl,
        })
        .from(cinemaQueueItems)
        .where(eq(cinemaQueueItems.id, roomRow.currentQueueItemId))
        .limit(1);
      if (item) {
        currentVideoTitle = item.title;
        currentThumbnailUrl = item.thumbnailUrl;
      }
    }

    return {
      public_id: roomRow.publicId,
      title: roomRow.title,
      visibility: roomRow.visibility,
      controlMode: roomRow.controlMode,
      inviteCode: roomRow.ownerId === actorUserId ? roomRow.inviteCode : null,
      maxParticipants: roomRow.maxParticipants,
      activeMemberCount: activeMembers.length,
      voiceActiveCount: activeMembers.filter((m) => m.voiceJoined).length,
      playbackState: roomRow.playbackState,
      currentVideoTitle,
      currentThumbnailUrl,
      owner: ownerRow,
      activeMemberAvatars: activeMembers.slice(0, 6).map((m) => ({
        userId: m.userId,
        public_id: m.public_id,
        handle: m.handle,
        fullName: m.fullName,
        avatarUrl: m.avatarUrl,
      })),
      lastActivityAt: roomRow.lastActivityAt,
      createdAt: roomRow.createdAt,
    };
  }

  async listLobbyRooms(
    actorUserId: string,
    staleCutoff: Date,
    idleCutoff: Date,
    now: Date,
  ): Promise<{
    readonly myActiveRoom: CinemaLobbyRoomRecord | null;
    readonly friendRooms: readonly CinemaLobbyRoomRecord[];
  }> {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        // Lazily expire actor's own idle room (>24h inactive) so owners are never trapped by stale rooms.
        const [staleOwnRoom] = await tx
          .select({ id: cinemaRooms.id })
          .from(cinemaRooms)
          .where(
            and(
              eq(cinemaRooms.ownerId, actorUserId),
              eq(cinemaRooms.status, 'active'),
              lt(cinemaRooms.lastActivityAt, idleCutoff),
            ),
          )
          .limit(1);

        if (staleOwnRoom) {
          await tx
            .update(cinemaRooms)
            .set({
              status: 'ended',
              endedAt: now,
              updatedAt: now,
              playbackState: 'paused',
            })
            .where(eq(cinemaRooms.id, staleOwnRoom.id));
          await tx
            .update(cinemaRoomMembers)
            .set({ leftAt: now, voiceJoined: false, voiceMuted: false, voiceJoinedAt: null })
            .where(
              and(eq(cinemaRoomMembers.roomId, staleOwnRoom.id), isNull(cinemaRoomMembers.leftAt)),
            );
        }

        const [myRoomRow] = await tx
          .select()
          .from(cinemaRooms)
          .where(and(eq(cinemaRooms.ownerId, actorUserId), eq(cinemaRooms.status, 'active')))
          .limit(1);

        if (myRoomRow) {
          await tx.execute(
            sql`SELECT * FROM "public"."cinema_sweep_stale_members"(${myRoomRow.id}::uuid, ${staleCutoff.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz)`,
          );
        }

        const myActiveRoom = myRoomRow
          ? await this.buildLobbyEntryInTx(tx, actorUserId, myRoomRow)
          : null;

        // RLS `app_can_access_cinema_room` restricts friend rooms strictly to non-blocked, non-kicked mutual followers.
        const friendRoomRows = await tx
          .select()
          .from(cinemaRooms)
          .where(
            and(
              eq(cinemaRooms.status, 'active'),
              eq(cinemaRooms.visibility, 'mutual_friends'),
              ne(cinemaRooms.ownerId, actorUserId),
              gt(cinemaRooms.lastActivityAt, idleCutoff),
            ),
          )
          .orderBy(desc(cinemaRooms.lastActivityAt))
          .limit(24);

        const friendRooms: CinemaLobbyRoomRecord[] = [];
        for (const row of friendRoomRows) {
          await tx.execute(
            sql`SELECT * FROM "public"."cinema_sweep_stale_members"(${row.id}::uuid, ${staleCutoff.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz)`,
          );
          const entry = await this.buildLobbyEntryInTx(tx, actorUserId, row);
          if (entry && entry.activeMemberCount > 0) {
            friendRooms.push(entry);
          }
        }

        return { myActiveRoom, friendRooms };
      },
      this.db,
    );
  }

  async createRoom(
    actorUserId: string,
    params: CreateCinemaRoomRepoParams,
  ): Promise<CreateCinemaRoomRepoResult> {
    try {
      return await withRlsContext(
        actorUserId,
        async (tx) => {
          // Lazily close stale (>24h idle) active room owned by actor first.
          const [existingOwn] = await tx
            .select({
              id: cinemaRooms.id,
              publicId: cinemaRooms.publicId,
              lastActivityAt: cinemaRooms.lastActivityAt,
            })
            .from(cinemaRooms)
            .where(and(eq(cinemaRooms.ownerId, actorUserId), eq(cinemaRooms.status, 'active')))
            .limit(1);

          if (existingOwn) {
            if (existingOwn.lastActivityAt < params.idleCutoff) {
              await tx
                .update(cinemaRooms)
                .set({
                  status: 'ended',
                  endedAt: params.now,
                  updatedAt: params.now,
                  playbackState: 'paused',
                })
                .where(eq(cinemaRooms.id, existingOwn.id));
              await tx
                .update(cinemaRoomMembers)
                .set({
                  leftAt: params.now,
                  voiceJoined: false,
                  voiceMuted: false,
                  voiceJoinedAt: null,
                })
                .where(
                  and(
                    eq(cinemaRoomMembers.roomId, existingOwn.id),
                    isNull(cinemaRoomMembers.leftAt),
                  ),
                );
            } else {
              return {
                outcome: 'active_room_exists' as const,
                activeRoomPublicId: existingOwn.publicId,
              };
            }
          }

          const roomId = generateUuidV7();
          const roomPublicId = generatePublicId();

          await tx.insert(cinemaRooms).values({
            id: roomId,
            publicId: roomPublicId,
            ownerId: actorUserId,
            activeHostId: actorUserId,
            title: params.title,
            visibility: params.visibility,
            controlMode: params.controlMode,
            status: 'active',
            inviteCode: params.inviteCode,
            maxParticipants: 6,
            currentQueueItemId: null,
            playbackState: 'idle',
            playbackAnchorSec: 0,
            playbackAnchorAt: params.now,
            playbackRate: 1,
            stateVersion: 1,
            nextChatSeq: 0,
            lastActivityAt: params.now,
            createdAt: params.now,
            updatedAt: params.now,
            endedAt: null,
          });

          await tx.insert(cinemaRoomMembers).values({
            id: generateUuidV7(),
            roomId,
            userId: actorUserId,
            joinedAt: params.now,
            lastSeenAt: params.now,
            leftAt: null,
            kickedAt: null,
            kickedByUserId: null,
            voiceJoined: false,
            voiceMuted: false,
            voiceJoinedAt: null,
          });

          if (params.initialVideo) {
            const firstItemId = generateUuidV7();
            await tx.insert(cinemaQueueItems).values({
              id: firstItemId,
              publicId: generatePublicId(),
              roomId,
              addedByUserId: actorUserId,
              sourceType: params.initialVideo.sourceType,
              sourceVideoId: params.initialVideo.sourceVideoId,
              title: params.initialVideo.title,
              channelName: params.initialVideo.channelName,
              thumbnailUrl: params.initialVideo.thumbnailUrl,
              durationSec: params.initialVideo.durationSec,
              position: 0,
              createdAt: params.now,
            });

            await tx
              .update(cinemaRooms)
              .set({
                currentQueueItemId: firstItemId,
                playbackState: 'paused',
                playbackAnchorSec: 0,
                playbackAnchorAt: params.now,
                updatedAt: params.now,
              })
              .where(eq(cinemaRooms.id, roomId));
          }

          const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, roomId);
          if (!snapshot) {
            throw new Error('Không thể đọc lại phòng chiếu vừa tạo.');
          }
          return { outcome: 'created' as const, snapshot };
        },
        this.db,
      );
    } catch (error) {
      if (isPostgresUniqueViolation(error)) {
        const constraint = extractPostgresConstraintName(error);
        if (constraint === 'uq_cinema_rooms_active_invite_code') {
          return { outcome: 'invite_code_collision' };
        }
        if (constraint === 'uq_cinema_rooms_one_active_per_owner') {
          const existing = await withRlsContext(
            actorUserId,
            async (tx) => {
              const [row] = await tx
                .select({ publicId: cinemaRooms.publicId })
                .from(cinemaRooms)
                .where(and(eq(cinemaRooms.ownerId, actorUserId), eq(cinemaRooms.status, 'active')))
                .limit(1);
              return row?.publicId ?? null;
            },
            this.db,
          );
          if (existing) {
            return { outcome: 'active_room_exists', activeRoomPublicId: existing };
          }
        }
      }
      throw error;
    }
  }

  async admitMember(
    actorUserId: string,
    params: {
      readonly roomPublicId: string | null;
      readonly inviteCode: string | null;
      readonly staleCutoff: Date;
      readonly now: Date;
    },
  ): Promise<AdmitCinemaMemberRepoResult> {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const memberRowId = generateUuidV7();
        const admitRes = await tx.execute(
          sql`SELECT * FROM "public"."app_cinema_admit_member"(
            ${params.roomPublicId}::varchar(36),
            ${params.inviteCode}::varchar(12),
            ${memberRowId}::uuid,
            ${params.staleCutoff.toISOString()}::timestamptz,
            ${params.now.toISOString()}::timestamptz
          )`,
        );
        const row = admitRes.rows[0] as
          | {
              readonly outcome?: string;
              readonly room_id?: string | null;
              readonly was_already_active?: boolean;
            }
          | undefined;

        if (!row || row.outcome === 'not_found' || !row.room_id) {
          return { outcome: 'not_found' as const };
        }
        if (row.outcome === 'room_full') {
          return { outcome: 'room_full' as const };
        }

        const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, row.room_id);
        if (!snapshot) {
          return { outcome: 'not_found' as const };
        }

        const recipientPublicIds = snapshot.members.map((m) => m.public_id);
        return {
          outcome: 'ok' as const,
          snapshot,
          wasAlreadyActive: Boolean(row.was_already_active),
          activeHostPublicId: snapshot.room.activeHostPublicId,
          recipientPublicIds,
        };
      },
      this.db,
    );
  }

  async getRoomSnapshot(
    actorUserId: string,
    roomPublicId: string,
    staleCutoff: Date,
    now: Date,
  ): Promise<CinemaRoomSnapshotRecord | null> {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select({ id: cinemaRooms.id, status: cinemaRooms.status })
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .limit(1);

        if (!room) {
          return null;
        }

        if (room.status === 'active') {
          await tx.execute(
            sql`SELECT * FROM "public"."cinema_sweep_stale_members"(${room.id}::uuid, ${staleCutoff.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz)`,
          );
        }

        return this.loadRoomSnapshotInTx(tx, actorUserId, room.id);
      },
      this.db,
    );
  }

  async leaveRoom(
    actorUserId: string,
    roomPublicId: string,
    now: Date,
  ): Promise<{
    readonly roomPublicId: string;
    readonly left: boolean;
    readonly newActiveHostPublicId: string | null;
    readonly recipientPublicIds: readonly string[];
  } | null> {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .limit(1);

        if (!room) {
          return null;
        }

        const updatedMembers = await tx
          .update(cinemaRoomMembers)
          .set({
            leftAt: now,
            voiceJoined: false,
            voiceMuted: false,
            voiceJoinedAt: null,
          })
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              eq(cinemaRoomMembers.userId, actorUserId),
              isNull(cinemaRoomMembers.leftAt),
            ),
          )
          .returning({ id: cinemaRoomMembers.id });

        let nextHostId = room.activeHostId;
        if (updatedMembers.length > 0 && room.activeHostId === actorUserId) {
          const [nextCandidate] = await tx
            .select({ userId: cinemaRoomMembers.userId })
            .from(cinemaRoomMembers)
            .where(
              and(
                eq(cinemaRoomMembers.roomId, room.id),
                isNull(cinemaRoomMembers.leftAt),
                isNull(cinemaRoomMembers.kickedAt),
              ),
            )
            .orderBy(
              desc(sql`(${cinemaRoomMembers.userId} = ${room.ownerId})`),
              asc(cinemaRoomMembers.joinedAt),
            )
            .limit(1);

          nextHostId = nextCandidate?.userId ?? null;
          await tx
            .update(cinemaRooms)
            .set({
              activeHostId: nextHostId,
              updatedAt: now,
            })
            .where(eq(cinemaRooms.id, room.id));
        }

        let newActiveHostPublicId: string | null = null;
        if (nextHostId) {
          const [hostUser] = await tx
            .select({ publicId: users.publicId })
            .from(users)
            .where(eq(users.id, nextHostId))
            .limit(1);
          newActiveHostPublicId = hostUser?.publicId ?? null;
        }

        const recipientPublicIds = await this.getActiveRecipientPublicIdsInTx(tx, room.id);

        return {
          roomPublicId: room.publicId,
          left: updatedMembers.length > 0,
          newActiveHostPublicId,
          recipientPublicIds,
        };
      },
      this.db,
    );
  }

  async heartbeatRoom(
    actorUserId: string,
    roomPublicId: string,
    staleCutoff: Date,
    now: Date,
  ): Promise<{
    readonly room: CinemaRoomCoreRecord;
    readonly sweptUserPublicIds: readonly string[];
    readonly recipientPublicIds: readonly string[];
    readonly activeHostChanged: boolean;
  } | null> {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(and(eq(cinemaRooms.publicId, roomPublicId), eq(cinemaRooms.status, 'active')))
          .limit(1);

        if (!room) {
          return null;
        }

        const updated = await tx
          .update(cinemaRoomMembers)
          .set({ lastSeenAt: now })
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              eq(cinemaRoomMembers.userId, actorUserId),
              isNull(cinemaRoomMembers.leftAt),
              isNull(cinemaRoomMembers.kickedAt),
            ),
          )
          .returning({ id: cinemaRoomMembers.id });

        if (updated.length === 0) {
          return null;
        }

        await tx
          .update(cinemaRooms)
          .set({ lastActivityAt: now })
          .where(eq(cinemaRooms.id, room.id));

        const sweepResult = await tx.execute(
          sql`SELECT * FROM "public"."cinema_sweep_stale_members"(${room.id}::uuid, ${staleCutoff.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz)`,
        );
        const sweptIds = (sweepResult.rows as Array<{ readonly swept_user_id?: string }>)
          .map((r) => r.swept_user_id)
          .filter((id): id is string => typeof id === 'string');

        const sweptUserPublicIds: string[] = [];
        for (const uid of sweptIds) {
          const [u] = await tx
            .select({ publicId: users.publicId })
            .from(users)
            .where(eq(users.id, uid))
            .limit(1);
          if (u) {
            sweptUserPublicIds.push(u.publicId);
          }
        }

        const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, room.id);
        if (!snapshot) {
          return null;
        }

        return {
          room: snapshot.room,
          sweptUserPublicIds,
          recipientPublicIds: snapshot.members.map((m) => m.public_id),
          activeHostChanged: snapshot.room.activeHostId !== room.activeHostId,
        };
      },
      this.db,
    );
  }

  async endRoom(
    actorUserId: string,
    roomPublicId: string,
    now: Date,
  ): Promise<{
    readonly roomPublicId: string;
    readonly endedAt: Date;
    readonly recipientPublicIds: readonly string[];
  } | null> {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .limit(1);

        if (!room) {
          return null;
        }

        if (room.ownerId !== actorUserId) {
          return {
            roomPublicId: '__FORBIDDEN__',
            endedAt: now,
            recipientPublicIds: [],
          };
        }

        const recipientPublicIds = await this.getActiveRecipientPublicIdsInTx(tx, room.id);

        if (room.status === 'ended') {
          return {
            roomPublicId: room.publicId,
            endedAt: room.endedAt ?? now,
            recipientPublicIds,
          };
        }

        await tx
          .update(cinemaRooms)
          .set({
            status: 'ended',
            playbackState: 'paused',
            endedAt: now,
            updatedAt: now,
            stateVersion: sql`${cinemaRooms.stateVersion} + 1`,
          })
          .where(eq(cinemaRooms.id, room.id));

        await tx
          .update(cinemaRoomMembers)
          .set({
            leftAt: now,
            voiceJoined: false,
            voiceMuted: false,
            voiceJoinedAt: null,
          })
          .where(and(eq(cinemaRoomMembers.roomId, room.id), isNull(cinemaRoomMembers.leftAt)));

        return {
          roomPublicId: room.publicId,
          endedAt: now,
          recipientPublicIds,
        };
      },
      this.db,
    );
  }

  async kickMember(
    actorUserId: string,
    roomPublicId: string,
    targetPublicId: string,
    now: Date,
  ): Promise<
    | {
        readonly outcome: 'kicked';
        readonly roomPublicId: string;
        readonly targetPublicId: string;
        readonly newActiveHostPublicId: string | null;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'forbidden' | 'cannot_kick_self' | 'member_not_found' }
  > {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(and(eq(cinemaRooms.publicId, roomPublicId), eq(cinemaRooms.status, 'active')))
          .limit(1);

        if (!room) {
          return { outcome: 'not_found' as const };
        }
        if (room.ownerId !== actorUserId) {
          return { outcome: 'forbidden' as const };
        }

        const [targetUser] = await tx
          .select({ id: users.id, publicId: users.publicId })
          .from(users)
          .where(eq(users.publicId, targetPublicId))
          .limit(1);

        if (!targetUser) {
          return { outcome: 'member_not_found' as const };
        }
        if (targetUser.id === actorUserId) {
          return { outcome: 'cannot_kick_self' as const };
        }

        const updated = await tx
          .update(cinemaRoomMembers)
          .set({
            leftAt: now,
            kickedAt: now,
            kickedByUserId: actorUserId,
            voiceJoined: false,
            voiceMuted: false,
            voiceJoinedAt: null,
          })
          .where(
            and(eq(cinemaRoomMembers.roomId, room.id), eq(cinemaRoomMembers.userId, targetUser.id)),
          )
          .returning({ id: cinemaRoomMembers.id });

        if (updated.length === 0) {
          return { outcome: 'member_not_found' as const };
        }

        let nextHostId = room.activeHostId;
        if (room.activeHostId === targetUser.id) {
          nextHostId = room.ownerId;
          await tx
            .update(cinemaRooms)
            .set({ activeHostId: nextHostId, updatedAt: now })
            .where(eq(cinemaRooms.id, room.id));
        }

        const remainingPublicIds = await this.getActiveRecipientPublicIdsInTx(tx, room.id);
        const recipientPublicIds = Array.from(
          new Set([...remainingPublicIds, targetUser.publicId]),
        );

        let newActiveHostPublicId: string | null = null;
        if (nextHostId) {
          const [hostUser] = await tx
            .select({ publicId: users.publicId })
            .from(users)
            .where(eq(users.id, nextHostId))
            .limit(1);
          newActiveHostPublicId = hostUser?.publicId ?? null;
        }

        return {
          outcome: 'kicked' as const,
          roomPublicId: room.publicId,
          targetPublicId: targetUser.publicId,
          newActiveHostPublicId,
          recipientPublicIds,
        };
      },
      this.db,
    );
  }

  async updateRoomSettings(
    actorUserId: string,
    roomPublicId: string,
    params: {
      readonly title?: string;
      readonly visibility?: CinemaRoomVisibility;
      readonly controlMode?: CinemaRoomControlMode;
      readonly now: Date;
    },
  ): Promise<
    | {
        readonly outcome: 'updated';
        readonly room: CinemaRoomCoreRecord;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'forbidden' | 'room_ended' }
  > {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .limit(1);

        if (!room) {
          return { outcome: 'not_found' as const };
        }
        if (room.status !== 'active') {
          return { outcome: 'room_ended' as const };
        }
        if (room.ownerId !== actorUserId) {
          return { outcome: 'forbidden' as const };
        }

        await tx
          .update(cinemaRooms)
          .set({
            ...(params.title !== undefined ? { title: params.title } : {}),
            ...(params.visibility !== undefined ? { visibility: params.visibility } : {}),
            ...(params.controlMode !== undefined ? { controlMode: params.controlMode } : {}),
            stateVersion: sql`${cinemaRooms.stateVersion} + 1`,
            lastActivityAt: params.now,
            updatedAt: params.now,
          })
          .where(eq(cinemaRooms.id, room.id));

        const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, room.id);
        if (!snapshot) {
          return { outcome: 'not_found' as const };
        }

        return {
          outcome: 'updated' as const,
          room: snapshot.room,
          recipientPublicIds: snapshot.members.map((m) => m.public_id),
        };
      },
      this.db,
    );
  }

  async rotateInviteCode(
    actorUserId: string,
    roomPublicId: string,
    newInviteCode: string,
    now: Date,
  ): Promise<
    | {
        readonly outcome: 'rotated';
        readonly room: CinemaRoomCoreRecord;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'forbidden' | 'room_ended' | 'invite_code_collision' }
  > {
    try {
      return await withRlsContext(
        actorUserId,
        async (tx) => {
          const [room] = await tx
            .select()
            .from(cinemaRooms)
            .where(eq(cinemaRooms.publicId, roomPublicId))
            .limit(1);

          if (!room) {
            return { outcome: 'not_found' as const };
          }
          if (room.status !== 'active') {
            return { outcome: 'room_ended' as const };
          }
          if (room.ownerId !== actorUserId) {
            return { outcome: 'forbidden' as const };
          }

          await tx
            .update(cinemaRooms)
            .set({
              inviteCode: newInviteCode,
              stateVersion: sql`${cinemaRooms.stateVersion} + 1`,
              lastActivityAt: now,
              updatedAt: now,
            })
            .where(eq(cinemaRooms.id, room.id));

          const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, room.id);
          if (!snapshot) {
            return { outcome: 'not_found' as const };
          }

          return {
            outcome: 'rotated' as const,
            room: snapshot.room,
            recipientPublicIds: snapshot.members.map((m) => m.public_id),
          };
        },
        this.db,
      );
    } catch (error) {
      if (
        isPostgresUniqueViolation(error) &&
        extractPostgresConstraintName(error) === 'uq_cinema_rooms_active_invite_code'
      ) {
        return { outcome: 'invite_code_collision' };
      }
      throw error;
    }
  }

  async syncPlayback(
    actorUserId: string,
    roomPublicId: string,
    params: {
      readonly action:
        'play' | 'pause' | 'seek' | 'rate' | 'select_item' | 'report_duration' | 'track_ended';
      readonly itemPublicId?: string;
      readonly positionSec?: number;
      readonly playbackRate?: number;
      readonly durationSec?: number;
      readonly expectedStateVersion?: number;
      readonly now: Date;
    },
  ): Promise<
    | {
        readonly outcome: 'synced';
        readonly room: CinemaRoomCoreRecord;
        readonly deduplicated: boolean;
        readonly queueChanged: boolean;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'host_only' | 'room_ended' | 'item_not_found' }
  > {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .for('update')
          .limit(1);

        if (!room) {
          return { outcome: 'not_found' as const };
        }
        if (room.status !== 'active') {
          return { outcome: 'room_ended' as const };
        }

        const [member] = await tx
          .select({ id: cinemaRoomMembers.id })
          .from(cinemaRoomMembers)
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              eq(cinemaRoomMembers.userId, actorUserId),
              isNull(cinemaRoomMembers.leftAt),
              isNull(cinemaRoomMembers.kickedAt),
            ),
          )
          .limit(1);

        if (!member) {
          return { outcome: 'not_found' as const };
        }

        if (!canActorControlInRoom(actorUserId, room)) {
          return { outcome: 'host_only' as const };
        }

        // Handle lazy duration reporting from active host's YT.Player.getDuration().
        if (params.action === 'report_duration') {
          if (params.durationSec !== undefined && room.currentQueueItemId) {
            await tx
              .update(cinemaQueueItems)
              .set({ durationSec: params.durationSec })
              .where(
                and(
                  eq(cinemaQueueItems.id, room.currentQueueItemId),
                  isNull(cinemaQueueItems.durationSec),
                ),
              );
          }
          const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, room.id);
          if (!snapshot) {
            return { outcome: 'not_found' as const };
          }
          return {
            outcome: 'synced' as const,
            room: snapshot.room,
            deduplicated: false,
            queueChanged: params.durationSec !== undefined,
            recipientPublicIds: snapshot.members.map((m) => m.public_id),
          };
        }

        // Deduplicate concurrent `track_ended` triggers using `expectedStateVersion`.
        if (
          params.action === 'track_ended' &&
          params.expectedStateVersion !== undefined &&
          params.expectedStateVersion !== room.stateVersion
        ) {
          const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, room.id);
          if (!snapshot) {
            return { outcome: 'not_found' as const };
          }
          return {
            outcome: 'synced' as const,
            room: snapshot.room,
            deduplicated: true,
            queueChanged: false,
            recipientPublicIds: [],
          };
        }

        const computeCurrentPos = (): number => {
          if (params.positionSec !== undefined) {
            return Math.max(0, Math.min(86_400, params.positionSec));
          }
          if (room.playbackState === 'playing') {
            const elapsedSec = Math.max(
              0,
              (params.now.getTime() - room.playbackAnchorAt.getTime()) / 1000,
            );
            return Math.min(86_400, room.playbackAnchorSec + elapsedSec * room.playbackRate);
          }
          return room.playbackAnchorSec;
        };

        let nextItemId = room.currentQueueItemId;
        let nextState: CinemaPlaybackState = room.playbackState;
        let nextAnchorSec = computeCurrentPos();
        let nextRate = room.playbackRate;

        if (params.action === 'select_item') {
          if (!params.itemPublicId) {
            return { outcome: 'item_not_found' as const };
          }
          const [targetItem] = await tx
            .select({ id: cinemaQueueItems.id })
            .from(cinemaQueueItems)
            .where(
              and(
                eq(cinemaQueueItems.roomId, room.id),
                eq(cinemaQueueItems.publicId, params.itemPublicId),
              ),
            )
            .limit(1);
          if (!targetItem) {
            return { outcome: 'item_not_found' as const };
          }
          nextItemId = targetItem.id;
          nextAnchorSec = params.positionSec ?? 0;
          nextState = 'playing';
        } else if (params.action === 'track_ended') {
          const queueRows = await tx
            .select({ id: cinemaQueueItems.id, position: cinemaQueueItems.position })
            .from(cinemaQueueItems)
            .where(eq(cinemaQueueItems.roomId, room.id))
            .orderBy(asc(cinemaQueueItems.position));

          const currentIdx = queueRows.findIndex((q) => q.id === room.currentQueueItemId);
          const nextItem =
            currentIdx >= 0 && currentIdx + 1 < queueRows.length ? queueRows[currentIdx + 1] : null;
          if (nextItem) {
            nextItemId = nextItem.id;
            nextState = 'playing';
            nextAnchorSec = 0;
          } else {
            nextState = 'paused';
            nextAnchorSec = params.positionSec ?? nextAnchorSec;
          }
        } else if (params.action === 'play') {
          if (!nextItemId) {
            const [firstItem] = await tx
              .select({ id: cinemaQueueItems.id })
              .from(cinemaQueueItems)
              .where(eq(cinemaQueueItems.roomId, room.id))
              .orderBy(asc(cinemaQueueItems.position))
              .limit(1);
            if (!firstItem) {
              return { outcome: 'item_not_found' as const };
            }
            nextItemId = firstItem.id;
            nextAnchorSec = params.positionSec ?? 0;
          }
          nextState = 'playing';
        } else if (params.action === 'pause') {
          nextState = 'paused';
        } else if (params.action === 'seek') {
          nextAnchorSec = params.positionSec ?? nextAnchorSec;
        } else if (params.action === 'rate') {
          nextRate = params.playbackRate ?? room.playbackRate;
        }

        if (params.durationSec !== undefined && nextItemId) {
          await tx
            .update(cinemaQueueItems)
            .set({ durationSec: params.durationSec })
            .where(and(eq(cinemaQueueItems.id, nextItemId), isNull(cinemaQueueItems.durationSec)));
        }

        await tx
          .update(cinemaRooms)
          .set({
            currentQueueItemId: nextItemId,
            playbackState: nextState,
            playbackAnchorSec: nextAnchorSec,
            playbackAnchorAt: params.now,
            playbackRate: nextRate,
            stateVersion: sql`${cinemaRooms.stateVersion} + 1`,
            lastActivityAt: params.now,
            updatedAt: params.now,
          })
          .where(eq(cinemaRooms.id, room.id));

        const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, room.id);
        if (!snapshot) {
          return { outcome: 'not_found' as const };
        }

        return {
          outcome: 'synced' as const,
          room: snapshot.room,
          deduplicated: false,
          queueChanged: false,
          recipientPublicIds: snapshot.members.map((m) => m.public_id),
        };
      },
      this.db,
    );
  }

  async addQueueItem(
    actorUserId: string,
    roomPublicId: string,
    video: ResolvedVideoMetadata,
    now: Date,
  ): Promise<
    | {
        readonly outcome: 'added';
        readonly item: CinemaQueueItemRecord;
        readonly room: CinemaRoomCoreRecord;
        readonly autoSelected: boolean;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'room_ended' | 'queue_full' }
  > {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .for('update')
          .limit(1);

        if (!room) {
          return { outcome: 'not_found' as const };
        }
        if (room.status !== 'active') {
          return { outcome: 'room_ended' as const };
        }

        const [member] = await tx
          .select({ id: cinemaRoomMembers.id })
          .from(cinemaRoomMembers)
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              eq(cinemaRoomMembers.userId, actorUserId),
              isNull(cinemaRoomMembers.leftAt),
              isNull(cinemaRoomMembers.kickedAt),
            ),
          )
          .limit(1);

        if (!member) {
          return { outcome: 'not_found' as const };
        }

        const existingItems = await tx
          .select({ position: cinemaQueueItems.position })
          .from(cinemaQueueItems)
          .where(eq(cinemaQueueItems.roomId, room.id))
          .orderBy(desc(cinemaQueueItems.position));

        if (existingItems.length >= CINEMA_MAX_QUEUE_ITEMS) {
          return { outcome: 'queue_full' as const };
        }

        const nextPos = existingItems.length > 0 ? existingItems[0]!.position + 1 : 0;
        const itemId = generateUuidV7();
        const itemPublicId = generatePublicId();

        await tx.insert(cinemaQueueItems).values({
          id: itemId,
          publicId: itemPublicId,
          roomId: room.id,
          addedByUserId: actorUserId,
          sourceType: video.sourceType,
          sourceVideoId: video.sourceVideoId,
          title: video.title,
          channelName: video.channelName,
          thumbnailUrl: video.thumbnailUrl,
          durationSec: video.durationSec,
          position: nextPos,
          createdAt: now,
        });

        // In host_only mode on an idle room, ONLY the host/owner auto-selects; guest enqueues silently until host plays.
        const shouldAutoSelect =
          room.currentQueueItemId === null && canActorControlInRoom(actorUserId, room);

        await tx
          .update(cinemaRooms)
          .set({
            ...(shouldAutoSelect
              ? {
                  currentQueueItemId: itemId,
                  playbackState: 'paused' as const,
                  playbackAnchorSec: 0,
                  playbackAnchorAt: now,
                }
              : {}),
            stateVersion: sql`${cinemaRooms.stateVersion} + 1`,
            lastActivityAt: now,
            updatedAt: now,
          })
          .where(eq(cinemaRooms.id, room.id));

        const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, room.id);
        if (!snapshot) {
          return { outcome: 'not_found' as const };
        }
        const addedItem = snapshot.queue.find((q) => q.id === itemId);
        if (!addedItem) {
          throw new Error('Không thể tải lại video vừa thêm vào danh sách phát.');
        }

        return {
          outcome: 'added' as const,
          item: addedItem,
          room: snapshot.room,
          autoSelected: shouldAutoSelect,
          recipientPublicIds: snapshot.members.map((m) => m.public_id),
        };
      },
      this.db,
    );
  }

  async removeQueueItem(
    actorUserId: string,
    roomPublicId: string,
    itemPublicId: string,
    now: Date,
  ): Promise<
    | {
        readonly outcome: 'removed';
        readonly room: CinemaRoomCoreRecord;
        readonly playbackChanged: boolean;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'host_only' | 'room_ended' | 'item_not_found' }
  > {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .for('update')
          .limit(1);

        if (!room) {
          return { outcome: 'not_found' as const };
        }
        if (room.status !== 'active') {
          return { outcome: 'room_ended' as const };
        }

        const [member] = await tx
          .select({ id: cinemaRoomMembers.id })
          .from(cinemaRoomMembers)
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              eq(cinemaRoomMembers.userId, actorUserId),
              isNull(cinemaRoomMembers.leftAt),
              isNull(cinemaRoomMembers.kickedAt),
            ),
          )
          .limit(1);
        if (!member) {
          return { outcome: 'not_found' as const };
        }
        if (!canActorControlInRoom(actorUserId, room)) {
          return { outcome: 'host_only' as const };
        }

        const items = await tx
          .select({ id: cinemaQueueItems.id, publicId: cinemaQueueItems.publicId })
          .from(cinemaQueueItems)
          .where(eq(cinemaQueueItems.roomId, room.id))
          .orderBy(asc(cinemaQueueItems.position));

        const targetIndex = items.findIndex((i) => i.publicId === itemPublicId);
        if (targetIndex < 0) {
          return { outcome: 'item_not_found' as const };
        }

        const targetId = items[targetIndex]!.id;
        const remaining = items.filter((i) => i.id !== targetId);
        const { removingActive, nextActiveItemId } = resolveNextActiveQueueItemId({
          currentQueueItemId: room.currentQueueItemId,
          targetId,
          targetIndex,
          remainingIds: remaining.map((i) => i.id),
        });

        await tx.delete(cinemaQueueItems).where(eq(cinemaQueueItems.id, targetId));

        // Re-compact positions (deferred unique constraint handles atomic shift).
        for (let idx = 0; idx < remaining.length; idx += 1) {
          await tx
            .update(cinemaQueueItems)
            .set({ position: idx })
            .where(eq(cinemaQueueItems.id, remaining[idx]!.id));
        }

        await tx
          .update(cinemaRooms)
          .set({
            ...(removingActive
              ? {
                  currentQueueItemId: nextActiveItemId,
                  playbackState: nextActiveItemId ? ('paused' as const) : ('idle' as const),
                  playbackAnchorSec: 0,
                  playbackAnchorAt: now,
                }
              : {}),
            stateVersion: sql`${cinemaRooms.stateVersion} + 1`,
            lastActivityAt: now,
            updatedAt: now,
          })
          .where(eq(cinemaRooms.id, room.id));

        const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, room.id);
        if (!snapshot) {
          return { outcome: 'not_found' as const };
        }

        return {
          outcome: 'removed' as const,
          room: snapshot.room,
          playbackChanged: removingActive,
          recipientPublicIds: snapshot.members.map((m) => m.public_id),
        };
      },
      this.db,
    );
  }

  async reorderQueue(
    actorUserId: string,
    roomPublicId: string,
    orderedItemPublicIds: readonly string[],
    now: Date,
  ): Promise<
    | {
        readonly outcome: 'reordered';
        readonly room: CinemaRoomCoreRecord;
        readonly queue: readonly CinemaQueueItemRecord[];
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'host_only' | 'room_ended' | 'invalid_order' }
  > {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .for('update')
          .limit(1);

        if (!room) {
          return { outcome: 'not_found' as const };
        }
        if (room.status !== 'active') {
          return { outcome: 'room_ended' as const };
        }

        const [member] = await tx
          .select({ id: cinemaRoomMembers.id })
          .from(cinemaRoomMembers)
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              eq(cinemaRoomMembers.userId, actorUserId),
              isNull(cinemaRoomMembers.leftAt),
              isNull(cinemaRoomMembers.kickedAt),
            ),
          )
          .limit(1);
        if (!member) {
          return { outcome: 'not_found' as const };
        }
        if (!canActorControlInRoom(actorUserId, room)) {
          return { outcome: 'host_only' as const };
        }

        const currentItems = await tx
          .select({ id: cinemaQueueItems.id, publicId: cinemaQueueItems.publicId })
          .from(cinemaQueueItems)
          .where(eq(cinemaQueueItems.roomId, room.id));

        if (currentItems.length !== orderedItemPublicIds.length) {
          return { outcome: 'invalid_order' as const };
        }

        const idByPublicId = new Map(currentItems.map((i) => [i.publicId, i.id]));
        for (const pubId of orderedItemPublicIds) {
          if (!idByPublicId.has(pubId)) {
            return { outcome: 'invalid_order' as const };
          }
        }

        for (let idx = 0; idx < orderedItemPublicIds.length; idx += 1) {
          const itemId = idByPublicId.get(orderedItemPublicIds[idx]!)!;
          await tx
            .update(cinemaQueueItems)
            .set({ position: idx })
            .where(eq(cinemaQueueItems.id, itemId));
        }

        await tx
          .update(cinemaRooms)
          .set({
            stateVersion: sql`${cinemaRooms.stateVersion} + 1`,
            lastActivityAt: now,
            updatedAt: now,
          })
          .where(eq(cinemaRooms.id, room.id));

        const snapshot = await this.loadRoomSnapshotInTx(tx, actorUserId, room.id);
        if (!snapshot) {
          return { outcome: 'not_found' as const };
        }

        return {
          outcome: 'reordered' as const,
          room: snapshot.room,
          queue: snapshot.queue,
          recipientPublicIds: snapshot.members.map((m) => m.public_id),
        };
      },
      this.db,
    );
  }

  async listMessages(
    actorUserId: string,
    roomPublicId: string,
    afterSeq: number,
    limit: number,
  ): Promise<readonly CinemaChatMessageRecord[] | null> {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select({ id: cinemaRooms.id })
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .limit(1);

        if (!room) {
          return null;
        }

        const [member] = await tx
          .select({ id: cinemaRoomMembers.id })
          .from(cinemaRoomMembers)
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              eq(cinemaRoomMembers.userId, actorUserId),
              isNull(cinemaRoomMembers.leftAt),
              isNull(cinemaRoomMembers.kickedAt),
            ),
          )
          .limit(1);

        if (!member) {
          return null;
        }

        const rows =
          afterSeq > 0
            ? await tx
                .select({
                  id: cinemaChatMessages.id,
                  public_id: cinemaChatMessages.publicId,
                  seq: cinemaChatMessages.seq,
                  body: cinemaChatMessages.body,
                  flyAsDanmaku: cinemaChatMessages.flyAsDanmaku,
                  danmakuColor: cinemaChatMessages.danmakuColor,
                  danmakuPosition: cinemaChatMessages.danmakuPosition,
                  videoTimeSec: cinemaChatMessages.videoTimeSec,
                  createdAt: cinemaChatMessages.createdAt,
                  senderUserId: users.id,
                  senderPublicId: users.publicId,
                  senderHandle: users.handle,
                  senderFullName: users.fullName,
                  senderAvatarUrl: users.avatarUrl,
                })
                .from(cinemaChatMessages)
                .innerJoin(users, eq(users.id, cinemaChatMessages.senderId))
                .where(
                  and(eq(cinemaChatMessages.roomId, room.id), gt(cinemaChatMessages.seq, afterSeq)),
                )
                .orderBy(asc(cinemaChatMessages.seq))
                .limit(limit)
            : (
                await tx
                  .select({
                    id: cinemaChatMessages.id,
                    public_id: cinemaChatMessages.publicId,
                    seq: cinemaChatMessages.seq,
                    body: cinemaChatMessages.body,
                    flyAsDanmaku: cinemaChatMessages.flyAsDanmaku,
                    danmakuColor: cinemaChatMessages.danmakuColor,
                    danmakuPosition: cinemaChatMessages.danmakuPosition,
                    videoTimeSec: cinemaChatMessages.videoTimeSec,
                    createdAt: cinemaChatMessages.createdAt,
                    senderUserId: users.id,
                    senderPublicId: users.publicId,
                    senderHandle: users.handle,
                    senderFullName: users.fullName,
                    senderAvatarUrl: users.avatarUrl,
                  })
                  .from(cinemaChatMessages)
                  .innerJoin(users, eq(users.id, cinemaChatMessages.senderId))
                  .where(eq(cinemaChatMessages.roomId, room.id))
                  .orderBy(desc(cinemaChatMessages.seq))
                  .limit(limit)
              ).reverse();

        return rows.map((msg) => ({
          id: msg.id,
          public_id: msg.public_id,
          seq: msg.seq,
          body: msg.body,
          flyAsDanmaku: msg.flyAsDanmaku,
          danmakuColor: msg.danmakuColor,
          danmakuPosition: msg.danmakuPosition,
          videoTimeSec: msg.videoTimeSec,
          sender: {
            userId: msg.senderUserId,
            public_id: msg.senderPublicId,
            handle: msg.senderHandle,
            fullName: msg.senderFullName,
            avatarUrl: msg.senderAvatarUrl,
          },
          createdAt: msg.createdAt,
        }));
      },
      this.db,
    );
  }

  async createChatMessage(
    actorUserId: string,
    roomPublicId: string,
    params: {
      readonly body: string;
      readonly flyAsDanmaku: boolean;
      readonly danmakuColor: CinemaDanmakuColor;
      readonly danmakuPosition: CinemaDanmakuPosition;
      readonly videoTimeSec: number | null;
      readonly now: Date;
    },
  ): Promise<
    | {
        readonly outcome: 'created';
        readonly message: CinemaChatMessageRecord;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'room_ended' }
  > {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .for('update')
          .limit(1);

        if (!room) {
          return { outcome: 'not_found' as const };
        }
        if (room.status !== 'active') {
          return { outcome: 'room_ended' as const };
        }

        const [member] = await tx
          .select({ id: cinemaRoomMembers.id })
          .from(cinemaRoomMembers)
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              eq(cinemaRoomMembers.userId, actorUserId),
              isNull(cinemaRoomMembers.leftAt),
              isNull(cinemaRoomMembers.kickedAt),
            ),
          )
          .limit(1);

        if (!member) {
          return { outcome: 'not_found' as const };
        }

        const nextSeq = room.nextChatSeq + 1;
        await tx
          .update(cinemaRooms)
          .set({
            nextChatSeq: nextSeq,
            lastActivityAt: params.now,
          })
          .where(eq(cinemaRooms.id, room.id));

        const messageId = generateUuidV7();
        const messagePublicId = generatePublicId();

        await tx.insert(cinemaChatMessages).values({
          id: messageId,
          publicId: messagePublicId,
          roomId: room.id,
          senderId: actorUserId,
          seq: nextSeq,
          body: params.body,
          flyAsDanmaku: params.flyAsDanmaku,
          danmakuColor: params.danmakuColor,
          danmakuPosition: params.danmakuPosition,
          videoTimeSec: params.videoTimeSec,
          createdAt: params.now,
        });

        const [sender] = await tx
          .select({
            userId: users.id,
            public_id: users.publicId,
            handle: users.handle,
            fullName: users.fullName,
            avatarUrl: users.avatarUrl,
          })
          .from(users)
          .where(eq(users.id, actorUserId))
          .limit(1);

        if (!sender) {
          return { outcome: 'not_found' as const };
        }

        const recipientPublicIds = await this.getActiveRecipientPublicIdsInTx(tx, room.id);

        return {
          outcome: 'created' as const,
          message: {
            id: messageId,
            public_id: messagePublicId,
            seq: nextSeq,
            body: params.body,
            flyAsDanmaku: params.flyAsDanmaku,
            danmakuColor: params.danmakuColor,
            danmakuPosition: params.danmakuPosition,
            videoTimeSec: params.videoTimeSec,
            sender,
            createdAt: params.now,
          },
          recipientPublicIds,
        };
      },
      this.db,
    );
  }

  async getActiveMemberRecipientPublicIds(
    actorUserId: string,
    roomPublicId: string,
  ): Promise<{
    readonly roomPublicId: string;
    readonly recipientPublicIds: readonly string[];
  } | null> {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select({ id: cinemaRooms.id, publicId: cinemaRooms.publicId })
          .from(cinemaRooms)
          .where(and(eq(cinemaRooms.publicId, roomPublicId), eq(cinemaRooms.status, 'active')))
          .limit(1);

        if (!room) {
          return null;
        }

        const [member] = await tx
          .select({ id: cinemaRoomMembers.id })
          .from(cinemaRoomMembers)
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              eq(cinemaRoomMembers.userId, actorUserId),
              isNull(cinemaRoomMembers.leftAt),
              isNull(cinemaRoomMembers.kickedAt),
            ),
          )
          .limit(1);

        if (!member) {
          return null;
        }

        const recipientPublicIds = await this.getActiveRecipientPublicIdsInTx(tx, room.id);
        return { roomPublicId: room.publicId, recipientPublicIds };
      },
      this.db,
    );
  }

  async updateVoiceState(
    actorUserId: string,
    roomPublicId: string,
    params: {
      readonly voiceJoined: boolean;
      readonly voiceMuted?: boolean;
      readonly now: Date;
    },
  ): Promise<
    | {
        readonly outcome: 'updated';
        readonly roomPublicId: string;
        readonly voiceJoined: boolean;
        readonly voiceMuted: boolean;
        readonly activeHostPublicId: string | null;
        readonly recipientPublicIds: readonly string[];
      }
    | { readonly outcome: 'not_found' | 'room_ended' }
  > {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select()
          .from(cinemaRooms)
          .where(eq(cinemaRooms.publicId, roomPublicId))
          .limit(1);

        if (!room) {
          return { outcome: 'not_found' as const };
        }
        if (room.status !== 'active') {
          return { outcome: 'room_ended' as const };
        }

        const nextMuted = params.voiceJoined ? (params.voiceMuted ?? false) : false;

        const updated = await tx
          .update(cinemaRoomMembers)
          .set({
            voiceJoined: params.voiceJoined,
            voiceMuted: nextMuted,
            voiceJoinedAt: params.voiceJoined ? params.now : null,
            lastSeenAt: params.now,
          })
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              eq(cinemaRoomMembers.userId, actorUserId),
              isNull(cinemaRoomMembers.leftAt),
              isNull(cinemaRoomMembers.kickedAt),
            ),
          )
          .returning({ id: cinemaRoomMembers.id });

        if (updated.length === 0) {
          return { outcome: 'not_found' as const };
        }

        await tx
          .update(cinemaRooms)
          .set({ lastActivityAt: params.now })
          .where(eq(cinemaRooms.id, room.id));

        const recipientPublicIds = await this.getActiveRecipientPublicIdsInTx(tx, room.id);
        let activeHostPublicId: string | null = null;
        if (room.activeHostId) {
          const [host] = await tx
            .select({ publicId: users.publicId })
            .from(users)
            .where(eq(users.id, room.activeHostId))
            .limit(1);
          activeHostPublicId = host?.publicId ?? null;
        }

        return {
          outcome: 'updated' as const,
          roomPublicId: room.publicId,
          voiceJoined: params.voiceJoined,
          voiceMuted: nextMuted,
          activeHostPublicId,
          recipientPublicIds,
        };
      },
      this.db,
    );
  }

  async verifyVoiceSignalTarget(
    actorUserId: string,
    roomPublicId: string,
    targetPublicId: string,
  ): Promise<{ readonly roomPublicId: string; readonly targetPublicId: string } | null> {
    return withRlsContext(
      actorUserId,
      async (tx) => {
        const [room] = await tx
          .select({ id: cinemaRooms.id, publicId: cinemaRooms.publicId })
          .from(cinemaRooms)
          .where(and(eq(cinemaRooms.publicId, roomPublicId), eq(cinemaRooms.status, 'active')))
          .limit(1);

        if (!room) {
          return null;
        }

        const voiceMembers = await tx
          .select({
            userId: cinemaRoomMembers.userId,
            publicId: users.publicId,
          })
          .from(cinemaRoomMembers)
          .innerJoin(users, eq(users.id, cinemaRoomMembers.userId))
          .where(
            and(
              eq(cinemaRoomMembers.roomId, room.id),
              isNull(cinemaRoomMembers.leftAt),
              isNull(cinemaRoomMembers.kickedAt),
              eq(cinemaRoomMembers.voiceJoined, true),
            ),
          );

        const actorInVoice = voiceMembers.some((m) => m.userId === actorUserId);
        const target = voiceMembers.find(
          (m) => m.publicId === targetPublicId && m.userId !== actorUserId,
        );
        if (!actorInVoice || !target) {
          return null;
        }

        return { roomPublicId: room.publicId, targetPublicId: target.publicId };
      },
      this.db,
    );
  }

  async evictActiveMembersOnBlockInTx(
    tx: DatabaseTransaction,
    blockerId: string,
    blockedId: string,
    now: Date,
  ): Promise<readonly CinemaBlockEvictionRecord[]> {
    await applyRlsSessionContext(tx, blockerId);
    const result = await tx.execute(
      sql`SELECT * FROM "public"."cinema_evict_on_block"(${blockerId}::uuid, ${blockedId}::uuid, ${now.toISOString()}::timestamptz)`,
    );

    const rows = result.rows as Array<{
      readonly room_public_id: string;
      readonly evicted_user_public_id: string;
      readonly new_active_host_public_id: string | null;
      readonly remaining_member_public_ids: readonly string[] | null;
    }>;

    return rows.map((row) => ({
      roomPublicId: row.room_public_id,
      evictedUserPublicId: row.evicted_user_public_id,
      newActiveHostPublicId: row.new_active_host_public_id ?? null,
      remainingMemberPublicIds: Array.isArray(row.remaining_member_public_ids)
        ? row.remaining_member_public_ids
        : [],
    }));
  }

  async runMaintenanceCleanup(
    idleCutoff: Date,
    purgeCutoff: Date,
    limit: number,
  ): Promise<CinemaCleanupStatsRecord> {
    const result = await this.db.execute(
      sql`SELECT * FROM "public"."cinema_cleanup_expired_rooms"(${idleCutoff.toISOString()}::timestamptz, ${purgeCutoff.toISOString()}::timestamptz, ${limit}::integer)`,
    );
    const row = result.rows[0] as
      { readonly closed_idle_count?: number; readonly purged_ended_count?: number } | undefined;

    return {
      closedIdleCount: Number(row?.closed_idle_count ?? 0),
      purgedEndedCount: Number(row?.purged_ended_count ?? 0),
    };
  }
}
