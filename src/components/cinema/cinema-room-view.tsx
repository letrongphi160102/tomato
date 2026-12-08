'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Crown,
  Loader2,
  LogOut,
  Power,
  Share2,
  Shield,
  UserMinus,
  Users,
} from 'lucide-react';

import { useCall } from '@/components/calls/call-context';
import { CinemaShareInviteModal } from '@/components/cinema/cinema-share-invite-modal';
import { CinemaSidePanel } from '@/components/cinema/cinema-side-panel';
import { CinemaStage } from '@/components/cinema/cinema-stage';
import { CinemaVoiceBar } from '@/components/cinema/cinema-voice-bar';
import { UserAvatar } from '@/components/profile/user-avatar';
import { useRealtimePresence } from '@/components/realtime/realtime-presence-context';
import { ConfirmDialog } from '@/components/social/confirm-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { CinemaDanmakuPosition } from '@/core/db/schema/enums';
import type { IceServerConfigDto, IceServersResponseDto } from '@/core/webrtc/types';
import { authFetch, getCsrfTokenFromDocumentCookie } from '@/lib/auth-client';
import { CinemaDanmakuEngine, type DanmakuPreferences } from '@/lib/cinema/danmaku-engine';
import type { CinemaPlayerNativeState, CinemaVideoPlayer } from '@/lib/cinema/player-types';
import {
  CINEMA_REMOTE_ECHO_SUPPRESSION_MS,
  computeExpectedPlaybackSec,
  computeMedianClockOffsetMs,
  evaluatePlaybackDrift,
  isWithinRemoteEchoSuppression,
  type ClockPingSample,
} from '@/lib/cinema/sync-engine';
import { CinemaVoiceMeshEngine } from '@/lib/cinema/voice-mesh-engine';
import { registerActiveCinemaVoiceTeardown } from '@/lib/cinema/voice-session-registry';
import { YoutubeCinemaPlayer } from '@/lib/cinema/youtube-player';
import { translateApiError } from '@/lib/i18n/error-translator';
import { useI18n } from '@/lib/i18n/locale-context';
import type { RealtimeClientEvent } from '@/lib/realtime-client';
import { cn } from '@/lib/utils';
import type { CallSignalPayload } from '@/lib/webrtc/call-engine';
import type {
  CinemaChatMessageDto,
  CinemaMemberDto,
  CinemaRoomDto,
  CinemaRoomSnapshotDto,
} from '@/modules/cinema';
import type { CinemaDanmakuColor } from '@/modules/cinema/cinema.schemas';

const HEARTBEAT_INTERVAL_MS = 20_000;
const SYNC_LOOP_INTERVAL_MS = 1_500;
const DISPLAY_CLOCK_INTERVAL_MS = 500;
const UNMOUNT_LEAVE_DEFER_MS = 200;
const pendingRoomLeaveTimers = new Map<string, number>();
const FALLBACK_STUN_SERVERS: readonly IceServerConfigDto[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export interface CinemaRoomViewProps {
  readonly roomPublicId: string;
  readonly initialInviteCode: string | null;
  readonly currentUserPublicId: string;
}

function parseVoiceSignal(raw: unknown): CallSignalPayload | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if ((obj.type === 'offer' || obj.type === 'answer') && typeof obj.sdp === 'string') {
    return { type: obj.type, sdp: obj.sdp };
  }
  if (obj.type === 'ice-candidate' && typeof obj.candidate === 'string') {
    return {
      type: 'ice-candidate',
      candidate: obj.candidate,
      sdpMid: typeof obj.sdpMid === 'string' ? obj.sdpMid : null,
      sdpMLineIndex: typeof obj.sdpMLineIndex === 'number' ? obj.sdpMLineIndex : null,
      usernameFragment: typeof obj.usernameFragment === 'string' ? obj.usernameFragment : null,
    };
  }
  return null;
}

export function CinemaRoomView({
  roomPublicId,
  initialInviteCode,
  currentUserPublicId,
}: CinemaRoomViewProps) {
  const router = useRouter();
  const { messages: i18nMessages, t } = useI18n();
  const realtime = useRealtimePresence();
  const subscribeCinemaEvents = realtime?.subscribeCinemaEvents;
  const callContext = useCall();

  const [snapshot, setSnapshot] = React.useState<CinemaRoomSnapshotDto | null>(null);
  const [chatMessages, setChatMessages] = React.useState<readonly CinemaChatMessageDto[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [terminalState, setTerminalState] = React.useState<
    'none' | 'ended' | 'kicked' | 'not_found'
  >('none');
  const [statusError, setStatusError] = React.useState<string | null>(null);

  // Playback & UI prefs
  const [displayTimeSec, setDisplayTimeSec] = React.useState(0);
  const [detectedDurationSec, setDetectedDurationSec] = React.useState(0);
  const [isSyncing, setIsSyncing] = React.useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = React.useState(false);
  const [localVolume, setLocalVolume] = React.useState(85);
  const [localMuted, setLocalMuted] = React.useState(false);
  const [captionsEnabled, setCaptionsEnabled] = React.useState(false);
  const [danmakuPrefs, setDanmakuPrefs] = React.useState<DanmakuPreferences>({
    enabled: true,
    topHalfOnly: true,
    opacity: 0.92,
    fontSize: 'md',
  });

  // Modals & confirmations
  const [shareOpen, setShareOpen] = React.useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = React.useState(false);
  const [endingRoom, setEndingRoom] = React.useState(false);
  const [kickTarget, setKickTarget] = React.useState<CinemaMemberDto | null>(null);
  const [kicking, setKicking] = React.useState(false);
  const [togglingControl, setTogglingControl] = React.useState(false);

  // Chat & queue mutation states
  const [sendingChat, setSendingChat] = React.useState(false);
  const [addingQueue, setAddingQueue] = React.useState(false);
  const [queueError, setQueueError] = React.useState<string | null>(null);

  // Voice Lounge state
  const [voiceJoined, setVoiceJoined] = React.useState(false);
  const [voiceJoining, setVoiceJoining] = React.useState(false);
  const [voiceMuted, setVoiceMuted] = React.useState(false);
  const [autoDuckEnabled, setAutoDuckEnabled] = React.useState(true);
  const [isDucking, setIsDucking] = React.useState(false);
  const [speakingPeerIds, setSpeakingPeerIds] = React.useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [isLocalSpeaking, setIsLocalSpeaking] = React.useState(false);
  const [peerVolumes, setPeerVolumes] = React.useState<Record<string, number>>({});
  const [peerMutedMap, setPeerMutedMap] = React.useState<Record<string, boolean>>({});
  const [voiceNotice, setVoiceNotice] = React.useState<string | null>(null);

  // Refs for low-latency engines & concurrency guards
  const mountedRef = React.useRef(true);
  const snapshotRef = React.useRef<CinemaRoomSnapshotDto | null>(null);
  const playerContainerRef = React.useRef<HTMLDivElement | null>(null);
  const danmakuCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const playerRef = React.useRef<CinemaVideoPlayer | null>(null);
  const danmakuEngineRef = React.useRef<CinemaDanmakuEngine | null>(null);
  const voiceEngineRef = React.useRef<CinemaVoiceMeshEngine | null>(null);
  const clockOffsetMsRef = React.useRef(0);
  const loadedVideoIdRef = React.useRef<string | null>(null);
  const suppressRemoteEchoUntilRef = React.useRef(0);
  const minorDriftCountRef = React.useRef(0);
  const lastChatSeqRef = React.useRef(0);
  const chatFetchTimerRef = React.useRef<number | null>(null);
  const nativePauseTimerRef = React.useRef<number | null>(null);
  const joinedRoomRef = React.useRef(false);
  const leaveSentRef = React.useRef(false);
  const voiceJoinedRef = React.useRef(false);
  const localVolumeRef = React.useRef(localVolume);
  const autoDuckRef = React.useRef(autoDuckEnabled);

  React.useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  React.useEffect(() => {
    voiceJoinedRef.current = voiceJoined;
  }, [voiceJoined]);

  React.useEffect(() => {
    localVolumeRef.current = localVolume;
  }, [localVolume]);

  React.useEffect(() => {
    autoDuckRef.current = autoDuckEnabled;
  }, [autoDuckEnabled]);

  const currentItem = React.useMemo(() => {
    if (!snapshot?.room.currentQueueItemPublicId) {
      return null;
    }
    return (
      snapshot.queue.find((q) => q.public_id === snapshot.room.currentQueueItemPublicId) ?? null
    );
  }, [snapshot]);

  // Apply effective player volume (factoring in Voice Lounge auto-ducking)
  React.useEffect(() => {
    const player = playerRef.current;
    if (!player) {
      return;
    }
    const duckFactor = isDucking && autoDuckEnabled && voiceJoined ? 0.45 : 1;
    player.setVolume(Math.round(localVolume * duckFactor));
    player.setMuted(localMuted);
  }, [localVolume, localMuted, isDucking, autoDuckEnabled, voiceJoined]);

  // Initialize Danmaku Canvas engine once room renders
  React.useEffect(() => {
    const canvas = danmakuCanvasRef.current;
    if (!canvas || !snapshot) {
      return;
    }
    const engine = new CinemaDanmakuEngine(canvas, danmakuPrefs);
    danmakuEngineRef.current = engine;

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      engine.destroy();
      danmakuEngineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(snapshot)]);

  React.useEffect(() => {
    danmakuEngineRef.current?.setPreferences(danmakuPrefs);
  }, [danmakuPrefs]);

  // Helper: sync YouTube player to authoritative room state
  const applyAuthoritativeRoomToPlayer = React.useCallback(
    (room: CinemaRoomDto, itemVideoId: string | null) => {
      const player = playerRef.current;
      if (!player || !itemVideoId) {
        return;
      }
      const expectedSec = computeExpectedPlaybackSec(
        {
          playbackState: room.playbackState,
          playbackAnchorSec: room.playbackAnchorSec,
          playbackAnchorAtMs: room.playbackAnchorAtMs,
          playbackRate: room.playbackRate,
          stateVersion: room.stateVersion,
        },
        Date.now(),
        clockOffsetMsRef.current,
      );

      if (nativePauseTimerRef.current !== null) {
        window.clearTimeout(nativePauseTimerRef.current);
        nativePauseTimerRef.current = null;
      }

      suppressRemoteEchoUntilRef.current = Date.now() + CINEMA_REMOTE_ECHO_SUPPRESSION_MS;
      player.setPlaybackRate(room.playbackRate);

      if (loadedVideoIdRef.current !== itemVideoId) {
        loadedVideoIdRef.current = itemVideoId;
        setDetectedDurationSec(0);
        player.loadVideo(itemVideoId, expectedSec, room.playbackState === 'playing');
      } else {
        const localPos = player.getCurrentTime();
        if (Math.abs(expectedSec - localPos) >= 0.85) {
          player.seekTo(expectedSec);
        }
        const nativeState = player.getState();
        if (room.playbackState === 'playing') {
          if (nativeState !== 'playing' && nativeState !== 'buffering') {
            player.play();
          }
        } else if (nativeState !== 'paused') {
          player.pause();
        }
      }
      setDisplayTimeSec(expectedSec);
    },
    [],
  );

  // Helper: fetch fresh full room snapshot (on member/queue changes)
  const refreshSnapshot = React.useCallback(async () => {
    try {
      const res = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}`, { method: 'GET' });
      if (!mountedRef.current) {
        return;
      }
      if (res.status === 409) {
        setTerminalState('ended');
        return;
      }
      if (res.status === 404) {
        setTerminalState('not_found');
        return;
      }
      if (!res.ok) {
        return;
      }
      const fresh = (await res.json()) as CinemaRoomSnapshotDto;
      if (!mountedRef.current) {
        return;
      }
      if (fresh.room.status === 'ended') {
        setTerminalState('ended');
        return;
      }
      setSnapshot(fresh);
      const nextItem =
        fresh.queue.find((q) => q.public_id === fresh.room.currentQueueItemPublicId) ?? null;
      if (nextItem) {
        applyAuthoritativeRoomToPlayer(fresh.room, nextItem.sourceVideoId);
      } else {
        loadedVideoIdRef.current = null;
        playerRef.current?.pause();
      }
    } catch {
      // Transient refresh errors recover on next heartbeat/event.
    }
  }, [roomPublicId, applyAuthoritativeRoomToPlayer]);

  // Helper: fetch incremental chat messages (`?afterSeq=`) & emit Danmaku
  const fetchDeltaMessages = React.useCallback(async () => {
    const afterSeq = lastChatSeqRef.current;
    try {
      const res = await authFetch(
        `/api/v1/cinema/rooms/${roomPublicId}/messages?afterSeq=${afterSeq}&limit=50`,
        { method: 'GET' },
      );
      if (!res.ok || !mountedRef.current) {
        return;
      }
      const data = (await res.json()) as { readonly messages: readonly CinemaChatMessageDto[] };
      if (!Array.isArray(data.messages) || data.messages.length === 0) {
        return;
      }
      const newestSeq = data.messages[data.messages.length - 1]!.seq;
      if (newestSeq > lastChatSeqRef.current) {
        lastChatSeqRef.current = newestSeq;
      }

      setChatMessages((prev) => {
        const seen = new Set(prev.map((m) => m.public_id));
        const appended = data.messages.filter((m) => !seen.has(m.public_id));
        if (appended.length === 0) {
          return prev;
        }
        for (const msg of appended) {
          if (msg.flyAsDanmaku) {
            danmakuEngineRef.current?.emitComment({
              text: msg.body,
              color: msg.danmakuColor,
              position: 'scroll',
              isMine: msg.sender.public_id === currentUserPublicId,
              senderName: msg.sender.fullName,
              senderAvatarUrl: msg.sender.avatarUrl,
            });
          }
        }
        return [...prev, ...appended].slice(-120);
      });
    } catch {
      // Ignore transient delta fetch failures.
    }
  }, [roomPublicId, currentUserPublicId]);

  const scheduleDeltaMessageFetch = React.useCallback(() => {
    if (chatFetchTimerRef.current !== null) {
      return;
    }
    chatFetchTimerRef.current = window.setTimeout(() => {
      chatFetchTimerRef.current = null;
      void fetchDeltaMessages();
    }, 35);
  }, [fetchDeltaMessages]);

  // Teardown local Voice Mesh cleanly
  const teardownVoiceLocal = React.useCallback(
    (notifyServer: boolean) => {
      const wasJoined = voiceJoinedRef.current;
      voiceJoinedRef.current = false;
      setVoiceJoined(false);
      setVoiceJoining(false);
      setVoiceMuted(false);
      setIsDucking(false);
      setSpeakingPeerIds(new Set());
      setIsLocalSpeaking(false);

      if (voiceEngineRef.current) {
        voiceEngineRef.current.destroy();
        voiceEngineRef.current = null;
      }

      if (notifyServer && wasJoined) {
        void authFetch(`/api/v1/cinema/rooms/${roomPublicId}/voice`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ voiceJoined: false, voiceMuted: false }),
        }).catch(() => undefined);
      }
    },
    [roomPublicId],
  );

  // Register cross-module teardown hook so CallProvider / Logout always cleanly close Cinema Voice!
  React.useEffect(() => {
    if (!voiceJoined) {
      return;
    }
    return registerActiveCinemaVoiceTeardown(() => {
      teardownVoiceLocal(true);
    });
  }, [voiceJoined, teardownVoiceLocal]);

  // Initial Join + 3-ping NTP Clock Offset + StrictMode-safe Keepalive Leave teardown
  React.useEffect(() => {
    mountedRef.current = true;
    leaveSentRef.current = false;

    // Cancel any deferred leave timer from an immediate remount (e.g. React 19 Strict Mode).
    const existingDeferredLeave = pendingRoomLeaveTimers.get(roomPublicId);
    if (existingDeferredLeave !== undefined) {
      window.clearTimeout(existingDeferredLeave);
      pendingRoomLeaveTimers.delete(roomPublicId);
    }

    let cancelled = false;
    const joinAbortController = new AbortController();

    void (async () => {
      setLoading(true);
      setStatusError(null);
      try {
        const joinRes = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(initialInviteCode ? { inviteCode: initialInviteCode } : {}),
          signal: joinAbortController.signal,
        });

        if (cancelled || !mountedRef.current) {
          return;
        }

        if (joinRes.status === 404) {
          setTerminalState('not_found');
          setLoading(false);
          return;
        }
        if (joinRes.status === 409) {
          const errBody = (await joinRes.json().catch(() => null)) as {
            readonly error?: { readonly code?: string; readonly message?: string };
          } | null;
          if (errBody?.error?.code === 'CINEMA_ROOM_ENDED') {
            setTerminalState('ended');
          } else {
            setStatusError(translateApiError(errBody?.error ?? {}, i18nMessages));
          }
          setLoading(false);
          return;
        }
        if (!joinRes.ok) {
          const errBody = (await joinRes.json().catch(() => null)) as {
            readonly error?: { readonly code?: string; readonly message?: string };
          } | null;
          setStatusError(translateApiError(errBody?.error ?? {}, i18nMessages));
          setLoading(false);
          return;
        }

        const initialSnapshot = (await joinRes.json()) as CinemaRoomSnapshotDto;
        if (cancelled || !mountedRef.current) {
          return;
        }

        joinedRoomRef.current = true;

        // Strip `?code=` immediately so invite codes never linger in browser history
        if (initialInviteCode && typeof window !== 'undefined') {
          const cleanUrl = `/cinema/${initialSnapshot.room.public_id}`;
          window.history.replaceState(null, '', cleanUrl);
        }

        setSnapshot(initialSnapshot);
        setChatMessages(initialSnapshot.recentMessages);
        lastChatSeqRef.current =
          initialSnapshot.recentMessages.length > 0
            ? initialSnapshot.recentMessages[initialSnapshot.recentMessages.length - 1]!.seq
            : initialSnapshot.room.nextChatSeq;
        setLoading(false);

        // 3-sample NTP clock offset calibration
        const samples: ClockPingSample[] = [];
        for (let i = 0; i < 3; i += 1) {
          if (cancelled || !mountedRef.current) {
            return;
          }
          const t0 = Date.now();
          const pingRes = await authFetch('/api/v1/cinema/time', {
            method: 'GET',
            signal: joinAbortController.signal,
          });
          const t1 = Date.now();
          if (cancelled || !mountedRef.current) {
            return;
          }
          if (pingRes.ok) {
            const payload = (await pingRes.json()) as { readonly serverNowMs?: number };
            if (typeof payload.serverNowMs === 'number') {
              samples.push({
                clientSendMs: t0,
                clientRecvMs: t1,
                serverNowMs: payload.serverNowMs,
              });
            }
          }
        }
        if (samples.length > 0 && !cancelled && mountedRef.current) {
          clockOffsetMsRef.current = computeMedianClockOffsetMs(samples);
        }
      } catch {
        if (!cancelled && !joinAbortController.signal.aborted && mountedRef.current) {
          setStatusError(i18nMessages.errors.api.INTERNAL_ERROR);
          setLoading(false);
        }
      }
    })();

    const sendKeepaliveLeave = () => {
      if (!joinedRoomRef.current || leaveSentRef.current) {
        return;
      }
      leaveSentRef.current = true;
      joinedRoomRef.current = false;
      teardownVoiceLocal(false);
      const csrfToken = getCsrfTokenFromDocumentCookie();
      try {
        void fetch(`/api/v1/cinema/rooms/${roomPublicId}/leave`, {
          method: 'POST',
          credentials: 'same-origin',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
          },
          body: '{}',
        });
      } catch {
        // Ignore teardown network errors.
      }
    };

    window.addEventListener('pagehide', sendKeepaliveLeave);
    return () => {
      cancelled = true;
      mountedRef.current = false;
      joinAbortController.abort();
      window.removeEventListener('pagehide', sendKeepaliveLeave);
      if (chatFetchTimerRef.current !== null) {
        window.clearTimeout(chatFetchTimerRef.current);
        chatFetchTimerRef.current = null;
      }
      teardownVoiceLocal(false);
      if (joinedRoomRef.current && !leaveSentRef.current) {
        const timerId = window.setTimeout(() => {
          pendingRoomLeaveTimers.delete(roomPublicId);
          sendKeepaliveLeave();
        }, UNMOUNT_LEAVE_DEFER_MS);
        pendingRoomLeaveTimers.set(roomPublicId, timerId);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomPublicId]);

  const hasSnapshot = snapshot !== null;
  const detectedDurationSecRef = React.useRef(detectedDurationSec);
  React.useEffect(() => {
    detectedDurationSecRef.current = detectedDurationSec;
  }, [detectedDurationSec]);

  // Mount YouTube player when container is ready
  React.useEffect(() => {
    const container = playerContainerRef.current;
    const initialSnapshot = snapshotRef.current;
    if (!container || !hasSnapshot || !initialSnapshot || playerRef.current) {
      return;
    }

    const activeItem =
      initialSnapshot.queue.find(
        (q) => q.public_id === initialSnapshot.room.currentQueueItemPublicId,
      ) ?? null;
    const expectedSec = computeExpectedPlaybackSec(
      initialSnapshot.room,
      Date.now(),
      clockOffsetMsRef.current,
    );

    if (activeItem) {
      loadedVideoIdRef.current = activeItem.sourceVideoId;
      if (initialSnapshot.room.playbackState === 'playing') {
        suppressRemoteEchoUntilRef.current = Date.now() + CINEMA_REMOTE_ECHO_SUPPRESSION_MS;
      }
    }

    const syncNativeControlAction = (payload: Record<string, unknown>) => {
      suppressRemoteEchoUntilRef.current = Date.now() + CINEMA_REMOTE_ECHO_SUPPRESSION_MS;
      void authFetch(`/api/v1/cinema/rooms/${roomPublicId}/playback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then(async (res) => {
          if (!res.ok || !mountedRef.current) {
            return;
          }
          const data = (await res.json()) as { readonly room: CinemaRoomDto };
          setSnapshot((prev) => (prev ? { ...prev, room: data.room } : prev));
          const nextItem =
            snapshotRef.current?.queue.find(
              (q) => q.public_id === data.room.currentQueueItemPublicId,
            ) ?? null;
          if (nextItem) {
            applyAuthoritativeRoomToPlayer(data.room, nextItem.sourceVideoId);
          }
        })
        .catch(() => undefined);
    };

    const clearPendingNativePause = () => {
      if (nativePauseTimerRef.current !== null) {
        window.clearTimeout(nativePauseTimerRef.current);
        nativePauseTimerRef.current = null;
      }
    };

    const player = new YoutubeCinemaPlayer(
      container,
      {
        onReady: () => {
          player.setVolume(localVolumeRef.current);
          player.setMuted(localMuted);
        },
        onDurationDetected: (durSec) => {
          if (!mountedRef.current) {
            return;
          }
          setDetectedDurationSec(durSec);
          const snap = snapshotRef.current;
          if (snap?.canControlPlayback && snap.room.currentQueueItemPublicId) {
            const cur = snap.queue.find((q) => q.public_id === snap.room.currentQueueItemPublicId);
            if (cur && cur.durationSec === null) {
              void authFetch(`/api/v1/cinema/rooms/${roomPublicId}/playback`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'report_duration', durationSec: durSec }),
              }).catch(() => undefined);
            }
          }
        },
        onAutoplayBlocked: () => {
          if (mountedRef.current) {
            setLocalMuted(true);
            setAutoplayBlocked(true);
          }
        },
        onCaptionsChange: (enabled: boolean) => {
          if (mountedRef.current) {
            setCaptionsEnabled(enabled);
          }
        },
        onStateChange: (nativeState: CinemaPlayerNativeState) => {
          if (!mountedRef.current) {
            return;
          }

          if (nativeState === 'playing' || nativeState === 'buffering' || nativeState === 'ended') {
            clearPendingNativePause();
          }

          const snap = snapshotRef.current;
          if (!snap) {
            return;
          }

          if (nativeState === 'ended') {
            if (snap.canControlPlayback) {
              syncNativeControlAction({
                action: 'track_ended',
                expectedStateVersion: snap.room.stateVersion,
              });
            }
            return;
          }

          if (isWithinRemoteEchoSuppression(Date.now(), suppressRemoteEchoUntilRef.current)) {
            return;
          }

          const currentPos = Math.max(0, player.getCurrentTime());
          const expectedNow = computeExpectedPlaybackSec(
            snap.room,
            Date.now(),
            clockOffsetMsRef.current,
            detectedDurationSecRef.current || null,
          );

          if (nativeState === 'playing') {
            setAutoplayBlocked(false);
            if (snap.canControlPlayback) {
              if (snap.room.playbackState !== 'playing') {
                // Native YouTube play button clicked -> trigger Tomato's synced Play action automatically.
                syncNativeControlAction({ action: 'play', positionSec: currentPos });
              } else if (Math.abs(currentPos - expectedNow) >= 2.0) {
                // Authorized controller scrubbed YouTube's native progress bar.
                syncNativeControlAction({ action: 'seek', positionSec: currentPos });
              }
            } else if (snap.room.playbackState !== 'playing') {
              // Viewer without playback permission stays synced to room's paused/idle state.
              suppressRemoteEchoUntilRef.current = Date.now() + CINEMA_REMOTE_ECHO_SUPPRESSION_MS;
              player.pause();
              player.seekTo(expectedNow);
            }
            return;
          }

          if (nativeState === 'paused') {
            const dur = player.getDuration() || detectedDurationSecRef.current;
            if (dur > 0 && currentPos >= dur - 0.5) {
              return;
            }
            clearPendingNativePause();
            nativePauseTimerRef.current = window.setTimeout(() => {
              nativePauseTimerRef.current = null;
              if (!mountedRef.current || player.getState() !== 'paused') {
                return;
              }
              if (isWithinRemoteEchoSuppression(Date.now(), suppressRemoteEchoUntilRef.current)) {
                return;
              }
              const latestSnap = snapshotRef.current;
              if (!latestSnap || latestSnap.room.playbackState !== 'playing') {
                return;
              }
              const latestPos = Math.max(0, player.getCurrentTime());
              if (latestSnap.canControlPlayback) {
                syncNativeControlAction({ action: 'pause', positionSec: latestPos });
              } else {
                const latestExpected = computeExpectedPlaybackSec(
                  latestSnap.room,
                  Date.now(),
                  clockOffsetMsRef.current,
                  detectedDurationSecRef.current || null,
                );
                suppressRemoteEchoUntilRef.current = Date.now() + CINEMA_REMOTE_ECHO_SUPPRESSION_MS;
                player.seekTo(latestExpected);
                player.play();
              }
            }, 220);
          }
        },
      },
      activeItem
        ? {
            videoId: activeItem.sourceVideoId,
            startSec: expectedSec,
            autoplay: initialSnapshot.room.playbackState === 'playing',
          }
        : undefined,
    );

    playerRef.current = player;

    return () => {
      clearPendingNativePause();
      player.destroy();
      playerRef.current = null;
      loadedVideoIdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSnapshot]);

  // Heartbeat loop (20s) + Drift reconciliation loop (1.5s) + Smooth UI clock (500ms)
  React.useEffect(() => {
    if (!hasSnapshot || terminalState !== 'none') {
      return;
    }

    const hbTimer = window.setInterval(() => {
      void authFetch(`/api/v1/cinema/rooms/${roomPublicId}/heartbeat`, { method: 'POST' })
        .then((res) => {
          if (res.status === 404 && mountedRef.current) {
            setTerminalState('not_found');
          }
        })
        .catch(() => undefined);
    }, HEARTBEAT_INTERVAL_MS);

    const clockTimer = window.setInterval(() => {
      const player = playerRef.current;
      const snap = snapshotRef.current;
      if (!snap) {
        return;
      }
      if (player && loadedVideoIdRef.current) {
        const curTime = player.getCurrentTime();
        if (curTime > 0 || snap.room.playbackState !== 'playing') {
          setDisplayTimeSec(curTime);
        }
        const dur = player.getDuration();
        if (dur > 0) {
          setDetectedDurationSec(dur);
        }
      }
    }, DISPLAY_CLOCK_INTERVAL_MS);

    const syncTimer = window.setInterval(() => {
      const player = playerRef.current;
      const snap = snapshotRef.current;
      if (!player || !snap || !loadedVideoIdRef.current) {
        return;
      }
      if (isWithinRemoteEchoSuppression(Date.now(), suppressRemoteEchoUntilRef.current)) {
        return;
      }
      const evaluation = evaluatePlaybackDrift({
        anchor: snap.room,
        localPositionSec: player.getCurrentTime(),
        clientNowMs: Date.now(),
        clockOffsetMs: clockOffsetMsRef.current,
        durationSec: detectedDurationSecRef.current || null,
        consecutiveMinorDrifts: minorDriftCountRef.current,
      });

      if (evaluation.kind === 'noop') {
        minorDriftCountRef.current = 0;
        setIsSyncing(false);
        player.setPlaybackRate(snap.room.playbackRate);
      } else if (evaluation.kind === 'nudge') {
        minorDriftCountRef.current += 1;
        setIsSyncing(true);
        player.setPlaybackRate(evaluation.nudgeRate);
      } else {
        minorDriftCountRef.current = 0;
        setIsSyncing(true);
        suppressRemoteEchoUntilRef.current = Date.now() + CINEMA_REMOTE_ECHO_SUPPRESSION_MS;
        player.setPlaybackRate(snap.room.playbackRate);
        player.seekTo(evaluation.expectedSec);
        window.setTimeout(() => {
          if (mountedRef.current) {
            setIsSyncing(false);
          }
        }, 600);
      }
    }, SYNC_LOOP_INTERVAL_MS);

    return () => {
      window.clearInterval(hbTimer);
      window.clearInterval(clockTimer);
      window.clearInterval(syncTimer);
    };
  }, [hasSnapshot, terminalState, roomPublicId]);

  // Keep Voice Mesh peers synced whenever member voice state changes
  React.useEffect(() => {
    if (!voiceJoined || !voiceEngineRef.current || !snapshot) {
      return;
    }
    const remoteVoiceIds = snapshot.members
      .filter((m) => m.voiceJoined && m.public_id !== currentUserPublicId)
      .map((m) => m.public_id);
    void voiceEngineRef.current.syncPeers(remoteVoiceIds);
  }, [voiceJoined, snapshot, currentUserPublicId]);

  // Subscribe to multiplexed `cinema.*` Realtime events
  React.useEffect(() => {
    if (!subscribeCinemaEvents) {
      return;
    }
    return subscribeCinemaEvents((incoming: RealtimeClientEvent) => {
      if (!mountedRef.current) {
        return;
      }
      const data = incoming.data;
      if (data.roomPublicId !== roomPublicId) {
        return;
      }

      if (incoming.event === 'cinema.room.ended') {
        teardownVoiceLocal(false);
        setTerminalState('ended');
        return;
      }

      if (incoming.event === 'cinema.member.changed') {
        const action = data.action;
        const memberPublicId = typeof data.memberPublicId === 'string' ? data.memberPublicId : '';
        if (memberPublicId === currentUserPublicId && (action === 'kicked' || action === 'left')) {
          teardownVoiceLocal(false);
          setTerminalState(action === 'kicked' ? 'kicked' : 'not_found');
          return;
        }
        void refreshSnapshot();
        return;
      }

      if (incoming.event === 'cinema.room.updated' || incoming.event === 'cinema.queue.updated') {
        void refreshSnapshot();
        return;
      }

      if (incoming.event === 'cinema.playback.synced') {
        const stateVersion = typeof data.stateVersion === 'number' ? data.stateVersion : 0;
        const currentSnap = snapshotRef.current;
        if (!currentSnap || stateVersion < currentSnap.room.stateVersion) {
          return;
        }
        const updatedRoom: CinemaRoomDto = {
          ...currentSnap.room,
          currentQueueItemPublicId:
            typeof data.currentQueueItemPublicId === 'string'
              ? data.currentQueueItemPublicId
              : null,
          playbackState:
            data.playbackState === 'playing' ||
            data.playbackState === 'paused' ||
            data.playbackState === 'idle'
              ? data.playbackState
              : currentSnap.room.playbackState,
          playbackAnchorSec:
            typeof data.playbackAnchorSec === 'number'
              ? data.playbackAnchorSec
              : currentSnap.room.playbackAnchorSec,
          playbackAnchorAtMs:
            typeof data.playbackAnchorAtMs === 'number'
              ? data.playbackAnchorAtMs
              : currentSnap.room.playbackAnchorAtMs,
          playbackRate:
            typeof data.playbackRate === 'number'
              ? data.playbackRate
              : currentSnap.room.playbackRate,
          stateVersion,
        };
        setSnapshot((prev) => (prev ? { ...prev, room: updatedRoom } : prev));
        const item =
          currentSnap.queue.find((q) => q.public_id === updatedRoom.currentQueueItemPublicId) ??
          null;
        if (item) {
          applyAuthoritativeRoomToPlayer(updatedRoom, item.sourceVideoId);
        } else if (updatedRoom.currentQueueItemPublicId) {
          void refreshSnapshot();
        }
        return;
      }

      if (incoming.event === 'cinema.chat.created') {
        scheduleDeltaMessageFetch();
        return;
      }

      if (incoming.event === 'cinema.voice.signal') {
        const fromPublicId = typeof data.fromPublicId === 'string' ? data.fromPublicId : '';
        const signal = parseVoiceSignal(data.signal);
        if (fromPublicId && signal && voiceEngineRef.current) {
          void voiceEngineRef.current.handleRemoteSignal(fromPublicId, signal);
        }
      }
    });
  }, [
    subscribeCinemaEvents,
    roomPublicId,
    currentUserPublicId,
    teardownVoiceLocal,
    refreshSnapshot,
    applyAuthoritativeRoomToPlayer,
    scheduleDeltaMessageFetch,
  ]);

  // =========================================================================
  // Playback, Queue, Chat, Reaction, Voice & Room Control Handlers
  // =========================================================================

  async function dispatchPlayback(payload: Record<string, unknown>) {
    const res = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/playback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return;
    }
    const data = (await res.json()) as { readonly room: CinemaRoomDto };
    setSnapshot((prev) => (prev ? { ...prev, room: data.room } : prev));
    const item =
      snapshotRef.current?.queue.find((q) => q.public_id === data.room.currentQueueItemPublicId) ??
      null;
    if (item) {
      applyAuthoritativeRoomToPlayer(data.room, item.sourceVideoId);
    }
  }

  function handlePlayPause() {
    const snap = snapshotRef.current;
    if (!snap || !snap.canControlPlayback) {
      return;
    }
    const pos = playerRef.current?.getCurrentTime() ?? displayTimeSec;
    const action = snap.room.playbackState === 'playing' ? 'pause' : 'play';
    void dispatchPlayback({ action, positionSec: Math.max(0, pos) });
  }

  function handleSeek(targetSec: number) {
    if (!snapshotRef.current?.canControlPlayback) {
      return;
    }
    setDisplayTimeSec(targetSec);
    void dispatchPlayback({ action: 'seek', positionSec: Math.max(0, targetSec) });
  }

  function handleRateChange(rate: number) {
    if (!snapshotRef.current?.canControlPlayback) {
      return;
    }
    const pos = playerRef.current?.getCurrentTime() ?? displayTimeSec;
    void dispatchPlayback({ action: 'rate', playbackRate: rate, positionSec: Math.max(0, pos) });
  }

  function handleSelectQueueItem(itemPublicId: string) {
    if (!snapshotRef.current?.canControlPlayback) {
      return;
    }
    void dispatchPlayback({ action: 'select_item', itemPublicId, positionSec: 0 });
  }

  async function handleAddQueueUrl(youtubeUrl: string): Promise<boolean> {
    setAddingQueue(true);
    setQueueError(null);
    try {
      const res = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ youtubeUrl }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as {
          readonly error?: { readonly code?: string; readonly message?: string };
        } | null;
        setQueueError(translateApiError(errBody?.error ?? {}, i18nMessages));
        return false;
      }
      await refreshSnapshot();
      return true;
    } catch {
      setQueueError(i18nMessages.errors.api.INTERNAL_ERROR);
      return false;
    } finally {
      setAddingQueue(false);
    }
  }

  async function handleRemoveQueueItem(itemPublicId: string) {
    const res = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/queue/${itemPublicId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await refreshSnapshot();
    }
  }

  async function handleReorderQueue(orderedItemPublicIds: readonly string[]) {
    const res = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/queue/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedItemPublicIds }),
    });
    if (res.ok) {
      await refreshSnapshot();
    }
  }

  async function handleSendChat(params: {
    readonly body: string;
    readonly flyAsDanmaku: boolean;
    readonly danmakuColor: CinemaDanmakuColor;
    readonly danmakuPosition: CinemaDanmakuPosition;
  }): Promise<boolean> {
    setSendingChat(true);
    try {
      const videoTime =
        loadedVideoIdRef.current && playerRef.current
          ? Math.max(0, Math.floor(playerRef.current.getCurrentTime()))
          : null;
      const res = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...params,
          videoTimeSec: videoTime,
        }),
      });
      if (!res.ok) {
        return false;
      }
      const data = (await res.json()) as { readonly message: CinemaChatMessageDto };
      if (data.message.seq > lastChatSeqRef.current) {
        lastChatSeqRef.current = data.message.seq;
      }
      setChatMessages((prev) => {
        if (prev.some((m) => m.public_id === data.message.public_id)) {
          return prev;
        }
        return [...prev, data.message].slice(-120);
      });
      if (data.message.flyAsDanmaku) {
        danmakuEngineRef.current?.emitComment({
          text: data.message.body,
          color: data.message.danmakuColor,
          position: 'scroll',
          isMine: true,
          senderName: data.message.sender.fullName,
          senderAvatarUrl: data.message.sender.avatarUrl,
        });
      }
      return true;
    } finally {
      setSendingChat(false);
    }
  }

  async function handleToggleControlMode() {
    if (!snapshot || !snapshot.isOwner || togglingControl) {
      return;
    }
    setTogglingControl(true);
    const nextMode = snapshot.room.controlMode === 'host_only' ? 'collaborative' : 'host_only';
    try {
      const res = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ controlMode: nextMode }),
      });
      if (res.ok) {
        await refreshSnapshot();
      }
    } finally {
      setTogglingControl(false);
    }
  }

  async function handleRotateInviteCode() {
    const res = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/invite-code/rotate`, {
      method: 'POST',
    });
    if (res.ok) {
      await refreshSnapshot();
    }
  }

  async function handleConfirmEndRoom() {
    if (endingRoom) {
      return;
    }
    setEndingRoom(true);
    try {
      const res = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/end`, {
        method: 'POST',
      });
      if (res.ok) {
        leaveSentRef.current = true;
        joinedRoomRef.current = false;
        const pendingTimer = pendingRoomLeaveTimers.get(roomPublicId);
        if (pendingTimer !== undefined) {
          window.clearTimeout(pendingTimer);
          pendingRoomLeaveTimers.delete(roomPublicId);
        }
        teardownVoiceLocal(false);
        setConfirmEndOpen(false);
        router.push('/cinema');
      }
    } finally {
      setEndingRoom(false);
    }
  }

  async function handleConfirmKick() {
    if (!kickTarget || kicking) {
      return;
    }
    setKicking(true);
    try {
      const res = await authFetch(
        `/api/v1/cinema/rooms/${roomPublicId}/members/${kickTarget.public_id}/kick`,
        { method: 'POST' },
      );
      if (res.ok) {
        setKickTarget(null);
        await refreshSnapshot();
      }
    } finally {
      setKicking(false);
    }
  }

  async function handleLeaveRoomClick() {
    leaveSentRef.current = true;
    joinedRoomRef.current = false;
    const pendingTimer = pendingRoomLeaveTimers.get(roomPublicId);
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      pendingRoomLeaveTimers.delete(roomPublicId);
    }
    teardownVoiceLocal(false);
    await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/leave`, { method: 'POST' }).catch(
      () => undefined,
    );
    router.push('/cinema');
  }

  async function handleJoinVoice() {
    if (voiceJoining || voiceJoined) {
      return;
    }
    setVoiceNotice(null);

    // Hardware mic conflict guard with 1-on-1 DM calls
    if (callContext && callContext.phase !== 'idle') {
      setVoiceNotice(i18nMessages.cinema.voice.busyInDmCall);
      return;
    }

    setVoiceJoining(true);
    try {
      let iceServers: readonly IceServerConfigDto[] = FALLBACK_STUN_SERVERS;
      try {
        const iceRes = await authFetch('/api/v1/calls/ice-servers', { method: 'POST' });
        if (iceRes.ok) {
          const iceData = (await iceRes.json()) as Partial<IceServersResponseDto>;
          if (Array.isArray(iceData.iceServers) && iceData.iceServers.length > 0) {
            iceServers = iceData.iceServers;
          }
        }
      } catch {
        // Fall back to STUN servers cleanly.
      }

      const mesh = new CinemaVoiceMeshEngine({
        selfPublicId: currentUserPublicId,
        iceServers,
        callbacks: {
          onSendSignal: async (targetPublicId, signal) => {
            await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/voice/signal`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ targetPublicId, signal }),
            });
          },
          onSpeakingMapChanged: (peers, localSpeaking) => {
            if (mountedRef.current) {
              setSpeakingPeerIds(new Set(peers));
              setIsLocalSpeaking(localSpeaking);
            }
          },
          onAnyRemoteSpeakingChanged: (anySpeaking) => {
            if (mountedRef.current) {
              setIsDucking(anySpeaking && autoDuckRef.current);
            }
          },
        },
      });

      await mesh.start(false);
      if (!mountedRef.current) {
        mesh.destroy();
        return;
      }

      const voiceRes = await authFetch(`/api/v1/cinema/rooms/${roomPublicId}/voice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voiceJoined: true, voiceMuted: false }),
      });
      if (!voiceRes.ok) {
        mesh.destroy();
        setVoiceNotice(i18nMessages.cinema.voice.micError);
        return;
      }

      voiceEngineRef.current = mesh;
      voiceJoinedRef.current = true;
      setVoiceJoined(true);
      setVoiceMuted(false);
      await refreshSnapshot();
    } catch {
      setVoiceNotice(i18nMessages.cinema.voice.micError);
    } finally {
      if (mountedRef.current) {
        setVoiceJoining(false);
      }
    }
  }

  function handleToggleVoiceMute() {
    if (!voiceJoined || !voiceEngineRef.current) {
      return;
    }
    const nextMuted = !voiceMuted;
    setVoiceMuted(nextMuted);
    voiceEngineRef.current.setLocalMuted(nextMuted);
    void authFetch(`/api/v1/cinema/rooms/${roomPublicId}/voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voiceJoined: true, voiceMuted: nextMuted }),
    }).catch(() => undefined);
  }

  // =========================================================================
  // Render States
  // =========================================================================

  if (loading) {
    return (
      <div className="flex min-h-[65vh] items-center justify-center">
        <Loader2 className="size-7 animate-spin text-primary" aria-hidden="true" />
      </div>
    );
  }

  if (terminalState !== 'none' || !snapshot) {
    const heading =
      terminalState === 'ended'
        ? t('cinema.room.endedTitle')
        : terminalState === 'kicked'
          ? t('cinema.room.kickedTitle')
          : statusError || t('cinema.room.notFoundTitle');

    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 text-center">
        <p className="text-lg font-bold text-foreground">{heading}</p>
        <Button asChild className="h-11 rounded-xl px-5 font-semibold">
          <Link href="/cinema">{t('cinema.room.endedAction')}</Link>
        </Button>
      </div>
    );
  }

  const { room, members, queue, isOwner, canControlPlayback } = snapshot;

  return (
    <div className="flex flex-col gap-3 lg:h-[calc(100dvh-7.25rem)] lg:min-h-0">
      {/* Slim Room Top Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/80 bg-card/95 px-3 py-2 shadow-xs">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void handleLeaveRoomClick()}
            aria-label={t('cinema.room.backToHub')}
            className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="size-4.5" aria-hidden="true" />
          </button>

          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">
            <span className="size-1.5 animate-pulse rounded-full bg-white" />
            {t('cinema.room.liveBadge')}
          </span>

          <h1 className="min-w-0 truncate text-sm font-bold text-foreground sm:text-base">
            {room.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Members Popover (with Owner Kick!) */}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-border/80 bg-background px-2.5 text-xs font-semibold tabular-nums text-foreground transition-colors hover:bg-accent"
              >
                <Users className="size-3.5 text-primary" aria-hidden="true" />
                <span>
                  {t('cinema.room.membersButton', {
                    count: members.length,
                    max: room.maxParticipants,
                  })}
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={8}
              className="z-[60] w-64 space-y-1.5 rounded-xl p-2.5"
            >
              <div className="px-1.5 pb-1 text-xs font-bold text-muted-foreground">
                {t('cinema.room.membersTitle', {
                  count: members.length,
                  max: room.maxParticipants,
                })}
              </div>
              {members.map((member) => (
                <div
                  key={member.public_id}
                  className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <UserAvatar fullName={member.fullName} avatarUrl={member.avatarUrl} size="xs" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-foreground">
                        {member.fullName}
                      </div>
                      {member.isOwner || member.isActiveHost ? (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-primary">
                          <Crown className="size-2.5" aria-hidden="true" />
                          {member.isOwner
                            ? t('cinema.room.ownerBadge')
                            : t('cinema.room.hostBadge')}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {isOwner && member.public_id !== currentUserPublicId ? (
                    <button
                      type="button"
                      onClick={() => setKickTarget(member)}
                      className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-destructive hover:bg-destructive/10"
                    >
                      <UserMinus className="size-3" aria-hidden="true" />
                      <span>{t('cinema.room.kickButton')}</span>
                    </button>
                  ) : null}
                </div>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Host-Only / Collaborative Control Toggle */}
          {isOwner ? (
            <button
              type="button"
              disabled={togglingControl}
              onClick={() => void handleToggleControlMode()}
              aria-label={t('cinema.room.toggleControlAria')}
              className={cn(
                'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50',
                room.controlMode === 'collaborative'
                  ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'border-border/80 bg-background text-foreground hover:bg-accent',
              )}
            >
              <Shield className="size-3.5" aria-hidden="true" />
              <span>
                {room.controlMode === 'collaborative'
                  ? t('cinema.room.collabShort')
                  : t('cinema.room.hostOnlyShort')}
              </span>
            </button>
          ) : (
            <span className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border/70 bg-muted/40 px-2.5 text-xs font-medium text-muted-foreground">
              <Shield className="size-3.5" aria-hidden="true" />
              <span>
                {room.controlMode === 'collaborative'
                  ? t('cinema.room.collabShort')
                  : t('cinema.room.hostOnlyShort')}
              </span>
            </span>
          )}

          {/* Invite Button */}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setShareOpen(true)}
            className="h-9 gap-1.5 rounded-xl px-3 text-xs font-semibold"
          >
            <Share2 className="size-3.5" aria-hidden="true" />
            <span>{t('cinema.room.inviteButton')}</span>
          </Button>

          {/* Owner End Room OR Guest Leave */}
          {isOwner ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirmEndOpen(true)}
              className="h-9 gap-1.5 rounded-xl border-destructive/40 px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Power className="size-3.5" aria-hidden="true" />
              <span>{t('cinema.room.endRoomButton')}</span>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => void handleLeaveRoomClick()}
              className="h-9 gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              <LogOut className="size-3.5" aria-hidden="true" />
              <span>{t('cinema.room.leaveRoomButton')}</span>
            </Button>
          )}
        </div>
      </header>

      {/* Main Theater Grid (Desktop 2-col · Mobile stacked) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_336px]">
        {/* Left Column: Stage + Voice Lounge Bar */}
        <div className="flex min-w-0 flex-col gap-3">
          <CinemaStage
            room={room}
            currentItem={currentItem}
            canControlPlayback={canControlPlayback}
            hasQueuedItems={queue.length > 0}
            playerContainerRef={playerContainerRef}
            danmakuCanvasRef={danmakuCanvasRef}
            displayTimeSec={displayTimeSec}
            durationSec={detectedDurationSec}
            isSyncing={isSyncing}
            autoplayBlocked={autoplayBlocked}
            localVolume={localVolume}
            localMuted={localMuted}
            captionsEnabled={captionsEnabled}
            danmakuPrefs={danmakuPrefs}
            onPlayPause={handlePlayPause}
            onSeek={handleSeek}
            onRateChange={handleRateChange}
            onLocalVolumeChange={(vol) => {
              setLocalVolume(vol);
              if (vol > 0 && localMuted) {
                setLocalMuted(false);
              }
            }}
            onToggleLocalMute={() => setLocalMuted((prev) => !prev)}
            onToggleCaptions={() => {
              const next = !captionsEnabled;
              setCaptionsEnabled(next);
              playerRef.current?.setCaptionsEnabled(next);
            }}
            onUnmuteAndSync={() => {
              setLocalMuted(false);
              setAutoplayBlocked(false);
              if (currentItem) {
                applyAuthoritativeRoomToPlayer(room, currentItem.sourceVideoId);
              }
            }}
            onUpdateDanmakuPrefs={setDanmakuPrefs}
          />

          <CinemaVoiceBar
            currentUserPublicId={currentUserPublicId}
            members={members}
            voiceJoined={voiceJoined}
            voiceJoining={voiceJoining}
            localMuted={voiceMuted}
            autoDuckEnabled={autoDuckEnabled}
            speakingPeerIds={speakingPeerIds}
            isLocalSpeaking={isLocalSpeaking}
            peerVolumes={peerVolumes}
            peerMutedMap={peerMutedMap}
            voiceNotice={voiceNotice}
            onJoinVoice={() => void handleJoinVoice()}
            onLeaveVoice={() => teardownVoiceLocal(true)}
            onToggleLocalMute={handleToggleVoiceMute}
            onToggleAutoDuck={() => setAutoDuckEnabled((prev) => !prev)}
            onPeerVolumeChange={(peerId, vol) => {
              setPeerVolumes((prev) => ({ ...prev, [peerId]: vol }));
              setPeerMutedMap((prev) => ({ ...prev, [peerId]: vol === 0 }));
              voiceEngineRef.current?.setPeerVolume(peerId, vol);
              voiceEngineRef.current?.setPeerLocallyMuted(peerId, vol === 0);
            }}
            onTogglePeerLocalMute={(peerId) => {
              const nextMuted = !peerMutedMap[peerId];
              setPeerMutedMap((prev) => ({ ...prev, [peerId]: nextMuted }));
              voiceEngineRef.current?.setPeerLocallyMuted(peerId, nextMuted);
            }}
          />
        </div>

        {/* Right Column: Live Chat + Up-Next Queue */}
        <CinemaSidePanel
          currentUserPublicId={currentUserPublicId}
          messages={chatMessages}
          queue={queue}
          currentQueueItemPublicId={room.currentQueueItemPublicId}
          canControlPlayback={canControlPlayback}
          sendingChat={sendingChat}
          addingQueue={addingQueue}
          queueError={queueError}
          onSendChat={handleSendChat}
          onAddQueueUrl={handleAddQueueUrl}
          onSelectQueueItem={handleSelectQueueItem}
          onRemoveQueueItem={(id) => void handleRemoveQueueItem(id)}
          onReorderQueue={(ids) => void handleReorderQueue(ids)}
        />
      </div>

      {/* Share Invite Modal */}
      <CinemaShareInviteModal
        open={shareOpen}
        roomPublicId={room.public_id}
        roomTitle={room.title}
        inviteCode={room.inviteCode}
        isOwner={isOwner}
        onRotateInviteCode={handleRotateInviteCode}
        onClose={() => setShareOpen(false)}
      />

      {/* End Room Confirmation */}
      <ConfirmDialog
        open={confirmEndOpen}
        title={t('cinema.room.endRoomConfirmTitle')}
        description={t('cinema.room.endRoomConfirmDesc')}
        confirmLabel={t('cinema.room.endRoomConfirmAction')}
        cancelLabel={t('cinema.createModal.cancel')}
        destructive
        loading={endingRoom}
        onConfirm={() => void handleConfirmEndRoom()}
        onClose={() => setConfirmEndOpen(false)}
      />

      {/* Kick Member Confirmation */}
      <ConfirmDialog
        open={Boolean(kickTarget)}
        title={t('cinema.room.kickConfirmTitle', { name: kickTarget?.fullName ?? '' })}
        description={t('cinema.room.kickConfirmDesc')}
        confirmLabel={t('cinema.room.kickConfirmAction')}
        cancelLabel={t('cinema.createModal.cancel')}
        destructive
        loading={kicking}
        onConfirm={() => void handleConfirmKick()}
        onClose={() => setKickTarget(null)}
      />
    </div>
  );
}
