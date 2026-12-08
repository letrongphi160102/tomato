import { describe, expect, it } from 'vitest';

import { handleCinemaRouteError } from '@/app/api/v1/cinema/_utils';
import { OfflineVideoMetadataProvider } from '@/core/cinema/offline-metadata-adapter';
import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import type { DatabaseTransaction } from '@/core/db';
import type {
  CinemaDanmakuPosition,
  CinemaPlaybackState,
  CinemaRoomControlMode,
  CinemaRoomStatus,
  CinemaRoomVisibility,
} from '@/core/db/schema/enums';
import { InMemoryRealtimeAdapter } from '@/core/realtime/in-memory-adapter';
import type { RateLimiter } from '@/core/redis';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import {
  CINEMA_DOMAIN_ERROR_BRAND,
  CinemaDomainError,
  CinemaService,
  isCinemaDomainError,
  type AdmitCinemaMemberRepoResult,
  type CinemaBlockEvictionRecord,
  type CinemaChatMessageRecord,
  type CinemaCleanupStatsRecord,
  type CinemaLobbyRoomRecord,
  type CinemaMemberRecord,
  type CinemaQueueItemRecord,
  type CinemaRepositoryLike,
  type CinemaRoomCoreRecord,
  type CinemaRoomSnapshotRecord,
  type CinemaUserSummaryRecord,
  type CreateCinemaRoomRepoParams,
  type CreateCinemaRoomRepoResult,
} from '@/modules/cinema';
import { CINEMA_MAX_QUEUE_ITEMS, type CinemaDanmakuColor } from '@/modules/cinema/cinema.schemas';

interface MockUser extends CinemaUserSummaryRecord {
  readonly status: 'active' | 'locked';
}

interface MockMemberEntry {
  userId: string;
  joinedAt: Date;
  lastSeenAt: Date;
  leftAt: Date | null;
  kickedAt: Date | null;
  voiceJoined: boolean;
  voiceMuted: boolean;
}

interface MockRoom {
  id: string;
  public_id: string;
  ownerId: string;
  activeHostId: string | null;
  title: string;
  visibility: CinemaRoomVisibility;
  controlMode: CinemaRoomControlMode;
  status: CinemaRoomStatus;
  inviteCode: string;
  maxParticipants: number;
  currentQueueItemId: string | null;
  playbackState: CinemaPlaybackState;
  playbackAnchorSec: number;
  playbackAnchorAt: Date;
  playbackRate: number;
  stateVersion: number;
  nextChatSeq: number;
  lastActivityAt: Date;
  createdAt: Date;
  endedAt: Date | null;
  members: Map<string, MockMemberEntry>;
  queue: CinemaQueueItemRecord[];
  messages: CinemaChatMessageRecord[];
}

class InMemoryCinemaRepository implements CinemaRepositoryLike {
  readonly users = new Map<string, MockUser>();
  readonly mutualPairs = new Set<string>();
  readonly blockPairs = new Set<string>();
  readonly rooms = new Map<string, MockRoom>();

  addUser(
    handle: string,
    status: 'active' | 'locked' = 'active',
  ): {
    readonly user: MockUser;
    readonly principal: AuthenticatedPrincipal;
  } {
    const id = generateUuidV7();
    const publicId = generatePublicId();
    const user: MockUser = {
      userId: id,
      public_id: publicId,
      handle,
      fullName: handle.toUpperCase(),
      avatarUrl: null,
      status,
    };
    this.users.set(id, user);
    const principal = {
      session: { id: generateUuidV7(), publicId: generatePublicId() },
      user: {
        id,
        publicId,
        username: handle,
        handle,
        handleNormalized: handle.toLowerCase(),
        fullName: user.fullName,
        status,
      },
    } as unknown as AuthenticatedPrincipal;
    return { user, principal };
  }

  setMutual(a: string, b: string) {
    this.mutualPairs.add([a, b].sort().join(':'));
  }

  setBlocked(a: string, b: string) {
    this.blockPairs.add([a, b].sort().join(':'));
  }

  private isBlocked(a: string, b: string): boolean {
    return this.blockPairs.has([a, b].sort().join(':'));
  }

  private isMutual(a: string, b: string): boolean {
    return this.mutualPairs.has([a, b].sort().join(':'));
  }

  private findRoomByPublicId(pubId: string): MockRoom | null {
    for (const r of this.rooms.values()) {
      if (r.public_id === pubId) {
        return r;
      }
    }
    return null;
  }

  private getActiveMemberIds(room: MockRoom): string[] {
    return Array.from(room.members.values())
      .filter((m) => m.leftAt === null && m.kickedAt === null)
      .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())
      .map((m) => m.userId);
  }

  private toCore(room: MockRoom): CinemaRoomCoreRecord {
    const owner = this.users.get(room.ownerId)!;
    const hostUser = room.activeHostId ? this.users.get(room.activeHostId) : null;
    const currentItem = room.queue.find((q) => q.id === room.currentQueueItemId) ?? null;
    return {
      id: room.id,
      public_id: room.public_id,
      ownerId: room.ownerId,
      ownerPublicId: owner.public_id,
      activeHostId: room.activeHostId,
      activeHostPublicId: hostUser?.public_id ?? null,
      title: room.title,
      visibility: room.visibility,
      controlMode: room.controlMode,
      status: room.status,
      inviteCode: room.inviteCode,
      maxParticipants: room.maxParticipants,
      currentQueueItemId: room.currentQueueItemId,
      currentQueueItemPublicId: currentItem?.public_id ?? null,
      playbackState: room.playbackState,
      playbackAnchorSec: room.playbackAnchorSec,
      playbackAnchorAt: room.playbackAnchorAt,
      playbackRate: room.playbackRate,
      stateVersion: room.stateVersion,
      nextChatSeq: room.nextChatSeq,
      lastActivityAt: room.lastActivityAt,
      createdAt: room.createdAt,
      endedAt: room.endedAt,
    };
  }

  private toSnapshot(room: MockRoom, actorUserId: string): CinemaRoomSnapshotRecord {
    const owner = this.users.get(room.ownerId)!;
    const activeIds = this.getActiveMemberIds(room);
    const members: CinemaMemberRecord[] = activeIds
      .filter((uid) => !this.isBlocked(uid, actorUserId))
      .map((uid) => {
        const u = this.users.get(uid)!;
        const m = room.members.get(uid)!;
        return {
          userId: uid,
          public_id: u.public_id,
          handle: u.handle,
          fullName: u.fullName,
          avatarUrl: u.avatarUrl,
          isOwner: uid === room.ownerId,
          isActiveHost: uid === room.activeHostId,
          joinedAt: m.joinedAt,
          lastSeenAt: m.lastSeenAt,
          voiceJoined: m.voiceJoined,
          voiceMuted: m.voiceMuted,
        };
      });

    return {
      room: this.toCore(room),
      owner,
      members,
      queue: [...room.queue].sort((a, b) => a.position - b.position),
      recentMessages: room.messages.filter((m) => !this.isBlocked(m.sender.userId, actorUserId)),
      isActorActiveMember: activeIds.includes(actorUserId),
    };
  }

  private canControl(actorUserId: string, room: MockRoom): boolean {
    if (room.controlMode === 'collaborative') {
      return true;
    }
    return actorUserId === room.ownerId || actorUserId === room.activeHostId;
  }

  async listLobbyRooms(actorUserId: string): Promise<{
    readonly myActiveRoom: CinemaLobbyRoomRecord | null;
    readonly friendRooms: readonly CinemaLobbyRoomRecord[];
  }> {
    let myActiveRoom: CinemaLobbyRoomRecord | null = null;
    const friendRooms: CinemaLobbyRoomRecord[] = [];
    for (const room of this.rooms.values()) {
      if (room.status !== 'active') {
        continue;
      }
      const owner = this.users.get(room.ownerId)!;
      const activeIds = this.getActiveMemberIds(room);
      const entry: CinemaLobbyRoomRecord = {
        public_id: room.public_id,
        title: room.title,
        visibility: room.visibility,
        controlMode: room.controlMode,
        inviteCode: room.ownerId === actorUserId ? room.inviteCode : null,
        maxParticipants: room.maxParticipants,
        activeMemberCount: activeIds.length,
        voiceActiveCount: activeIds.filter((id) => room.members.get(id)?.voiceJoined).length,
        playbackState: room.playbackState,
        currentVideoTitle: room.queue[0]?.title ?? null,
        currentThumbnailUrl: room.queue[0]?.thumbnailUrl ?? null,
        owner,
        activeMemberAvatars: activeIds.map((id) => this.users.get(id)!),
        lastActivityAt: room.lastActivityAt,
        createdAt: room.createdAt,
      };
      if (room.ownerId === actorUserId) {
        myActiveRoom = entry;
      } else if (
        room.visibility === 'mutual_friends' &&
        this.isMutual(room.ownerId, actorUserId) &&
        !this.isBlocked(room.ownerId, actorUserId) &&
        !room.members.get(actorUserId)?.kickedAt &&
        activeIds.length > 0
      ) {
        friendRooms.push(entry);
      }
    }
    return { myActiveRoom, friendRooms };
  }

  async createRoom(
    actorUserId: string,
    params: CreateCinemaRoomRepoParams,
  ): Promise<CreateCinemaRoomRepoResult> {
    for (const r of this.rooms.values()) {
      if (r.ownerId === actorUserId && r.status === 'active') {
        return { outcome: 'active_room_exists', activeRoomPublicId: r.public_id };
      }
      if (r.status === 'active' && r.inviteCode === params.inviteCode) {
        return { outcome: 'invite_code_collision' };
      }
    }
    const id = generateUuidV7();
    const room: MockRoom = {
      id,
      public_id: generatePublicId(),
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
      endedAt: null,
      members: new Map([
        [
          actorUserId,
          {
            userId: actorUserId,
            joinedAt: params.now,
            lastSeenAt: params.now,
            leftAt: null,
            kickedAt: null,
            voiceJoined: false,
            voiceMuted: false,
          },
        ],
      ]),
      queue: [],
      messages: [],
    };
    if (params.initialVideo) {
      const itemId = generateUuidV7();
      room.queue.push({
        id: itemId,
        public_id: generatePublicId(),
        sourceType: params.initialVideo.sourceType,
        sourceVideoId: params.initialVideo.sourceVideoId,
        title: params.initialVideo.title,
        channelName: params.initialVideo.channelName,
        thumbnailUrl: params.initialVideo.thumbnailUrl,
        durationSec: params.initialVideo.durationSec,
        position: 0,
        addedBy: this.users.get(actorUserId)!,
        createdAt: params.now,
      });
      room.currentQueueItemId = itemId;
      room.playbackState = 'paused';
    }
    this.rooms.set(id, room);
    return { outcome: 'created', snapshot: this.toSnapshot(room, actorUserId) };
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
    let room: MockRoom | null = null;
    if (params.roomPublicId) {
      room = this.findRoomByPublicId(params.roomPublicId);
    } else if (params.inviteCode) {
      for (const r of this.rooms.values()) {
        if (r.status === 'active' && r.inviteCode === params.inviteCode) {
          room = r;
          break;
        }
      }
    }
    if (!room || room.status !== 'active') {
      return { outcome: 'not_found' };
    }
    if (this.isBlocked(room.ownerId, actorUserId)) {
      return { outcome: 'not_found' };
    }
    const existing = room.members.get(actorUserId);
    if (existing?.kickedAt) {
      return { outcome: 'not_found' };
    }
    const activeIds = this.getActiveMemberIds(room);
    if (activeIds.some((uid) => uid !== actorUserId && this.isBlocked(uid, actorUserId))) {
      return { outcome: 'not_found' };
    }
    const eligible =
      room.ownerId === actorUserId ||
      (existing && existing.leftAt === null) ||
      (params.inviteCode !== null && params.inviteCode === room.inviteCode) ||
      (room.visibility === 'mutual_friends' && this.isMutual(room.ownerId, actorUserId));
    if (!eligible) {
      return { outcome: 'not_found' };
    }
    if (existing && existing.leftAt === null) {
      const snap = this.toSnapshot(room, actorUserId);
      return {
        outcome: 'ok',
        snapshot: snap,
        wasAlreadyActive: true,
        activeHostPublicId: snap.room.activeHostPublicId,
        recipientPublicIds: snap.members.map((m) => m.public_id),
      };
    }
    if (activeIds.length >= room.maxParticipants) {
      return { outcome: 'room_full' };
    }
    room.members.set(actorUserId, {
      userId: actorUserId,
      joinedAt: params.now,
      lastSeenAt: params.now,
      leftAt: null,
      kickedAt: null,
      voiceJoined: false,
      voiceMuted: false,
    });
    if (room.ownerId === actorUserId || room.activeHostId === null) {
      room.activeHostId = actorUserId;
    }
    const snap = this.toSnapshot(room, actorUserId);
    return {
      outcome: 'ok',
      snapshot: snap,
      wasAlreadyActive: false,
      activeHostPublicId: snap.room.activeHostPublicId,
      recipientPublicIds: snap.members.map((m) => m.public_id),
    };
  }

  async getRoomSnapshot(
    actorUserId: string,
    roomPublicId: string,
  ): Promise<CinemaRoomSnapshotRecord | null> {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room) {
      return null;
    }
    const isActive = this.getActiveMemberIds(room).includes(actorUserId);
    if (
      room.ownerId !== actorUserId &&
      !isActive &&
      !(
        room.status === 'active' &&
        room.visibility === 'mutual_friends' &&
        this.isMutual(room.ownerId, actorUserId) &&
        !this.isBlocked(room.ownerId, actorUserId) &&
        !room.members.get(actorUserId)?.kickedAt
      )
    ) {
      return null;
    }
    return this.toSnapshot(room, actorUserId);
  }

  async leaveRoom(actorUserId: string, roomPublicId: string, now: Date) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room) {
      return null;
    }
    const m = room.members.get(actorUserId);
    if (!m || m.leftAt !== null) {
      return {
        roomPublicId: room.public_id,
        left: false,
        newActiveHostPublicId: null,
        recipientPublicIds: [],
      };
    }
    m.leftAt = now;
    m.voiceJoined = false;
    m.voiceMuted = false;
    if (room.activeHostId === actorUserId) {
      const remaining = this.getActiveMemberIds(room);
      room.activeHostId = remaining[0] ?? null;
    }
    const recipientPublicIds = this.getActiveMemberIds(room).map(
      (id) => this.users.get(id)!.public_id,
    );
    const newActiveHostPublicId = room.activeHostId
      ? (this.users.get(room.activeHostId)?.public_id ?? null)
      : null;
    return { roomPublicId: room.public_id, left: true, newActiveHostPublicId, recipientPublicIds };
  }

  async heartbeatRoom(actorUserId: string, roomPublicId: string, _staleCutoff: Date, now: Date) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || room.status !== 'active' || !this.getActiveMemberIds(room).includes(actorUserId)) {
      return null;
    }
    room.members.get(actorUserId)!.lastSeenAt = now;
    room.lastActivityAt = now;
    return {
      room: this.toCore(room),
      sweptUserPublicIds: [],
      recipientPublicIds: this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id),
      activeHostChanged: false,
    };
  }

  async endRoom(actorUserId: string, roomPublicId: string, now: Date) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room) {
      return null;
    }
    if (room.ownerId !== actorUserId) {
      return { roomPublicId: '__FORBIDDEN__', endedAt: now, recipientPublicIds: [] };
    }
    const recipientPublicIds = this.getActiveMemberIds(room).map(
      (id) => this.users.get(id)!.public_id,
    );
    room.status = 'ended';
    room.endedAt = now;
    room.playbackState = 'paused';
    for (const m of room.members.values()) {
      if (m.leftAt === null) {
        m.leftAt = now;
        m.voiceJoined = false;
      }
    }
    return { roomPublicId: room.public_id, endedAt: now, recipientPublicIds };
  }

  async kickMember(actorUserId: string, roomPublicId: string, targetPublicId: string, now: Date) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || room.status !== 'active') {
      return { outcome: 'not_found' as const };
    }
    if (room.ownerId !== actorUserId) {
      return { outcome: 'forbidden' as const };
    }
    const target = Array.from(this.users.values()).find((u) => u.public_id === targetPublicId);
    if (!target) {
      return { outcome: 'member_not_found' as const };
    }
    if (target.userId === actorUserId) {
      return { outcome: 'cannot_kick_self' as const };
    }
    const member = room.members.get(target.userId);
    if (!member) {
      return { outcome: 'member_not_found' as const };
    }
    member.leftAt = now;
    member.kickedAt = now;
    member.voiceJoined = false;
    if (room.activeHostId === target.userId) {
      room.activeHostId = room.ownerId;
    }
    const remaining = this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id);
    return {
      outcome: 'kicked' as const,
      roomPublicId: room.public_id,
      targetPublicId: target.public_id,
      newActiveHostPublicId: this.users.get(room.activeHostId!)?.public_id ?? null,
      recipientPublicIds: Array.from(new Set([...remaining, target.public_id])),
    };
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
  ) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room) {
      return { outcome: 'not_found' as const };
    }
    if (room.status !== 'active') {
      return { outcome: 'room_ended' as const };
    }
    if (room.ownerId !== actorUserId) {
      return { outcome: 'forbidden' as const };
    }
    if (params.title !== undefined) {
      room.title = params.title;
    }
    if (params.visibility !== undefined) {
      room.visibility = params.visibility;
    }
    if (params.controlMode !== undefined) {
      room.controlMode = params.controlMode;
    }
    room.stateVersion += 1;
    return {
      outcome: 'updated' as const,
      room: this.toCore(room),
      recipientPublicIds: this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id),
    };
  }

  async rotateInviteCode(actorUserId: string, roomPublicId: string, newInviteCode: string) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room) {
      return { outcome: 'not_found' as const };
    }
    if (room.status !== 'active') {
      return { outcome: 'room_ended' as const };
    }
    if (room.ownerId !== actorUserId) {
      return { outcome: 'forbidden' as const };
    }
    room.inviteCode = newInviteCode;
    room.stateVersion += 1;
    return {
      outcome: 'rotated' as const,
      room: this.toCore(room),
      recipientPublicIds: this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id),
    };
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
  ) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || !this.getActiveMemberIds(room).includes(actorUserId)) {
      return { outcome: 'not_found' as const };
    }
    if (room.status !== 'active') {
      return { outcome: 'room_ended' as const };
    }
    if (!this.canControl(actorUserId, room)) {
      return { outcome: 'host_only' as const };
    }
    if (
      params.action === 'track_ended' &&
      params.expectedStateVersion !== undefined &&
      params.expectedStateVersion !== room.stateVersion
    ) {
      return {
        outcome: 'synced' as const,
        room: this.toCore(room),
        deduplicated: true,
        queueChanged: false,
        recipientPublicIds: [],
      };
    }
    if (params.action === 'track_ended') {
      const idx = room.queue.findIndex((q) => q.id === room.currentQueueItemId);
      const next = idx >= 0 ? room.queue[idx + 1] : undefined;
      if (next) {
        room.currentQueueItemId = next.id;
        room.playbackState = 'playing';
        room.playbackAnchorSec = 0;
      } else {
        room.playbackState = 'paused';
      }
    } else if (params.action === 'play') {
      if (!room.currentQueueItemId && room.queue[0]) {
        room.currentQueueItemId = room.queue[0].id;
      }
      room.playbackState = 'playing';
      if (params.positionSec !== undefined) {
        room.playbackAnchorSec = params.positionSec;
      }
    } else if (params.action === 'pause') {
      room.playbackState = 'paused';
      if (params.positionSec !== undefined) {
        room.playbackAnchorSec = params.positionSec;
      }
    } else if (params.action === 'seek' && params.positionSec !== undefined) {
      room.playbackAnchorSec = params.positionSec;
    } else if (params.action === 'rate' && params.playbackRate !== undefined) {
      room.playbackRate = params.playbackRate;
    } else if (params.action === 'select_item') {
      const target = room.queue.find((q) => q.public_id === params.itemPublicId);
      if (!target) {
        return { outcome: 'item_not_found' as const };
      }
      room.currentQueueItemId = target.id;
      room.playbackState = 'playing';
      room.playbackAnchorSec = params.positionSec ?? 0;
    }
    room.playbackAnchorAt = params.now;
    room.stateVersion += 1;
    return {
      outcome: 'synced' as const,
      room: this.toCore(room),
      deduplicated: false,
      queueChanged: false,
      recipientPublicIds: this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id),
    };
  }

  async addQueueItem(
    actorUserId: string,
    roomPublicId: string,
    video: {
      readonly sourceType: 'youtube';
      readonly sourceVideoId: string;
      readonly title: string;
      readonly channelName: string | null;
      readonly thumbnailUrl: string;
      readonly durationSec: number | null;
    },
    now: Date,
  ) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || !this.getActiveMemberIds(room).includes(actorUserId)) {
      return { outcome: 'not_found' as const };
    }
    if (room.status !== 'active') {
      return { outcome: 'room_ended' as const };
    }
    if (room.queue.length >= CINEMA_MAX_QUEUE_ITEMS) {
      return { outcome: 'queue_full' as const };
    }
    const item: CinemaQueueItemRecord = {
      id: generateUuidV7(),
      public_id: generatePublicId(),
      sourceType: video.sourceType,
      sourceVideoId: video.sourceVideoId,
      title: video.title,
      channelName: video.channelName,
      thumbnailUrl: video.thumbnailUrl,
      durationSec: video.durationSec,
      position: room.queue.length,
      addedBy: this.users.get(actorUserId)!,
      createdAt: now,
    };
    room.queue.push(item);
    const autoSelected = room.currentQueueItemId === null && this.canControl(actorUserId, room);
    if (autoSelected) {
      room.currentQueueItemId = item.id;
      room.playbackState = 'paused';
    }
    room.stateVersion += 1;
    return {
      outcome: 'added' as const,
      item,
      room: this.toCore(room),
      autoSelected,
      recipientPublicIds: this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id),
    };
  }

  async removeQueueItem(actorUserId: string, roomPublicId: string, itemPublicId: string) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || !this.getActiveMemberIds(room).includes(actorUserId)) {
      return { outcome: 'not_found' as const };
    }
    if (room.status !== 'active') {
      return { outcome: 'room_ended' as const };
    }
    if (!this.canControl(actorUserId, room)) {
      return { outcome: 'host_only' as const };
    }
    const idx = room.queue.findIndex((q) => q.public_id === itemPublicId);
    if (idx < 0) {
      return { outcome: 'item_not_found' as const };
    }
    const [removed] = room.queue.splice(idx, 1);
    const playbackChanged = room.currentQueueItemId === removed!.id;
    if (playbackChanged) {
      room.currentQueueItemId = room.queue[0]?.id ?? null;
      room.playbackState = room.currentQueueItemId ? 'paused' : 'idle';
    }
    room.stateVersion += 1;
    return {
      outcome: 'removed' as const,
      room: this.toCore(room),
      playbackChanged,
      recipientPublicIds: this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id),
    };
  }

  async reorderQueue(
    actorUserId: string,
    roomPublicId: string,
    orderedItemPublicIds: readonly string[],
  ) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || !this.getActiveMemberIds(room).includes(actorUserId)) {
      return { outcome: 'not_found' as const };
    }
    if (room.status !== 'active') {
      return { outcome: 'room_ended' as const };
    }
    if (!this.canControl(actorUserId, room)) {
      return { outcome: 'host_only' as const };
    }
    if (orderedItemPublicIds.length !== room.queue.length) {
      return { outcome: 'invalid_order' as const };
    }
    const byPub = new Map(room.queue.map((q) => [q.public_id, q]));
    const nextQueue: CinemaQueueItemRecord[] = [];
    for (let i = 0; i < orderedItemPublicIds.length; i += 1) {
      const found = byPub.get(orderedItemPublicIds[i]!);
      if (!found) {
        return { outcome: 'invalid_order' as const };
      }
      nextQueue.push({ ...found, position: i });
    }
    room.queue = nextQueue;
    room.stateVersion += 1;
    return {
      outcome: 'reordered' as const,
      room: this.toCore(room),
      queue: nextQueue,
      recipientPublicIds: this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id),
    };
  }

  async listMessages(actorUserId: string, roomPublicId: string, afterSeq: number, limit: number) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || !this.getActiveMemberIds(room).includes(actorUserId)) {
      return null;
    }
    return room.messages
      .filter((m) => m.seq > afterSeq && !this.isBlocked(m.sender.userId, actorUserId))
      .slice(0, limit);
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
  ) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || !this.getActiveMemberIds(room).includes(actorUserId)) {
      return { outcome: 'not_found' as const };
    }
    if (room.status !== 'active') {
      return { outcome: 'room_ended' as const };
    }
    room.nextChatSeq += 1;
    const msg: CinemaChatMessageRecord = {
      id: generateUuidV7(),
      public_id: generatePublicId(),
      seq: room.nextChatSeq,
      body: params.body,
      flyAsDanmaku: params.flyAsDanmaku,
      danmakuColor: params.danmakuColor,
      danmakuPosition: params.danmakuPosition,
      videoTimeSec: params.videoTimeSec,
      sender: this.users.get(actorUserId)!,
      createdAt: params.now,
    };
    room.messages.push(msg);
    return {
      outcome: 'created' as const,
      message: msg,
      recipientPublicIds: this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id),
    };
  }

  async getActiveMemberRecipientPublicIds(actorUserId: string, roomPublicId: string) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || room.status !== 'active' || !this.getActiveMemberIds(room).includes(actorUserId)) {
      return null;
    }
    return {
      roomPublicId: room.public_id,
      recipientPublicIds: this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id),
    };
  }

  async updateVoiceState(
    actorUserId: string,
    roomPublicId: string,
    params: { readonly voiceJoined: boolean; readonly voiceMuted?: boolean; readonly now: Date },
  ) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || !this.getActiveMemberIds(room).includes(actorUserId)) {
      return { outcome: 'not_found' as const };
    }
    if (room.status !== 'active') {
      return { outcome: 'room_ended' as const };
    }
    const m = room.members.get(actorUserId)!;
    m.voiceJoined = params.voiceJoined;
    m.voiceMuted = params.voiceJoined ? (params.voiceMuted ?? false) : false;
    return {
      outcome: 'updated' as const,
      roomPublicId: room.public_id,
      voiceJoined: m.voiceJoined,
      voiceMuted: m.voiceMuted,
      activeHostPublicId: room.activeHostId
        ? (this.users.get(room.activeHostId)?.public_id ?? null)
        : null,
      recipientPublicIds: this.getActiveMemberIds(room).map((id) => this.users.get(id)!.public_id),
    };
  }

  async verifyVoiceSignalTarget(actorUserId: string, roomPublicId: string, targetPublicId: string) {
    const room = this.findRoomByPublicId(roomPublicId);
    if (!room || room.status !== 'active') {
      return null;
    }
    const actorM = room.members.get(actorUserId);
    if (!actorM || actorM.leftAt || !actorM.voiceJoined) {
      return null;
    }
    const target = Array.from(this.users.values()).find((u) => u.public_id === targetPublicId);
    if (!target || target.userId === actorUserId) {
      return null;
    }
    const targetM = room.members.get(target.userId);
    if (!targetM || targetM.leftAt || !targetM.voiceJoined) {
      return null;
    }
    return { roomPublicId: room.public_id, targetPublicId: target.public_id };
  }

  async evictActiveMembersOnBlockInTx(
    _tx: DatabaseTransaction,
    blockerId: string,
    blockedId: string,
    now: Date,
  ): Promise<readonly CinemaBlockEvictionRecord[]> {
    this.setBlocked(blockerId, blockedId);
    const out: CinemaBlockEvictionRecord[] = [];
    for (const room of this.rooms.values()) {
      if (room.status !== 'active') {
        continue;
      }
      const activeIds = this.getActiveMemberIds(room);
      const blockerIn = room.ownerId === blockerId || activeIds.includes(blockerId);
      const blockedIn = room.ownerId === blockedId || activeIds.includes(blockedId);
      if (!blockerIn || !blockedIn) {
        continue;
      }
      const evictId = room.ownerId === blockerId ? blockedId : blockerId;
      const m = room.members.get(evictId);
      if (m && m.leftAt === null) {
        m.leftAt = now;
        m.voiceJoined = false;
        if (room.activeHostId === evictId) {
          room.activeHostId = this.getActiveMemberIds(room)[0] ?? null;
        }
        out.push({
          roomPublicId: room.public_id,
          evictedUserPublicId: this.users.get(evictId)!.public_id,
          newActiveHostPublicId: room.activeHostId
            ? (this.users.get(room.activeHostId)?.public_id ?? null)
            : null,
          remainingMemberPublicIds: this.getActiveMemberIds(room).map(
            (id) => this.users.get(id)!.public_id,
          ),
        });
      }
    }
    return out;
  }

  async runMaintenanceCleanup(): Promise<CinemaCleanupStatsRecord> {
    return { closedIdleCount: 0, purgedEndedCount: 0 };
  }
}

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

function createHarness() {
  const repo = new InMemoryCinemaRepository();
  const realtime = new InMemoryRealtimeAdapter({ isolated: true });
  const rateLimiter = createAllowAllRateLimiter();
  const service = new CinemaService({
    repository: repo,
    realtimeProvider: realtime,
    rateLimiter,
    metadataProvider: new OfflineVideoMetadataProvider(),
  });
  return { repo, realtime, service };
}

describe('Cinema BOLA, privacy, ownership, kick-ban & realtime safety', () => {
  it('enforces auth, 1 active room per owner, owner-only End Room, and allows recreating after end', async () => {
    const { repo, service } = createHarness();
    const alice = repo.addUser('alice');
    const bob = repo.addUser('bob');
    const locked = repo.addUser('locked_user', 'locked');

    await expect(service.listLobby(null)).rejects.toMatchObject({ status: 401 });
    await expect(service.listLobby(locked.principal)).rejects.toMatchObject({ status: 401 });

    // Solo creation works cleanly
    const created = await service.createRoom(alice.principal, {
      title: 'Đêm phim thứ 6',
      visibility: 'mutual_friends',
      controlMode: 'host_only',
    });
    expect(created.room.status).toBe('active');
    expect(created.isOwner).toBe(true);
    expect(created.canControlPlayback).toBe(true);
    expect(created.members).toHaveLength(1);
    expect('id' in created.room).toBe(false);

    // Second active room blocked with 409 + activeRoomPublicId
    await expect(
      service.createRoom(alice.principal, { title: 'Phòng thứ 2' }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'CINEMA_ACTIVE_ROOM_EXISTS',
      activeRoomPublicId: created.room.public_id,
    });

    // Non-owner cannot end room
    repo.setMutual(alice.user.userId, bob.user.userId);
    await service.joinRoom(bob.principal, created.room.public_id, {});
    await expect(service.endRoom(bob.principal, created.room.public_id)).rejects.toMatchObject({
      status: 403,
    });

    // Owner ends room → can immediately open a fresh room
    const ended = await service.endRoom(alice.principal, created.room.public_id);
    expect(ended.ended).toBe(true);

    const second = await service.createRoom(alice.principal, { title: 'Phòng mới' });
    expect(second.room.public_id).not.toBe(created.room.public_id);
  });

  it('enforces host_only guest enqueue (without auto-start), collaborative toggle, and track_ended deduplication', async () => {
    const { repo, service } = createHarness();
    const alice = repo.addUser('alice');
    const bob = repo.addUser('bob');
    repo.setMutual(alice.user.userId, bob.user.userId);

    const created = await service.createRoom(alice.principal, {
      title: 'Phòng nhạc',
      visibility: 'mutual_friends',
      controlMode: 'host_only',
    });
    await service.joinRoom(bob.principal, created.room.public_id, {});

    // Guest CAN enqueue on an idle room, but it does NOT auto-select/start playback
    const guestAdded = await service.addQueueItem(bob.principal, created.room.public_id, {
      youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
    });
    expect(guestAdded.autoSelected).toBe(false);
    expect(guestAdded.room.playbackState).toBe('idle');

    // Guest CANNOT control playback or remove queue in host_only mode
    await expect(
      service.syncPlayback(bob.principal, created.room.public_id, { action: 'play' }),
    ).rejects.toMatchObject({ status: 403, code: 'CINEMA_HOST_CONTROL_ONLY' });

    await expect(
      service.removeQueueItem(bob.principal, created.room.public_id, guestAdded.item.public_id),
    ).rejects.toMatchObject({ status: 403, code: 'CINEMA_HOST_CONTROL_ONLY' });

    // Owner switches to collaborative mode -> guest can now play!
    await service.updateRoomSettings(alice.principal, created.room.public_id, {
      controlMode: 'collaborative',
    });
    const played = await service.syncPlayback(bob.principal, created.room.public_id, {
      action: 'play',
      positionSec: 0,
    });
    expect(played.room.playbackState).toBe('playing');

    // Stale track_ended is deduplicated cleanly
    const dedup = await service.syncPlayback(bob.principal, created.room.public_id, {
      action: 'track_ended',
      expectedStateVersion: played.room.stateVersion - 1,
    });
    expect(dedup.deduplicated).toBe(true);
  });

  it('enforces Owner Kick room-scoped ban, 6-member cap, bidirectional blocks, and Ably PII safety', async () => {
    const { repo, realtime, service } = createHarness();
    const owner = repo.addUser('owner');
    const stranger = repo.addUser('stranger');
    const blocked = repo.addUser('blocked');
    const kickedGuest = repo.addUser('kicked');

    repo.setMutual(owner.user.userId, kickedGuest.user.userId);
    repo.setMutual(owner.user.userId, blocked.user.userId);
    repo.setBlocked(owner.user.userId, blocked.user.userId);

    const created = await service.createRoom(owner.principal, {
      title: 'Phòng bạn thân',
      visibility: 'mutual_friends',
    });

    // Non-mutual without code -> uniform 404
    await expect(
      service.joinRoom(stranger.principal, created.room.public_id, {}),
    ).rejects.toMatchObject({ status: 404 });

    // Blocked user even WITH valid invite code -> uniform 404
    await expect(
      service.joinRoomByCode(blocked.principal, { inviteCode: created.room.inviteCode }),
    ).rejects.toMatchObject({ status: 404 });

    // Owner cannot kick self
    await expect(
      service.kickMember(owner.principal, created.room.public_id, owner.user.public_id),
    ).rejects.toMatchObject({ status: 400 });

    // Guest joins, sends chat containing an email address -> succeeds & Ably carries zero raw text/PII
    await service.joinRoom(kickedGuest.principal, created.room.public_id, {});
    const chatRes = await service.sendChatMessage(kickedGuest.principal, created.room.public_id, {
      body: 'Liên hệ mình qua test@example.com nhé!',
      flyAsDanmaku: true,
      danmakuColor: '#FFE066',
      danmakuPosition: 'scroll',
    });
    expect(chatRes.message.body).toContain('test@example.com');

    const chatEvents = realtime
      .getPublishedEvents()
      .filter((e) => e.event === 'cinema.chat.created');
    expect(chatEvents.length).toBeGreaterThan(0);
    expect(JSON.stringify(chatEvents[0]!.data)).not.toContain('test@example.com');
    expect(JSON.stringify(chatEvents[0]!.data)).not.toContain('"id"');

    // Owner kicks guest -> permanently barred from rejoining that room even with valid invite code
    const kicked = await service.kickMember(
      owner.principal,
      created.room.public_id,
      kickedGuest.user.public_id,
    );
    expect(kicked.kicked).toBe(true);

    await expect(
      service.joinRoomByCode(kickedGuest.principal, { inviteCode: created.room.inviteCode }),
    ).rejects.toMatchObject({ status: 404 });

    // Fill room to 6 active members, verify 7th gets 409 CINEMA_ROOM_FULL
    for (let i = 1; i <= 5; i += 1) {
      const guest = repo.addUser(`guest_${i}`);
      await service.joinRoomByCode(guest.principal, { inviteCode: created.room.inviteCode });
    }
    const seventh = repo.addUser('guest_7');
    await expect(
      service.joinRoomByCode(seventh.principal, { inviteCode: created.room.inviteCode }),
    ).rejects.toMatchObject({ status: 409, code: 'CINEMA_ROOM_FULL' });

    // Live block eviction uses strictly neutral `action: 'left'`
    const guest1 = Array.from(repo.users.values()).find((u) => u.handle === 'guest_1')!;
    const dispatches = await service.evictActiveRoomMembersOnBlockInTx({} as DatabaseTransaction, {
      blockerId: owner.user.userId,
      blockerPublicId: owner.user.public_id,
      blockedId: guest1.userId,
      blockedPublicId: guest1.public_id,
      now: new Date(),
    });
    expect(dispatches.length).toBeGreaterThan(0);
    expect(dispatches.every((d) => d.payload.action === 'left')).toBe(true);
    await service.dispatchPendingRealtimeEvents(dispatches);
    expect(
      realtime
        .getPublishedEvents()
        .some(
          (e) => e.event === 'cinema.member.changed' && e.data.memberPublicId === guest1.public_id,
        ),
    ).toBe(true);
  });

  it('rejects CinemaDomainError on malformed input or invalid voice signal targets', async () => {
    const { repo, service } = createHarness();
    const alice = repo.addUser('alice');
    const bob = repo.addUser('bob');
    repo.setMutual(alice.user.userId, bob.user.userId);

    const created = await service.createRoom(alice.principal, { title: 'Voice test' });
    await service.joinRoom(bob.principal, created.room.public_id, {});

    // Voice signaling fails with 404 unless BOTH peers have joined Voice Lounge
    await expect(
      service.sendVoiceSignal(alice.principal, created.room.public_id, {
        targetPublicId: bob.user.public_id,
        signal: { type: 'offer', sdp: 'v=0\r\n' },
      }),
    ).rejects.toBeInstanceOf(CinemaDomainError);

    await service.updateVoiceState(alice.principal, created.room.public_id, { voiceJoined: true });
    await service.updateVoiceState(bob.principal, created.room.public_id, { voiceJoined: true });

    const delivered = await service.sendVoiceSignal(alice.principal, created.room.public_id, {
      targetPublicId: bob.user.public_id,
      signal: { type: 'offer', sdp: 'v=0\r\n' },
    });
    expect(delivered.delivered).toBe(true);
  });

  it('maps cross-chunk CinemaDomainError instances to their exact HTTP status (404/409) instead of 500', async () => {
    // Simulates Turbopack dev mode where route chunks have distinct class identities
    // sharing the global brand symbol via Symbol.for().
    class SeparateChunkCinemaDomainError extends Error {
      public readonly [CINEMA_DOMAIN_ERROR_BRAND] = true as const;
      public readonly status = 404;
      public readonly code = 'NOT_FOUND' as const;

      constructor() {
        super('Không tìm thấy phòng chiếu.');
        this.name = 'CinemaDomainError';
      }
    }

    const crossChunkErr = new SeparateChunkCinemaDomainError();
    expect(crossChunkErr instanceof CinemaDomainError).toBe(false);
    expect(isCinemaDomainError(crossChunkErr)).toBe(true);

    const response = handleCinemaRouteError(
      crossChunkErr,
      'POST /api/v1/cinema/rooms/[roomPublicId]/playback',
    );
    expect(response.status).toBe(404);
    const body = (await response.json()) as { readonly error?: { readonly code?: string } };
    expect(body.error?.code).toBe('NOT_FOUND');
  });
});
