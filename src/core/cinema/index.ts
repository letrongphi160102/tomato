import 'server-only';

import { OfflineVideoMetadataProvider } from '@/core/cinema/offline-metadata-adapter';
import type { VideoMetadataProvider } from '@/core/cinema/types';
import { YoutubeOembedMetadataProvider } from '@/core/cinema/youtube-oembed-adapter';

export type { ResolvedVideoMetadata, VideoMetadataProvider } from '@/core/cinema/types';
export {
  YOUTUBE_VIDEO_ID_REGEX,
  buildYoutubeThumbnailUrl,
  extractYoutubeVideoId,
  isTrustedYoutubeThumbnailUrl,
} from '@/core/cinema/youtube-url';
export { OfflineVideoMetadataProvider } from '@/core/cinema/offline-metadata-adapter';
export { YoutubeOembedMetadataProvider } from '@/core/cinema/youtube-oembed-adapter';

const globalForCinemaMetadata = globalThis as typeof globalThis & {
  __tomatoVideoMetadataProvider?: VideoMetadataProvider;
};

export function createVideoMetadataProvider(): VideoMetadataProvider {
  if (process.env.NODE_ENV === 'test' || process.env.CINEMA_METADATA_PROVIDER === 'offline') {
    return new OfflineVideoMetadataProvider();
  }
  return new YoutubeOembedMetadataProvider();
}

export function getVideoMetadataProvider(): VideoMetadataProvider {
  if (!globalForCinemaMetadata.__tomatoVideoMetadataProvider) {
    globalForCinemaMetadata.__tomatoVideoMetadataProvider = createVideoMetadataProvider();
  }
  return globalForCinemaMetadata.__tomatoVideoMetadataProvider;
}

export function setVideoMetadataProviderForTesting(provider: VideoMetadataProvider): void {
  globalForCinemaMetadata.__tomatoVideoMetadataProvider = provider;
}

export function resetVideoMetadataProviderForTesting(): void {
  globalForCinemaMetadata.__tomatoVideoMetadataProvider = undefined;
}
