export const YOUTUBE_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

/**
 * Strictly extracts an 11-character YouTube video ID from supported URL formats or a bare ID.
 * Rejects arbitrary URLs, credentials, javascript: schemes, and malformed IDs (SSRF/XSS safe).
 */
export function extractYoutubeVideoId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 512) {
    return null;
  }

  if (YOUTUBE_VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let candidateUrl = trimmed;
  if (!/^https?:\/\//i.test(candidateUrl)) {
    if (
      /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(
        candidateUrl,
      )
    ) {
      candidateUrl = `https://${candidateUrl}`;
    } else {
      return null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidateUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const firstSegment = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    return YOUTUBE_VIDEO_ID_REGEX.test(firstSegment) ? firstSegment : null;
  }

  const pathname = parsed.pathname;
  if (pathname === '/watch' || pathname === '/watch/') {
    const vParam = parsed.searchParams.get('v')?.trim() ?? '';
    return YOUTUBE_VIDEO_ID_REGEX.test(vParam) ? vParam : null;
  }

  const segments = pathname.split('/').filter(Boolean);
  if (
    segments.length >= 2 &&
    (segments[0] === 'embed' ||
      segments[0] === 'shorts' ||
      segments[0] === 'live' ||
      segments[0] === 'v')
  ) {
    const segmentId = segments[1] ?? '';
    return YOUTUBE_VIDEO_ID_REGEX.test(segmentId) ? segmentId : null;
  }

  return null;
}

export function buildYoutubeThumbnailUrl(videoId: string): string {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    throw new Error('Mã video YouTube không hợp lệ.');
  }
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function isTrustedYoutubeThumbnailUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'i.ytimg.com';
  } catch {
    return false;
  }
}
