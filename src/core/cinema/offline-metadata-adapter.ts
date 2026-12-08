import 'server-only';

import type { ResolvedVideoMetadata, VideoMetadataProvider } from '@/core/cinema/types';
import { buildYoutubeThumbnailUrl } from '@/core/cinema/youtube-url';

export class OfflineVideoMetadataProvider implements VideoMetadataProvider {
  public readonly provider = 'offline' as const;

  async resolveYoutubeMetadata(videoId: string): Promise<ResolvedVideoMetadata> {
    return {
      sourceType: 'youtube',
      sourceVideoId: videoId,
      title: `Video YouTube (${videoId})`,
      channelName: null,
      thumbnailUrl: buildYoutubeThumbnailUrl(videoId),
      durationSec: null,
    };
  }
}
