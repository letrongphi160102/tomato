import 'server-only';

import type { ResolvedVideoMetadata, VideoMetadataProvider } from '@/core/cinema/types';
import {
  YOUTUBE_VIDEO_ID_REGEX,
  buildYoutubeThumbnailUrl,
  isTrustedYoutubeThumbnailUrl,
} from '@/core/cinema/youtube-url';

const YOUTUBE_OEMBED_TIMEOUT_MS = 2_500;
const MAX_TITLE_LENGTH = 160;
const MAX_CHANNEL_LENGTH = 120;

interface YoutubeOembedResponse {
  readonly title?: unknown;
  readonly author_name?: unknown;
  readonly thumbnail_url?: unknown;
}

function clampString(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) {
    return null;
  }
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

export class YoutubeOembedMetadataProvider implements VideoMetadataProvider {
  public readonly provider = 'youtube-oembed' as const;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options?: { readonly fetchImpl?: typeof fetch; readonly timeoutMs?: number }) {
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.timeoutMs = options?.timeoutMs ?? YOUTUBE_OEMBED_TIMEOUT_MS;
  }

  async resolveYoutubeMetadata(videoId: string): Promise<ResolvedVideoMetadata> {
    if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
      throw new Error('Mã video YouTube không hợp lệ.');
    }

    const fallback: ResolvedVideoMetadata = {
      sourceType: 'youtube',
      sourceVideoId: videoId,
      title: `Video YouTube (${videoId})`,
      channelName: null,
      thumbnailUrl: buildYoutubeThumbnailUrl(videoId),
      durationSec: null,
    };

    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;

    try {
      const response = await this.fetchImpl(endpoint, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
        cache: 'no-store',
      });
      if (!response.ok) {
        return fallback;
      }

      const data = (await response.json()) as YoutubeOembedResponse;
      const title = clampString(data.title, MAX_TITLE_LENGTH) ?? fallback.title;
      const channelName = clampString(data.author_name, MAX_CHANNEL_LENGTH);
      const rawThumb = clampString(data.thumbnail_url, 300);
      const thumbnailUrl =
        rawThumb && isTrustedYoutubeThumbnailUrl(rawThumb) ? rawThumb : fallback.thumbnailUrl;

      return {
        sourceType: 'youtube',
        sourceVideoId: videoId,
        title,
        channelName,
        thumbnailUrl,
        durationSec: null,
      };
    } catch {
      return fallback;
    }
  }
}
