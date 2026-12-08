import 'server-only';

import { randomBytes } from 'node:crypto';

import {
  extractYoutubeVideoId,
  getVideoMetadataProvider,
  type VideoMetadataProvider,
} from '@/core/cinema';
import { generatePublicId } from '@/core/crypto/id';
import type { DatabaseTransaction } from '@/core/db';
import type {
  CinemaDanmakuPosition,
  CinemaPlaybackState,
  CinemaRoomControlMode,
  CinemaRoomStatus,
  CinemaRoomVisibility,
  CinemaVideoSource,
} from '@/core/db/schema/enums';
import { logger } from '@/core/logger';
import {
  getRealtimeProvider,
  type RealtimeEventName,
  type RealtimeProvider,
} from '@/core/realtime';
import { getRateLimiter, type RateLimitRule, type RateLimiter } from '@/core/redis';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { CinemaDomainError } from '@/modules/cinema/cinema.errors';
import { CINEMA_MESSAGES } from '@/modules/cinema/cinema.messages';
import { assertCinemaAuthorized, canControlCinemaPlayback } from '@/modules/cinema/cinema.policy';
import {
  CinemaRepository,
  type CinemaChatMessageRecord,
  type CinemaCleanupStatsRecord,
  type CinemaLobbyRoomRecord,
  type CinemaMemberRecord,
  type CinemaQueueItemRecord,
  type CinemaRepositoryLike,
  type CinemaRoomCoreRecord,
  type CinemaRoomSnapshotRecord,
  type CinemaUserSummaryRecord,
} from '@/modules/cinema/cinema.repository';
import {
  CINEMA_ENDED_ROOM_PURGE_MS,
  CINEMA_IDLE_ROOM_EXPIRE_MS,
  CINEMA_INVITE_CODE_ALPHABET,
  CINEMA_INVITE_CODE_LENGTH,
  CINEMA_MEMBER_STALE_MS,
  CINEMA_RATE_LIMITS,
  addCinemaQueueItemInputSchema,
  cinemaMessagesQuerySchema,
  cinemaPublicIdParamSchema,
  createCinemaRoomInputSchema,
  joinCinemaByCodeInputSchema,
  joinCinemaRoomInputSchema,
  reorderCinemaQueueInputSchema,
  sendCinemaChatInputSchema,
  sendCinemaReactionInputSchema,
  sendCinemaVoiceSignalInputSchema,
  syncCinemaPlaybackInputSchema,
  updateCinemaRoomSettingsInputSchema,
  updateCinemaVoiceStateInputSchema,
  type CinemaReactionEmoji,
} from '@/modules/cinema/cinema.schemas';

export interface CinemaUserDto {
  readonly public_id: string;
  readonly handle: string;
  readonly fullName: string;
  readonly avatarUrl: string | null;
}

export interface CinemaMemberDto extends CinemaUserDto {
  readonly isOwner: boolean;
  readonly isActiveHost: boolean;
  readonly joinedAt: string;
  readonly voiceJoined: boolean;
  readonly voiceMuted: boolean;
}

export interface CinemaQueueItemDto {
  readonly public_id: string;
  readonly sourceType: CinemaVideoSource;
  readonly sourceVideoId: string;
  readonly title: string;
  readonly channelName: string | null;
  readonly thumbnailUrl: string | null;
  readonly durationSec: number | null;
  readonly position: number;
  readonly addedBy: CinemaUserDto;
  readonly createdAt: string;
}

export interface CinemaChatMessageDto {
  readonly public_id: string;
  readonly seq: number;
  readonly body: string;
  readonly flyAsDanmaku: boolean;
  readonly danmakuColor: string;
  readonly danmakuPosition: CinemaDanmakuPosition;
  readonly videoTimeSec: number | null;
  readonly sender: CinemaUserDto;
  readonly createdAt: string;
}

export interface CinemaRoomDto {
  readonly public_id: string;
  readonly ownerPublicId: string;
  readonly activeHostPublicId: string | null;
  readonly title: string;
  readonly visibility: CinemaRoomVisibility;
  readonly controlMode: CinemaRoomControlMode;
  readonly status: CinemaRoomStatus;
  readonly inviteCode: string;
  readonly maxParticipants: number;
  readonly currentQueueItemPublicId: string | null;
  readonly playbackState: CinemaPlaybackState;
  readonly playbackAnchorSec: number;
  readonly playbackAnchorAtMs: number;
  readonly playbackRate: number;
  readonly stateVersion: number;
  readonly nextChatSeq: number;
  readonly lastActivityAt: string;
  readonly createdAt: string;
  readonly endedAt: string | null;
}

export interface CinemaRoomSnapshotDto {
  readonly room: CinemaRoomDto;
  readonly owner: CinemaUserDto;
  readonly members: readonly CinemaMemberDto[];
  readonly queue: readonly CinemaQueueItemDto[];
  readonly recentMessages: readonly CinemaChatMessageDto[];
  readonly canControlPlayback: boolean;
  readonly isOwner: boolean;
  readonly serverNowMs: number;
}

export interface CinemaLobbyRoomDto {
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
  readonly owner: CinemaUserDto;
  readonly activeMemberAvatars: readonly CinemaUserDto[];
  readonly lastActivityAt: string;
  readonly createdAt: string;
}

export interface PendingCinemaRealtimeDispatch {
  readonly recipientPublicId: string;
  readonly event: RealtimeEventName;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface CinemaServiceDependencies {
  readonly repository?: CinemaRepositoryLike;
  readonly realtimeProvider?: RealtimeProvider;
  readonly rateLimiter?: RateLimiter;
  readonly metadataProvider?: VideoMetadataProvider;
  readonly now?: () => Date;
  readonly generateInviteCode?: () => string;
}

export function generateCinemaInviteCode(): string {
  const bytes = randomBytes(CINEMA_INVITE_CODE_LENGTH);
  let code = '';
  for (let i = 0; i < CINEMA_INVITE_CODE_LENGTH; i += 1) {
    code += CINEMA_INVITE_CODE_ALPHABET[bytes[i]! % CINEMA_INVITE_CODE_ALPHABET.length];
  }
  return code;
}

function toUserDto(record: CinemaUserSummaryRecord): CinemaUserDto {
  return {
    public_id: record.public_id,
    handle: record.handle,
    fullName: record.fullName,
    avatarUrl: record.avatarUrl,
  };
}

function toMemberDto(record: CinemaMemberRecord): CinemaMemberDto {
  return {
    public_id: record.public_id,
    handle: record.handle,
    fullName: record.fullName,
    avatarUrl: record.avatarUrl,
    isOwner: record.isOwner,
    isActiveHost: record.isActiveHost,
    joinedAt: record.joinedAt.toISOString(),
    voiceJoined: record.voiceJoined,
    voiceMuted: record.voiceMuted,
  };
}

function toQueueItemDto(record: CinemaQueueItemRecord): CinemaQueueItemDto {
  return {
    public_id: record.public_id,
    sourceType: record.sourceType,
    sourceVideoId: record.sourceVideoId,
    title: record.title,
    channelName: record.channelName,
    thumbnailUrl: record.thumbnailUrl,
    durationSec: record.durationSec,
    position: record.position,
    addedBy: toUserDto(record.addedBy),
    createdAt: record.createdAt.toISOString(),
  };
}

function toChatMessageDto(record: CinemaChatMessageRecord): CinemaChatMessageDto {
  return {
    public_id: record.public_id,
    seq: record.seq,
    body: record.body,
    flyAsDanmaku: record.flyAsDanmaku,
    danmakuColor: record.danmakuColor,
    danmakuPosition: record.danmakuPosition,
    videoTimeSec: record.videoTimeSec,
    sender: toUserDto(record.sender),
    createdAt: record.createdAt.toISOString(),
  };
}

function toRoomDto(record: CinemaRoomCoreRecord): CinemaRoomDto {
  return {
    public_id: record.public_id,
    ownerPublicId: record.ownerPublicId,
    activeHostPublicId: record.activeHostPublicId,
    title: record.title,
    visibility: record.visibility,
    controlMode: record.controlMode,
    status: record.status,
    inviteCode: record.inviteCode,
    maxParticipants: record.maxParticipants,
    currentQueueItemPublicId: record.currentQueueItemPublicId,
    playbackState: record.playbackState,
    playbackAnchorSec: record.playbackAnchorSec,
    playbackAnchorAtMs: record.playbackAnchorAt.getTime(),
    playbackRate: record.playbackRate,
    stateVersion: record.stateVersion,
    nextChatSeq: record.nextChatSeq,
    lastActivityAt: record.lastActivityAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
    endedAt: record.endedAt ? record.endedAt.toISOString() : null,
  };
}

function toSnapshotDto(
  record: CinemaRoomSnapshotRecord,
  actorUserId: string,
  nowMs: number,
): CinemaRoomSnapshotDto {
  return {
    room: toRoomDto(record.room),
    owner: toUserDto(record.owner),
    members: record.members.map(toMemberDto),
    queue: record.queue.map(toQueueItemDto),
    recentMessages: record.recentMessages.map(toChatMessageDto),
    canControlPlayback: canControlCinemaPlayback(actorUserId, {
      ownerId: record.room.ownerId,
      activeHostId: record.room.activeHostId,
      controlMode: record.room.controlMode,
      isActiveMember: record.isActorActiveMember,
    }),
    isOwner: record.room.ownerId === actorUserId,
    serverNowMs: nowMs,
  };
}

function toLobbyRoomDto(record: CinemaLobbyRoomRecord): CinemaLobbyRoomDto {
  return {
    public_id: record.public_id,
    title: record.title,
    visibility: record.visibility,
    controlMode: record.controlMode,
    inviteCode: record.inviteCode,
    maxParticipants: record.maxParticipants,
    activeMemberCount: record.activeMemberCount,
    voiceActiveCount: record.voiceActiveCount,
    playbackState: record.playbackState,
    currentVideoTitle: record.currentVideoTitle,
    currentThumbnailUrl: record.currentThumbnailUrl,
    owner: toUserDto(record.owner),
    activeMemberAvatars: record.activeMemberAvatars.map(toUserDto),
    lastActivityAt: record.lastActivityAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
  };
}

function parseRoomPublicIdOrThrowNotFound(raw: string): string {
  const parsed = cinemaPublicIdParamSchema.safeParse(raw);
  if (!parsed.success) {
    throw new CinemaDomainError({
      status: 404,
      code: 'NOT_FOUND',
      message: CINEMA_MESSAGES.notFound,
    });
  }
  return parsed.data;
}

export class CinemaService {
  private readonly repository: CinemaRepositoryLike;
  private readonly realtimeProvider: RealtimeProvider;
  private readonly rateLimiter: RateLimiter;
  private readonly metadataProvider: VideoMetadataProvider;
  private readonly now: () => Date;
  private readonly makeInviteCode: () => string;

  constructor(deps: CinemaServiceDependencies = {}) {
    this.repository = deps.repository ?? new CinemaRepository();
    this.realtimeProvider = deps.realtimeProvider ?? getRealtimeProvider();
    this.rateLimiter = deps.rateLimiter ?? getRateLimiter();
    this.metadataProvider = deps.metadataProvider ?? getVideoMetadataProvider();
    this.now = deps.now ?? (() => new Date());
    this.makeInviteCode = deps.generateInviteCode ?? generateCinemaInviteCode;
  }

  private async consumeRateLimitOrThrow(key: string, rule: RateLimitRule): Promise<void> {
    const result = await this.rateLimiter.consume(key, rule);
    if (!result.allowed) {
      throw new CinemaDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: CINEMA_MESSAGES.rateLimited,
        retryAfterSeconds: Math.max(1, result.retryAfterSeconds),
      });
    }
  }

  private async publishFanOut(
    recipients: readonly string[],
    event: RealtimeEventName,
    payload: Record<string, unknown>,
    excludePublicId?: string,
  ): Promise<void> {
    const uniqueTargets = Array.from(new Set(recipients)).filter(
      (pubId) => pubId && pubId !== excludePublicId,
    );
    if (uniqueTargets.length === 0) {
      return;
    }

    await Promise.allSettled(
      uniqueTargets.map(async (recipientPublicId) => {
        try {
          await this.realtimeProvider.publishToUser(recipientPublicId, event, payload);
        } catch (error) {
          logger.warn(
            {
              component: 'cinema-service',
              event: 'realtime_publish_failed',
              realtimeEvent: event,
              errorName: error instanceof Error ? error.name : 'Error',
            },
            'Không thể phát sự kiện phòng chiếu thời gian thực',
          );
        }
      }),
    );
  }

  async dispatchPendingRealtimeEvents(
    dispatches: readonly PendingCinemaRealtimeDispatch[],
  ): Promise<void> {
    if (dispatches.length === 0) {
      return;
    }
    await Promise.allSettled(
      dispatches.map(async (item) => {
        try {
          await this.realtimeProvider.publishToUser(item.recipientPublicId, item.event, {
            ...item.payload,
          });
        } catch (error) {
          logger.warn(
            {
              component: 'cinema-service',
              event: 'pending_realtime_dispatch_failed',
              realtimeEvent: item.event,
              errorName: error instanceof Error ? error.name : 'Error',
            },
            'Không thể phát sự kiện phòng chiếu sau khi chặn',
          );
        }
      }),
    );
  }

  getServerTime(principal: AuthenticatedPrincipal | null): { readonly serverNowMs: number } {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    return { serverNowMs: this.now().getTime() };
  }

  async listLobby(principal: AuthenticatedPrincipal | null): Promise<{
    readonly myActiveRoom: CinemaLobbyRoomDto | null;
    readonly friendRooms: readonly CinemaLobbyRoomDto[];
    readonly serverNowMs: number;
  }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const now = this.now();
    const staleCutoff = new Date(now.getTime() - CINEMA_MEMBER_STALE_MS);
    const idleCutoff = new Date(now.getTime() - CINEMA_IDLE_ROOM_EXPIRE_MS);

    const { myActiveRoom, friendRooms } = await this.repository.listLobbyRooms(
      principal.user.id,
      staleCutoff,
      idleCutoff,
      now,
    );

    return {
      myActiveRoom: myActiveRoom ? toLobbyRoomDto(myActiveRoom) : null,
      friendRooms: friendRooms.map(toLobbyRoomDto),
      serverNowMs: now.getTime(),
    };
  }

  async createRoom(
    principal: AuthenticatedPrincipal | null,
    rawBody: unknown,
  ): Promise<CinemaRoomSnapshotDto> {
    assertCinemaAuthorized(principal, 'cinema:room:create');
    await this.consumeRateLimitOrThrow(
      `cinema:create:${principal.user.id}`,
      CINEMA_RATE_LIMITS.createRoomByUser,
    );

    const input = createCinemaRoomInputSchema.parse(rawBody);
    const now = this.now();
    const idleCutoff = new Date(now.getTime() - CINEMA_IDLE_ROOM_EXPIRE_MS);

    let initialVideo = null;
    if (input.initialYoutubeUrl) {
      const videoId = extractYoutubeVideoId(input.initialYoutubeUrl);
      if (!videoId) {
        throw new CinemaDomainError({
          status: 400,
          code: 'VALIDATION_ERROR',
          message: CINEMA_MESSAGES.invalidYoutubeUrl,
        });
      }
      initialVideo = await this.metadataProvider.resolveYoutubeMetadata(videoId);
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const inviteCode = this.makeInviteCode();
      const created = await this.repository.createRoom(principal.user.id, {
        title: input.title,
        visibility: input.visibility,
        controlMode: input.controlMode,
        inviteCode,
        initialVideo,
        idleCutoff,
        now,
      });

      if (created.outcome === 'invite_code_collision') {
        continue;
      }

      if (created.outcome === 'active_room_exists') {
        throw new CinemaDomainError({
          status: 409,
          code: 'CINEMA_ACTIVE_ROOM_EXISTS',
          message: CINEMA_MESSAGES.activeRoomExists,
          activeRoomPublicId: created.activeRoomPublicId,
        });
      }

      return toSnapshotDto(created.snapshot, principal.user.id, now.getTime());
    }

    throw new CinemaDomainError({
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Không thể khởi tạo mã mời phòng chiếu. Vui lòng thử lại.',
    });
  }

  async joinRoomByCode(
    principal: AuthenticatedPrincipal | null,
    rawBody: unknown,
  ): Promise<CinemaRoomSnapshotDto> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    await this.consumeRateLimitOrThrow(
      `cinema:join-code:${principal.user.id}`,
      CINEMA_RATE_LIMITS.joinByCodeByUser,
    );

    const input = joinCinemaByCodeInputSchema.parse(rawBody);
    return this.executeJoin(principal, null, input.inviteCode);
  }

  async joinRoom(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawBody: unknown,
  ): Promise<CinemaRoomSnapshotDto> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    const input = joinCinemaRoomInputSchema.parse(rawBody ?? {});

    if (input.inviteCode) {
      await this.consumeRateLimitOrThrow(
        `cinema:join-code:${principal.user.id}`,
        CINEMA_RATE_LIMITS.joinByCodeByUser,
      );
    }

    return this.executeJoin(principal, roomPublicId, input.inviteCode ?? null);
  }

  private async executeJoin(
    principal: AuthenticatedPrincipal,
    roomPublicId: string | null,
    inviteCode: string | null,
  ): Promise<CinemaRoomSnapshotDto> {
    const now = this.now();
    const staleCutoff = new Date(now.getTime() - CINEMA_MEMBER_STALE_MS);

    const admitted = await this.repository.admitMember(principal.user.id, {
      roomPublicId,
      inviteCode,
      staleCutoff,
      now,
    });

    if (admitted.outcome === 'not_found') {
      throw new CinemaDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: CINEMA_MESSAGES.notFound,
      });
    }

    if (admitted.outcome === 'room_full') {
      throw new CinemaDomainError({
        status: 409,
        code: 'CINEMA_ROOM_FULL',
        message: CINEMA_MESSAGES.roomFull,
      });
    }

    if (!admitted.wasAlreadyActive) {
      await this.publishFanOut(
        admitted.recipientPublicIds,
        'cinema.member.changed',
        {
          roomPublicId: admitted.snapshot.room.public_id,
          action: 'joined',
          memberPublicId: principal.user.publicId,
          activeHostPublicId: admitted.activeHostPublicId,
        },
        principal.user.publicId,
      );
    }

    return toSnapshotDto(admitted.snapshot, principal.user.id, now.getTime());
  }

  async getRoomSnapshot(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
  ): Promise<CinemaRoomSnapshotDto> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    const now = this.now();
    const staleCutoff = new Date(now.getTime() - CINEMA_MEMBER_STALE_MS);

    const snapshot = await this.repository.getRoomSnapshot(
      principal.user.id,
      roomPublicId,
      staleCutoff,
      now,
    );

    if (!snapshot) {
      throw new CinemaDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: CINEMA_MESSAGES.notFound,
      });
    }

    if (snapshot.room.status !== 'active') {
      if (snapshot.room.ownerId !== principal.user.id) {
        throw new CinemaDomainError({
          status: 409,
          code: 'CINEMA_ROOM_ENDED',
          message: CINEMA_MESSAGES.roomEnded,
        });
      }
    }

    return toSnapshotDto(snapshot, principal.user.id, now.getTime());
  }

  async leaveRoom(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
  ): Promise<{ readonly left: boolean; readonly serverNowMs: number }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    const now = this.now();

    const result = await this.repository.leaveRoom(principal.user.id, roomPublicId, now);
    if (!result) {
      return { left: false, serverNowMs: now.getTime() };
    }

    if (result.left) {
      await this.publishFanOut(
        result.recipientPublicIds,
        'cinema.member.changed',
        {
          roomPublicId: result.roomPublicId,
          action: 'left',
          memberPublicId: principal.user.publicId,
          activeHostPublicId: result.newActiveHostPublicId,
        },
        principal.user.publicId,
      );
    }

    return { left: result.left, serverNowMs: now.getTime() };
  }

  async heartbeatRoom(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
  ): Promise<{ readonly ok: true; readonly stateVersion: number; readonly serverNowMs: number }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:hb:${principal.user.id}:${roomPublicId}`,
      CINEMA_RATE_LIMITS.heartbeatByUser,
    );

    const now = this.now();
    const staleCutoff = new Date(now.getTime() - CINEMA_MEMBER_STALE_MS);

    const result = await this.repository.heartbeatRoom(
      principal.user.id,
      roomPublicId,
      staleCutoff,
      now,
    );

    if (!result) {
      throw new CinemaDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: CINEMA_MESSAGES.notFound,
      });
    }

    for (const sweptPublicId of result.sweptUserPublicIds) {
      await this.publishFanOut(result.recipientPublicIds, 'cinema.member.changed', {
        roomPublicId: result.room.public_id,
        action: 'left',
        memberPublicId: sweptPublicId,
        activeHostPublicId: result.room.activeHostPublicId,
      });
    }

    return {
      ok: true,
      stateVersion: result.room.stateVersion,
      serverNowMs: now.getTime(),
    };
  }

  async endRoom(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
  ): Promise<{ readonly ended: true; readonly endedAt: string; readonly serverNowMs: number }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    const now = this.now();

    const result = await this.repository.endRoom(principal.user.id, roomPublicId, now);
    if (!result) {
      throw new CinemaDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: CINEMA_MESSAGES.notFound,
      });
    }

    if (result.roomPublicId === '__FORBIDDEN__') {
      throw new CinemaDomainError({
        status: 403,
        code: 'FORBIDDEN',
        message: CINEMA_MESSAGES.ownerOnly,
      });
    }

    await this.publishFanOut(result.recipientPublicIds, 'cinema.room.ended', {
      roomPublicId: result.roomPublicId,
      endedAt: result.endedAt.toISOString(),
    });

    return {
      ended: true,
      endedAt: result.endedAt.toISOString(),
      serverNowMs: now.getTime(),
    };
  }

  async kickMember(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawTargetPublicId: string,
  ): Promise<{ readonly kicked: true; readonly serverNowMs: number }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    const targetPublicId = parseRoomPublicIdOrThrowNotFound(rawTargetPublicId);
    const now = this.now();

    const result = await this.repository.kickMember(
      principal.user.id,
      roomPublicId,
      targetPublicId,
      now,
    );

    if (result.outcome !== 'kicked') {
      if (result.outcome === 'not_found') {
        throw new CinemaDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: CINEMA_MESSAGES.notFound,
        });
      }
      if (result.outcome === 'forbidden') {
        throw new CinemaDomainError({
          status: 403,
          code: 'FORBIDDEN',
          message: CINEMA_MESSAGES.ownerOnly,
        });
      }
      if (result.outcome === 'cannot_kick_self') {
        throw new CinemaDomainError({
          status: 400,
          code: 'VALIDATION_ERROR',
          message: CINEMA_MESSAGES.cannotKickSelf,
        });
      }
      throw new CinemaDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: CINEMA_MESSAGES.memberNotFound,
      });
    }

    await this.publishFanOut(result.recipientPublicIds, 'cinema.member.changed', {
      roomPublicId: result.roomPublicId,
      action: 'kicked',
      memberPublicId: result.targetPublicId,
      activeHostPublicId: result.newActiveHostPublicId,
    });

    return { kicked: true, serverNowMs: now.getTime() };
  }

  async updateRoomSettings(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawBody: unknown,
  ): Promise<{ readonly room: CinemaRoomDto; readonly serverNowMs: number }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:settings:${principal.user.id}`,
      CINEMA_RATE_LIMITS.settingsByUser,
    );

    const input = updateCinemaRoomSettingsInputSchema.parse(rawBody);
    const now = this.now();

    const result = await this.repository.updateRoomSettings(principal.user.id, roomPublicId, {
      title: input.title,
      visibility: input.visibility,
      controlMode: input.controlMode,
      now,
    });

    if (result.outcome !== 'updated') {
      if (result.outcome === 'not_found') {
        throw new CinemaDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: CINEMA_MESSAGES.notFound,
        });
      }
      if (result.outcome === 'room_ended') {
        throw new CinemaDomainError({
          status: 409,
          code: 'CINEMA_ROOM_ENDED',
          message: CINEMA_MESSAGES.roomEnded,
        });
      }
      throw new CinemaDomainError({
        status: 403,
        code: 'FORBIDDEN',
        message: CINEMA_MESSAGES.ownerOnly,
      });
    }

    const roomDto = toRoomDto(result.room);
    await this.publishFanOut(result.recipientPublicIds, 'cinema.room.updated', {
      roomPublicId: roomDto.public_id,
      title: roomDto.title,
      visibility: roomDto.visibility,
      controlMode: roomDto.controlMode,
      activeHostPublicId: roomDto.activeHostPublicId,
      stateVersion: roomDto.stateVersion,
    });

    return { room: roomDto, serverNowMs: now.getTime() };
  }

  async rotateInviteCode(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
  ): Promise<{ readonly room: CinemaRoomDto; readonly serverNowMs: number }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:settings:${principal.user.id}`,
      CINEMA_RATE_LIMITS.settingsByUser,
    );

    const now = this.now();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const nextCode = this.makeInviteCode();
      const result = await this.repository.rotateInviteCode(
        principal.user.id,
        roomPublicId,
        nextCode,
        now,
      );

      if (result.outcome !== 'rotated') {
        if (result.outcome === 'invite_code_collision') {
          continue;
        }
        if (result.outcome === 'not_found') {
          throw new CinemaDomainError({
            status: 404,
            code: 'NOT_FOUND',
            message: CINEMA_MESSAGES.notFound,
          });
        }
        if (result.outcome === 'room_ended') {
          throw new CinemaDomainError({
            status: 409,
            code: 'CINEMA_ROOM_ENDED',
            message: CINEMA_MESSAGES.roomEnded,
          });
        }
        throw new CinemaDomainError({
          status: 403,
          code: 'FORBIDDEN',
          message: CINEMA_MESSAGES.ownerOnly,
        });
      }

      const roomDto = toRoomDto(result.room);
      await this.publishFanOut(result.recipientPublicIds, 'cinema.room.updated', {
        roomPublicId: roomDto.public_id,
        title: roomDto.title,
        visibility: roomDto.visibility,
        controlMode: roomDto.controlMode,
        activeHostPublicId: roomDto.activeHostPublicId,
        stateVersion: roomDto.stateVersion,
      });

      return { room: roomDto, serverNowMs: now.getTime() };
    }

    throw new CinemaDomainError({
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Không thể tạo mã mời mới. Vui lòng thử lại.',
    });
  }

  async syncPlayback(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawBody: unknown,
  ): Promise<{
    readonly room: CinemaRoomDto;
    readonly deduplicated: boolean;
    readonly serverNowMs: number;
  }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:playback:${principal.user.id}:${roomPublicId}`,
      CINEMA_RATE_LIMITS.playbackByUser,
    );

    const input = syncCinemaPlaybackInputSchema.parse(rawBody);
    const now = this.now();

    const result = await this.repository.syncPlayback(principal.user.id, roomPublicId, {
      action: input.action,
      itemPublicId: input.itemPublicId,
      positionSec: input.positionSec,
      playbackRate: input.playbackRate,
      durationSec: input.durationSec,
      expectedStateVersion: input.expectedStateVersion,
      now,
    });

    if (result.outcome !== 'synced') {
      if (result.outcome === 'not_found' || result.outcome === 'item_not_found') {
        throw new CinemaDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: CINEMA_MESSAGES.notFound,
        });
      }
      if (result.outcome === 'room_ended') {
        throw new CinemaDomainError({
          status: 409,
          code: 'CINEMA_ROOM_ENDED',
          message: CINEMA_MESSAGES.roomEnded,
        });
      }
      throw new CinemaDomainError({
        status: 403,
        code: 'CINEMA_HOST_CONTROL_ONLY',
        message: CINEMA_MESSAGES.hostControlOnly,
      });
    }

    const roomDto = toRoomDto(result.room);
    if (!result.deduplicated) {
      if (input.action === 'report_duration' && result.queueChanged) {
        await this.publishFanOut(
          result.recipientPublicIds,
          'cinema.queue.updated',
          {
            roomPublicId: roomDto.public_id,
            stateVersion: roomDto.stateVersion,
            action: 'duration_updated',
          },
          principal.user.publicId,
        );
      } else if (input.action !== 'report_duration') {
        await this.publishFanOut(
          result.recipientPublicIds,
          'cinema.playback.synced',
          {
            roomPublicId: roomDto.public_id,
            currentQueueItemPublicId: roomDto.currentQueueItemPublicId,
            playbackState: roomDto.playbackState,
            playbackAnchorSec: roomDto.playbackAnchorSec,
            playbackAnchorAtMs: roomDto.playbackAnchorAtMs,
            playbackRate: roomDto.playbackRate,
            stateVersion: roomDto.stateVersion,
            actorPublicId: principal.user.publicId,
          },
          principal.user.publicId,
        );
      }
    }

    return {
      room: roomDto,
      deduplicated: result.deduplicated,
      serverNowMs: now.getTime(),
    };
  }

  async addQueueItem(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawBody: unknown,
  ): Promise<{
    readonly item: CinemaQueueItemDto;
    readonly room: CinemaRoomDto;
    readonly autoSelected: boolean;
    readonly serverNowMs: number;
  }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:queue:${principal.user.id}:${roomPublicId}`,
      CINEMA_RATE_LIMITS.queueMutateByUser,
    );

    const input = addCinemaQueueItemInputSchema.parse(rawBody);
    const videoId = extractYoutubeVideoId(input.youtubeUrl);
    if (!videoId) {
      throw new CinemaDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: CINEMA_MESSAGES.invalidYoutubeUrl,
      });
    }

    const metadata = await this.metadataProvider.resolveYoutubeMetadata(videoId);
    const now = this.now();

    const result = await this.repository.addQueueItem(
      principal.user.id,
      roomPublicId,
      metadata,
      now,
    );

    if (result.outcome !== 'added') {
      if (result.outcome === 'not_found') {
        throw new CinemaDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: CINEMA_MESSAGES.notFound,
        });
      }
      if (result.outcome === 'room_ended') {
        throw new CinemaDomainError({
          status: 409,
          code: 'CINEMA_ROOM_ENDED',
          message: CINEMA_MESSAGES.roomEnded,
        });
      }
      throw new CinemaDomainError({
        status: 409,
        code: 'CINEMA_QUEUE_LIMIT_REACHED',
        message: CINEMA_MESSAGES.queueLimitReached,
      });
    }

    const roomDto = toRoomDto(result.room);
    await this.publishFanOut(
      result.recipientPublicIds,
      'cinema.queue.updated',
      {
        roomPublicId: roomDto.public_id,
        stateVersion: roomDto.stateVersion,
        action: 'added',
      },
      principal.user.publicId,
    );

    if (result.autoSelected) {
      await this.publishFanOut(
        result.recipientPublicIds,
        'cinema.playback.synced',
        {
          roomPublicId: roomDto.public_id,
          currentQueueItemPublicId: roomDto.currentQueueItemPublicId,
          playbackState: roomDto.playbackState,
          playbackAnchorSec: roomDto.playbackAnchorSec,
          playbackAnchorAtMs: roomDto.playbackAnchorAtMs,
          playbackRate: roomDto.playbackRate,
          stateVersion: roomDto.stateVersion,
          actorPublicId: principal.user.publicId,
        },
        principal.user.publicId,
      );
    }

    return {
      item: toQueueItemDto(result.item),
      room: roomDto,
      autoSelected: result.autoSelected,
      serverNowMs: now.getTime(),
    };
  }

  async removeQueueItem(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawItemPublicId: string,
  ): Promise<{ readonly room: CinemaRoomDto; readonly serverNowMs: number }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    const itemPublicId = parseRoomPublicIdOrThrowNotFound(rawItemPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:queue:${principal.user.id}:${roomPublicId}`,
      CINEMA_RATE_LIMITS.queueMutateByUser,
    );

    const now = this.now();
    const result = await this.repository.removeQueueItem(
      principal.user.id,
      roomPublicId,
      itemPublicId,
      now,
    );

    if (result.outcome !== 'removed') {
      if (result.outcome === 'not_found' || result.outcome === 'item_not_found') {
        throw new CinemaDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: CINEMA_MESSAGES.notFound,
        });
      }
      if (result.outcome === 'room_ended') {
        throw new CinemaDomainError({
          status: 409,
          code: 'CINEMA_ROOM_ENDED',
          message: CINEMA_MESSAGES.roomEnded,
        });
      }
      throw new CinemaDomainError({
        status: 403,
        code: 'CINEMA_HOST_CONTROL_ONLY',
        message: CINEMA_MESSAGES.hostControlOnly,
      });
    }

    const roomDto = toRoomDto(result.room);
    await this.publishFanOut(
      result.recipientPublicIds,
      'cinema.queue.updated',
      {
        roomPublicId: roomDto.public_id,
        stateVersion: roomDto.stateVersion,
        action: 'removed',
      },
      principal.user.publicId,
    );

    if (result.playbackChanged) {
      await this.publishFanOut(
        result.recipientPublicIds,
        'cinema.playback.synced',
        {
          roomPublicId: roomDto.public_id,
          currentQueueItemPublicId: roomDto.currentQueueItemPublicId,
          playbackState: roomDto.playbackState,
          playbackAnchorSec: roomDto.playbackAnchorSec,
          playbackAnchorAtMs: roomDto.playbackAnchorAtMs,
          playbackRate: roomDto.playbackRate,
          stateVersion: roomDto.stateVersion,
          actorPublicId: principal.user.publicId,
        },
        principal.user.publicId,
      );
    }

    return { room: roomDto, serverNowMs: now.getTime() };
  }

  async reorderQueue(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawBody: unknown,
  ): Promise<{
    readonly room: CinemaRoomDto;
    readonly queue: readonly CinemaQueueItemDto[];
    readonly serverNowMs: number;
  }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:queue:${principal.user.id}:${roomPublicId}`,
      CINEMA_RATE_LIMITS.queueMutateByUser,
    );

    const input = reorderCinemaQueueInputSchema.parse(rawBody);
    const now = this.now();

    const result = await this.repository.reorderQueue(
      principal.user.id,
      roomPublicId,
      input.orderedItemPublicIds,
      now,
    );

    if (result.outcome !== 'reordered') {
      if (result.outcome === 'not_found') {
        throw new CinemaDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: CINEMA_MESSAGES.notFound,
        });
      }
      if (result.outcome === 'room_ended') {
        throw new CinemaDomainError({
          status: 409,
          code: 'CINEMA_ROOM_ENDED',
          message: CINEMA_MESSAGES.roomEnded,
        });
      }
      if (result.outcome === 'host_only') {
        throw new CinemaDomainError({
          status: 403,
          code: 'CINEMA_HOST_CONTROL_ONLY',
          message: CINEMA_MESSAGES.hostControlOnly,
        });
      }
      throw new CinemaDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: CINEMA_MESSAGES.invalidQueueOrder,
      });
    }

    const roomDto = toRoomDto(result.room);
    await this.publishFanOut(
      result.recipientPublicIds,
      'cinema.queue.updated',
      {
        roomPublicId: roomDto.public_id,
        stateVersion: roomDto.stateVersion,
        action: 'reordered',
      },
      principal.user.publicId,
    );

    return {
      room: roomDto,
      queue: result.queue.map(toQueueItemDto),
      serverNowMs: now.getTime(),
    };
  }

  async listMessages(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawQuery: Record<string, string>,
  ): Promise<{ readonly messages: readonly CinemaChatMessageDto[]; readonly serverNowMs: number }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    const query = cinemaMessagesQuerySchema.parse(rawQuery);
    const now = this.now();

    const rows = await this.repository.listMessages(
      principal.user.id,
      roomPublicId,
      query.afterSeq,
      query.limit,
    );

    if (!rows) {
      throw new CinemaDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: CINEMA_MESSAGES.notFound,
      });
    }

    return {
      messages: rows.map(toChatMessageDto),
      serverNowMs: now.getTime(),
    };
  }

  async sendChatMessage(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawBody: unknown,
  ): Promise<{ readonly message: CinemaChatMessageDto; readonly serverNowMs: number }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:chat:${principal.user.id}:${roomPublicId}`,
      CINEMA_RATE_LIMITS.chatByUser,
    );

    const input = sendCinemaChatInputSchema.parse(rawBody);
    const now = this.now();

    const result = await this.repository.createChatMessage(principal.user.id, roomPublicId, {
      body: input.body,
      flyAsDanmaku: input.flyAsDanmaku,
      danmakuColor: input.danmakuColor,
      danmakuPosition: input.danmakuPosition,
      videoTimeSec: input.videoTimeSec ?? null,
      now,
    });

    if (result.outcome !== 'created') {
      if (result.outcome === 'not_found') {
        throw new CinemaDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: CINEMA_MESSAGES.notFound,
        });
      }
      throw new CinemaDomainError({
        status: 409,
        code: 'CINEMA_ROOM_ENDED',
        message: CINEMA_MESSAGES.roomEnded,
      });
    }

    const dto = toChatMessageDto(result.message);
    // Push metadata ONLY over Ably/SSE (zero user-typed text or email addresses cross Ably).
    await this.publishFanOut(
      result.recipientPublicIds,
      'cinema.chat.created',
      {
        roomPublicId,
        messagePublicId: dto.public_id,
        seq: dto.seq,
        flyAsDanmaku: dto.flyAsDanmaku,
        senderPublicId: principal.user.publicId,
      },
      principal.user.publicId,
    );

    return { message: dto, serverNowMs: now.getTime() };
  }

  async sendReactionBurst(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawBody: unknown,
  ): Promise<{
    readonly burstPublicId: string;
    readonly emoji: CinemaReactionEmoji;
    readonly serverNowMs: number;
  }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:react:${principal.user.id}:${roomPublicId}`,
      CINEMA_RATE_LIMITS.reactionByUser,
    );

    const input = sendCinemaReactionInputSchema.parse(rawBody);
    const activeRoom = await this.repository.getActiveMemberRecipientPublicIds(
      principal.user.id,
      roomPublicId,
    );
    if (!activeRoom) {
      throw new CinemaDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: CINEMA_MESSAGES.notFound,
      });
    }

    const burstPublicId = generatePublicId();
    await this.publishFanOut(
      activeRoom.recipientPublicIds,
      'cinema.reaction.burst',
      {
        roomPublicId: activeRoom.roomPublicId,
        burstPublicId,
        senderPublicId: principal.user.publicId,
        emoji: input.emoji,
      },
      principal.user.publicId,
    );

    return {
      burstPublicId,
      emoji: input.emoji,
      serverNowMs: this.now().getTime(),
    };
  }

  async updateVoiceState(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawBody: unknown,
  ): Promise<{
    readonly voiceJoined: boolean;
    readonly voiceMuted: boolean;
    readonly serverNowMs: number;
  }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:voice:${principal.user.id}:${roomPublicId}`,
      CINEMA_RATE_LIMITS.voiceStateByUser,
    );

    const input = updateCinemaVoiceStateInputSchema.parse(rawBody);
    const now = this.now();

    const result = await this.repository.updateVoiceState(principal.user.id, roomPublicId, {
      voiceJoined: input.voiceJoined,
      voiceMuted: input.voiceMuted,
      now,
    });

    if (result.outcome !== 'updated') {
      if (result.outcome === 'not_found') {
        throw new CinemaDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: CINEMA_MESSAGES.notFound,
        });
      }
      throw new CinemaDomainError({
        status: 409,
        code: 'CINEMA_ROOM_ENDED',
        message: CINEMA_MESSAGES.roomEnded,
      });
    }

    await this.publishFanOut(
      result.recipientPublicIds,
      'cinema.member.changed',
      {
        roomPublicId: result.roomPublicId,
        action: 'voice_updated',
        memberPublicId: principal.user.publicId,
        voiceJoined: result.voiceJoined,
        voiceMuted: result.voiceMuted,
        activeHostPublicId: result.activeHostPublicId,
      },
      principal.user.publicId,
    );

    return {
      voiceJoined: result.voiceJoined,
      voiceMuted: result.voiceMuted,
      serverNowMs: now.getTime(),
    };
  }

  async sendVoiceSignal(
    principal: AuthenticatedPrincipal | null,
    rawRoomPublicId: string,
    rawBody: unknown,
  ): Promise<{ readonly delivered: true }> {
    assertCinemaAuthorized(principal, 'cinema:lobby:read');
    const roomPublicId = parseRoomPublicIdOrThrowNotFound(rawRoomPublicId);
    await this.consumeRateLimitOrThrow(
      `cinema:voice-sig:${principal.user.id}:${roomPublicId}`,
      CINEMA_RATE_LIMITS.voiceSignalByUser,
    );

    const input = sendCinemaVoiceSignalInputSchema.parse(rawBody);
    const verified = await this.repository.verifyVoiceSignalTarget(
      principal.user.id,
      roomPublicId,
      input.targetPublicId,
    );

    if (!verified) {
      throw new CinemaDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: CINEMA_MESSAGES.notFound,
      });
    }

    await this.publishFanOut([verified.targetPublicId], 'cinema.voice.signal', {
      roomPublicId: verified.roomPublicId,
      fromPublicId: principal.user.publicId,
      signal: input.signal,
    });

    return { delivered: true };
  }

  /**
   * Live block-eviction hook invoked inside `SocialService.blockUser` transaction.
   * Uses strictly neutral event semantics (`action: 'left'`) so block status is never disclosed.
   */
  async evictActiveRoomMembersOnBlockInTx(
    tx: DatabaseTransaction,
    params: {
      readonly blockerId: string;
      readonly blockerPublicId: string;
      readonly blockedId: string;
      readonly blockedPublicId: string;
      readonly now: Date;
    },
  ): Promise<PendingCinemaRealtimeDispatch[]> {
    const evictions = await this.repository.evictActiveMembersOnBlockInTx(
      tx,
      params.blockerId,
      params.blockedId,
      params.now,
    );

    const dispatches: PendingCinemaRealtimeDispatch[] = [];
    for (const eviction of evictions) {
      const neutralPayload = {
        roomPublicId: eviction.roomPublicId,
        action: 'left',
        memberPublicId: eviction.evictedUserPublicId,
        activeHostPublicId: eviction.newActiveHostPublicId,
      };
      const allRecipients = new Set([
        ...eviction.remainingMemberPublicIds,
        eviction.evictedUserPublicId,
      ]);
      for (const recipientPublicId of allRecipients) {
        dispatches.push({
          recipientPublicId,
          event: 'cinema.member.changed',
          payload: neutralPayload,
        });
      }
    }

    return dispatches;
  }

  async runMaintenanceCleanup(limit: number = 100): Promise<CinemaCleanupStatsRecord> {
    const now = this.now();
    const idleCutoff = new Date(now.getTime() - CINEMA_IDLE_ROOM_EXPIRE_MS);
    const purgeCutoff = new Date(now.getTime() - CINEMA_ENDED_ROOM_PURGE_MS);
    return this.repository.runMaintenanceCleanup(idleCutoff, purgeCutoff, limit);
  }
}

export function createCinemaService(deps: CinemaServiceDependencies = {}): CinemaService {
  return new CinemaService(deps);
}

const globalForCinema = globalThis as typeof globalThis & {
  __tomatoCinemaService?: CinemaService;
};

export function getCinemaService(): CinemaService {
  if (!globalForCinema.__tomatoCinemaService) {
    globalForCinema.__tomatoCinemaService = createCinemaService();
  }
  return globalForCinema.__tomatoCinemaService;
}

export function setCinemaServiceForTesting(service: CinemaService): void {
  globalForCinema.__tomatoCinemaService = service;
}

export function resetCinemaServiceForTesting(): void {
  globalForCinema.__tomatoCinemaService = undefined;
}
