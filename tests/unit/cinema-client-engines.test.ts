import { describe, expect, it } from 'vitest';

import {
  OfflineVideoMetadataProvider,
  YoutubeOembedMetadataProvider,
  buildYoutubeThumbnailUrl,
  extractYoutubeVideoId,
} from '@/core/cinema';
import { buildContentSecurityPolicy } from '@/core/security/headers';
import { allocateDanmakuLane, computeAvailableLaneCount } from '@/lib/cinema/danmaku-engine';
import {
  buildCinemaInvitePath,
  buildCinemaInviteShareUrl,
  extractCinemaInviteFromMessage,
} from '@/lib/cinema/invite-link';
import {
  computeExpectedPlaybackSec,
  computeMedianClockOffsetMs,
  evaluatePlaybackDrift,
  formatCinemaTimestamp,
  isWithinRemoteEchoSuppression,
} from '@/lib/cinema/sync-engine';
import { shouldInitiateVoiceOffer } from '@/lib/cinema/voice-mesh-engine';
import {
  hasActiveCinemaVoiceSession,
  registerActiveCinemaVoiceTeardown,
  teardownActiveCinemaVoiceSession,
} from '@/lib/cinema/voice-session-registry';
import { resolveNextActiveQueueItemId } from '@/modules/cinema/cinema.repository';

describe('Cinema YouTube URL parser & metadata adapters', () => {
  it('extracts valid 11-char IDs from all supported YouTube URL formats', () => {
    expect(extractYoutubeVideoId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYoutubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s')).toBe(
      'dQw4w9WgXcQ',
    );
    expect(extractYoutubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=abc')).toBe('dQw4w9WgXcQ');
    expect(extractYoutubeVideoId('https://youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYoutubeVideoId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ',
    );
    expect(extractYoutubeVideoId('https://music.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ',
    );
    expect(extractYoutubeVideoId('youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('rejects SSRF, XSS, non-YouTube hosts, and malformed IDs', () => {
    expect(extractYoutubeVideoId('')).toBeNull();
    expect(extractYoutubeVideoId('http://127.0.0.1:8080/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYoutubeVideoId('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYoutubeVideoId('javascript:alert(1)')).toBeNull();
    expect(extractYoutubeVideoId('https://youtube.com/watch?v=short')).toBeNull();
    expect(extractYoutubeVideoId('https://youtube.com/watch?v=too_long_id_1234')).toBeNull();
    expect(buildYoutubeThumbnailUrl('dQw4w9WgXcQ')).toBe(
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    );
  });

  it('resolves metadata offline and falls back safely when oEmbed fails or returns untrusted thumbnails', async () => {
    const offline = new OfflineVideoMetadataProvider();
    const meta = await offline.resolveYoutubeMetadata('dQw4w9WgXcQ');
    expect(meta.sourceVideoId).toBe('dQw4w9WgXcQ');
    expect(meta.thumbnailUrl).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

    const untrustedThumbProvider = new YoutubeOembedMetadataProvider({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            title: 'Cozy Lo-Fi Beats',
            author_name: 'Tomato FM',
            thumbnail_url: 'https://evil.example/track.jpg',
          }),
          { status: 200 },
        ),
    });
    const sanitized = await untrustedThumbProvider.resolveYoutubeMetadata('dQw4w9WgXcQ');
    expect(sanitized.title).toBe('Cozy Lo-Fi Beats');
    expect(sanitized.channelName).toBe('Tomato FM');
    expect(sanitized.thumbnailUrl).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

    const failingProvider = new YoutubeOembedMetadataProvider({
      fetchImpl: async () => {
        throw new Error('network down');
      },
    });
    const fallback = await failingProvider.resolveYoutubeMetadata('dQw4w9WgXcQ');
    expect(fallback.title).toBe('Video YouTube (dQw4w9WgXcQ)');
  });
});

describe('Cinema NTP clock offset & playback drift reconciler', () => {
  it('computes resilient median clock offset across jittery ping samples', () => {
    const offset = computeMedianClockOffsetMs([
      { clientSendMs: 1000, clientRecvMs: 1100, serverNowMs: 1250 }, // +200
      { clientSendMs: 2000, clientRecvMs: 2600, serverNowMs: 2900 }, // +600 spike
      { clientSendMs: 3000, clientRecvMs: 3080, serverNowMs: 3250 }, // +210
    ]);
    expect(offset).toBe(210);
  });

  it('evaluates expected playback position and drift thresholds accurately', () => {
    const anchor = {
      playbackState: 'playing' as const,
      playbackAnchorSec: 100,
      playbackAnchorAtMs: 10_000,
      playbackRate: 1.5,
      stateVersion: 3,
    };
    const expected = computeExpectedPlaybackSec(anchor, 20_000, 0, 600);
    expect(expected).toBe(115);

    const noop = evaluatePlaybackDrift({
      anchor,
      localPositionSec: 114.8,
      clientNowMs: 20_000,
      clockOffsetMs: 0,
    });
    expect(noop.kind).toBe('noop');

    const nudge = evaluatePlaybackDrift({
      anchor,
      localPositionSec: 114.1,
      clientNowMs: 20_000,
      clockOffsetMs: 0,
      consecutiveMinorDrifts: 0,
    });
    expect(nudge.kind).toBe('nudge');
    if (nudge.kind === 'nudge') {
      expect(nudge.nudgeRate).toBe(1.55);
    }

    const hardSeek = evaluatePlaybackDrift({
      anchor,
      localPositionSec: 111.0,
      clientNowMs: 20_000,
      clockOffsetMs: 0,
    });
    expect(hardSeek.kind).toBe('seek');
    expect(hardSeek.expectedSec).toBe(115);

    expect(isWithinRemoteEchoSuppression(5000, 5850)).toBe(true);
    expect(isWithinRemoteEchoSuppression(5900, 5850)).toBe(false);
    expect(formatCinemaTimestamp(75)).toBe('1:15');
    expect(formatCinemaTimestamp(3665)).toBe('1:01:05');
  });
});

describe('Cinema Danmaku lane allocator, Voice Mesh roles & Invite links', () => {
  it('allocates non-overlapping lanes and honors top-half subtitle-safe mode', () => {
    const fullLanes = computeAvailableLaneCount(450, 'md', false);
    const halfLanes = computeAvailableLaneCount(450, 'md', true);
    expect(halfLanes).toBeLessThan(fullLanes);

    const lane0 = allocateDanmakuLane({
      position: 'scroll',
      laneCount: 4,
      scrollLaneClearAtMs: [5000, 0, 0, 0],
      pinnedLaneClearAtMs: [],
      nowMs: 1000,
    });
    expect(lane0).toBe(1);

    const bottomLane = allocateDanmakuLane({
      position: 'bottom',
      laneCount: 4,
      scrollLaneClearAtMs: [],
      pinnedLaneClearAtMs: [0, 0, 0, 5000],
      nowMs: 1000,
    });
    expect(bottomLane).toBe(2);
  });

  it('assigns deterministic glare-free Voice Mesh offerer roles and runs teardown registry once', () => {
    const peerA = '11111111-1111-4111-8111-111111111111';
    const peerB = '99999999-9999-4999-8999-999999999999';
    expect(shouldInitiateVoiceOffer(peerA, peerB)).toBe(true);
    expect(shouldInitiateVoiceOffer(peerB, peerA)).toBe(false);

    let tornDown = 0;
    const unregister = registerActiveCinemaVoiceTeardown(() => {
      tornDown += 1;
    });
    expect(hasActiveCinemaVoiceSession()).toBe(true);
    teardownActiveCinemaVoiceSession();
    teardownActiveCinemaVoiceSession();
    expect(tornDown).toBe(1);
    expect(hasActiveCinemaVoiceSession()).toBe(false);
    unregister();
  });

  it('parses only verified same-origin UUIDv4 Cinema invite links for DM cards', () => {
    const roomId = '3a6b0d8c-72a9-4a51-9a77-949876543210';
    const url = buildCinemaInviteShareUrl('https://tomato.app', roomId, 'AB23CD');
    expect(url).toBe(`https://tomato.app/cinema/${roomId}?code=AB23CD`);
    expect(buildCinemaInvitePath(roomId, 'AB23CD')).toBe(`/cinema/${roomId}?code=AB23CD`);

    const parsed = extractCinemaInviteFromMessage(
      `Vào xem cùng mình nhé!\n${url}`,
      'https://tomato.app',
    );
    expect(parsed).toEqual({
      roomPublicId: roomId,
      inviteCode: 'AB23CD',
      href: `/cinema/${roomId}?code=AB23CD`,
    });

    // Cross-origin phishing URL must be rejected
    expect(
      extractCinemaInviteFromMessage(
        `https://evil.example/cinema/${roomId}?code=AB23CD`,
        'https://tomato.app',
      ),
    ).toBeNull();

    // Non-UUIDv4 (e.g. UUIDv7) must be rejected
    expect(
      extractCinemaInviteFromMessage(
        'https://tomato.app/cinema/01950f4b-1111-7111-8111-111111111111',
        'https://tomato.app',
      ),
    ).toBeNull();
  });

  it('extends production CSP for YouTube embeds without enabling unsafe-eval or unsafe-inline scripts', () => {
    const csp = buildContentSecurityPolicy({
      nonce: 'test-nonce-123',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
    });
    expect(csp).toContain('frame-src');
    expect(csp).toContain('https://www.youtube-nocookie.com');
    expect(csp).toContain('https://i.ytimg.com');
    expect(csp).toContain('https://www.youtube.com');
    const scriptDirective = csp.split(';').find((d) => d.trim().startsWith('script-src ')) ?? '';
    expect(scriptDirective).not.toContain("'unsafe-eval'");
    expect(scriptDirective).not.toContain("'unsafe-inline'");
  });

  it('clears currentQueueItemId to null when removing the last active queue item (prevents FK violation)', () => {
    // Removing the only active item must resolve to null instead of the deleted item ID.
    expect(
      resolveNextActiveQueueItemId({
        currentQueueItemId: 'item-1',
        targetId: 'item-1',
        targetIndex: 0,
        remainingIds: [],
      }),
    ).toEqual({ removingActive: true, nextActiveItemId: null });

    // Removing an active item with items remaining selects the neighbor at targetIndex (clamped).
    expect(
      resolveNextActiveQueueItemId({
        currentQueueItemId: 'item-2',
        targetId: 'item-2',
        targetIndex: 1,
        remainingIds: ['item-1'],
      }),
    ).toEqual({ removingActive: true, nextActiveItemId: 'item-1' });

    // Removing a non-active item preserves the current active item unchanged.
    expect(
      resolveNextActiveQueueItemId({
        currentQueueItemId: 'item-1',
        targetId: 'item-2',
        targetIndex: 1,
        remainingIds: ['item-1'],
      }),
    ).toEqual({ removingActive: false, nextActiveItemId: 'item-1' });
  });
});
