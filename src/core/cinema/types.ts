import type { CinemaVideoSource } from '@/core/db/schema/enums';

export interface ResolvedVideoMetadata {
  readonly sourceType: CinemaVideoSource;
  readonly sourceVideoId: string;
  readonly title: string;
  readonly channelName: string | null;
  readonly thumbnailUrl: string;
  readonly durationSec: number | null;
}

export interface VideoMetadataProvider {
  readonly provider: 'youtube-oembed' | 'offline';
  resolveYoutubeMetadata(videoId: string): Promise<ResolvedVideoMetadata>;
}
