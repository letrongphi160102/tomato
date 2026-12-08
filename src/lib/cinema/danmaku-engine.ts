import type { CinemaDanmakuPosition } from '@/core/db/schema/enums';

export type DanmakuFontSize = 'sm' | 'md' | 'lg';

export interface DanmakuPreferences {
  readonly enabled: boolean;
  readonly topHalfOnly: boolean;
  readonly opacity: number; // 0.3 .. 1
  readonly fontSize: DanmakuFontSize;
}

export interface DanmakuEmitItem {
  readonly text: string;
  readonly color?: string;
  readonly position?: CinemaDanmakuPosition;
  readonly isMine?: boolean;
  readonly senderName?: string;
  readonly senderAvatarUrl?: string | null;
}

interface ActiveFlyingChatItem {
  readonly text: string;
  readonly isMine: boolean;
  readonly senderName: string;
  readonly senderAvatarUrl: string | null;
  readonly senderInitials: string;
  readonly senderBgColor: string;
  readonly isPinnedReducedMotion: boolean;
  readonly lane: number;
  readonly pillWidth: number;
  readonly totalWidth: number;
  x: number;
  readonly speedPxPerSec: number;
  remainingSec: number;
  readonly totalSec: number;
}

const FONT_SIZE_PX: Readonly<Record<DanmakuFontSize, number>> = {
  sm: 14,
  md: 17,
  lg: 21,
};

const AVATAR_FALLBACK_PALETTE = [
  '#e11d48',
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#4f46e5',
] as const;

const MAX_ACTIVE_ITEMS = 60;
const MAX_CACHED_AVATARS = 32;
const AVATAR_GAP_PX = 7;
const PINNED_DURATION_SEC = 4.2;

function getPillHeightPx(fontSize: DanmakuFontSize): number {
  return Math.round(FONT_SIZE_PX[fontSize] * 1.9);
}

function getHorizontalPadPx(fontSize: DanmakuFontSize): number {
  return Math.round(FONT_SIZE_PX[fontSize] * 0.85);
}

function getSenderInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return '?';
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

function pickAvatarBgColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % AVATAR_FALLBACK_PALETTE.length;
  return AVATAR_FALLBACK_PALETTE[index] ?? '#e11d48';
}

export function computeAvailableLaneCount(
  canvasHeight: number,
  fontSize: DanmakuFontSize,
  topHalfOnly: boolean,
): number {
  const pillH = getPillHeightPx(fontSize);
  const laneHeight = pillH + 10;
  const usableHeight = Math.max(laneHeight, topHalfOnly ? canvasHeight * 0.5 : canvasHeight * 0.88);
  return Math.max(1, Math.floor(usableHeight / laneHeight));
}

export function allocateDanmakuLane(params: {
  readonly position: CinemaDanmakuPosition;
  readonly laneCount: number;
  readonly scrollLaneClearAtMs: readonly number[];
  readonly pinnedLaneClearAtMs: readonly number[];
  readonly nowMs: number;
}): number {
  const count = Math.max(1, params.laneCount);
  const tracker =
    params.position === 'scroll' ? params.scrollLaneClearAtMs : params.pinnedLaneClearAtMs;

  if (params.position === 'bottom') {
    for (let lane = count - 1; lane >= 0; lane -= 1) {
      if ((tracker[lane] ?? 0) <= params.nowMs) {
        return lane;
      }
    }
    return count - 1;
  }

  for (let lane = 0; lane < count; lane += 1) {
    if ((tracker[lane] ?? 0) <= params.nowMs) {
      return lane;
    }
  }

  // All lanes busy: pick the lane that clears soonest to minimize overlap.
  let bestLane = 0;
  let earliest = tracker[0] ?? 0;
  for (let lane = 1; lane < count; lane += 1) {
    const clearAt = tracker[lane] ?? 0;
    if (clearAt < earliest) {
      earliest = clearAt;
      bestLane = lane;
    }
  }
  return bestLane;
}

export class CinemaDanmakuEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private prefs: DanmakuPreferences;
  private reducedMotion = false;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private disposed = false;

  private readonly activeComments: ActiveFlyingChatItem[] = [];
  private readonly scrollLaneClearAtMs: number[] = [];
  private readonly pinnedLaneClearAtMs: number[] = [];
  private readonly avatarCache = new Map<string, HTMLImageElement | 'failed'>();

  constructor(canvas: HTMLCanvasElement, initialPrefs: DanmakuPreferences) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.prefs = {
      enabled: initialPrefs.enabled,
      topHalfOnly: true,
      opacity: Math.max(0.3, Math.min(1, initialPrefs.opacity)),
      fontSize: initialPrefs.fontSize,
    };
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    this.resize();
  }

  setPreferences(nextPrefs: DanmakuPreferences): void {
    this.prefs = {
      enabled: nextPrefs.enabled,
      topHalfOnly: true,
      opacity: Math.max(0.3, Math.min(1, nextPrefs.opacity)),
      fontSize: nextPrefs.fontSize,
    };
    if (!this.prefs.enabled) {
      this.activeComments.length = 0;
      if (this.ctx) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
    }
  }

  resize(): void {
    if (this.disposed) {
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const nextWidth = Math.max(1, Math.round(rect.width));
    const nextHeight = Math.max(1, Math.round(rect.height));
    const nextDpr = Math.min(2, window.devicePixelRatio || 1);

    if (nextWidth === this.width && nextHeight === this.height && nextDpr === this.dpr) {
      return;
    }
    this.width = nextWidth;
    this.height = nextHeight;
    this.dpr = nextDpr;
    this.canvas.width = Math.round(nextWidth * nextDpr);
    this.canvas.height = Math.round(nextHeight * nextDpr);
  }

  private getOrLoadAvatar(url: string | null): HTMLImageElement | null {
    if (!url || typeof Image === 'undefined') {
      return null;
    }
    const cached = this.avatarCache.get(url);
    if (cached === 'failed') {
      return null;
    }
    if (cached) {
      return cached.complete && cached.naturalWidth > 0 ? cached : null;
    }

    if (this.avatarCache.size >= MAX_CACHED_AVATARS) {
      const oldestKey = this.avatarCache.keys().next().value;
      if (typeof oldestKey === 'string') {
        this.avatarCache.delete(oldestKey);
      }
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onerror = () => {
      this.avatarCache.set(url, 'failed');
    };
    img.src = url;
    this.avatarCache.set(url, img);
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  emitComment(item: DanmakuEmitItem): void {
    const cleanText = item.text.trim();
    if (this.disposed || !this.prefs.enabled || !this.ctx || !cleanText) {
      return;
    }
    this.resize();
    if (this.activeComments.length >= MAX_ACTIVE_ITEMS) {
      this.activeComments.shift();
    }

    const fontPx = FONT_SIZE_PX[this.prefs.fontSize];
    const pillH = getPillHeightPx(this.prefs.fontSize);
    const padX = getHorizontalPadPx(this.prefs.fontSize);
    const avatarSize = pillH;

    this.ctx.font = `600 ${fontPx}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const measuredTextWidth = Math.ceil(this.ctx.measureText(cleanText).width);
    const pillWidth = Math.max(pillH, measuredTextWidth + padX * 2);
    const totalWidth = avatarSize + AVATAR_GAP_PX + pillWidth;

    const senderName = (item.senderName ?? '').trim();
    const senderAvatarUrl = item.senderAvatarUrl?.trim() || null;
    if (senderAvatarUrl) {
      this.getOrLoadAvatar(senderAvatarUrl);
    }

    // Always restrict lanes to top-half scroll mode.
    const laneCount = computeAvailableLaneCount(this.height, this.prefs.fontSize, true);
    const nowMs = performance.now();

    if (this.reducedMotion) {
      const lane = allocateDanmakuLane({
        position: 'top',
        laneCount,
        scrollLaneClearAtMs: this.scrollLaneClearAtMs,
        pinnedLaneClearAtMs: this.pinnedLaneClearAtMs,
        nowMs,
      });
      this.pinnedLaneClearAtMs[lane] = nowMs + PINNED_DURATION_SEC * 1000;
      this.activeComments.push({
        text: cleanText,
        isMine: Boolean(item.isMine),
        senderName,
        senderAvatarUrl,
        senderInitials: getSenderInitials(senderName),
        senderBgColor: pickAvatarBgColor(senderName || cleanText),
        isPinnedReducedMotion: true,
        lane,
        pillWidth,
        totalWidth,
        x: Math.max(12, (this.width - totalWidth) / 2),
        speedPxPerSec: 0,
        remainingSec: PINNED_DURATION_SEC,
        totalSec: PINNED_DURATION_SEC,
      });
    } else {
      const lane = allocateDanmakuLane({
        position: 'scroll',
        laneCount,
        scrollLaneClearAtMs: this.scrollLaneClearAtMs,
        pinnedLaneClearAtMs: this.pinnedLaneClearAtMs,
        nowMs,
      });
      const travelDistance = this.width + totalWidth + 48;
      const durationSec = Math.max(6.5, Math.min(10.0, 6.5 + totalWidth / 190));
      const speedPxPerSec = travelDistance / durationSec;
      const enterClearMs = ((totalWidth + 32) / speedPxPerSec) * 1000;
      this.scrollLaneClearAtMs[lane] = nowMs + enterClearMs;

      this.activeComments.push({
        text: cleanText,
        isMine: Boolean(item.isMine),
        senderName,
        senderAvatarUrl,
        senderInitials: getSenderInitials(senderName),
        senderBgColor: pickAvatarBgColor(senderName || cleanText),
        isPinnedReducedMotion: false,
        lane,
        pillWidth,
        totalWidth,
        x: this.width + 12,
        speedPxPerSec,
        remainingSec: durationSec + 0.5,
        totalSec: durationSec + 0.5,
      });
    }

    this.ensureLoopRunning();
  }

  clear(): void {
    this.activeComments.length = 0;
    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  private ensureLoopRunning(): void {
    if (this.rafId !== null || this.disposed) {
      return;
    }
    this.lastFrameMs = performance.now();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private readonly tick = (nowMs: number): void => {
    this.rafId = null;
    if (this.disposed) {
      return;
    }

    if (typeof document !== 'undefined' && document.hidden) {
      this.lastFrameMs = nowMs;
      if (this.activeComments.length > 0) {
        this.rafId = window.requestAnimationFrame(this.tick);
      }
      return;
    }

    const dtSec = Math.min(0.08, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.renderFrame(dtSec);

    if (this.activeComments.length > 0) {
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  };

  private renderFrame(dtSec: number): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const fontPx = FONT_SIZE_PX[this.prefs.fontSize];
    const pillH = getPillHeightPx(this.prefs.fontSize);
    const avatarSize = pillH;
    const laneHeight = pillH + 10;

    if (this.prefs.enabled && this.activeComments.length > 0) {
      for (let i = this.activeComments.length - 1; i >= 0; i -= 1) {
        const item = this.activeComments[i]!;
        item.remainingSec -= dtSec;
        if (!item.isPinnedReducedMotion) {
          item.x -= item.speedPxPerSec * dtSec;
          if (item.x + item.totalWidth < -24 || item.remainingSec <= 0) {
            this.activeComments.splice(i, 1);
            continue;
          }
        } else if (item.remainingSec <= 0) {
          this.activeComments.splice(i, 1);
          continue;
        }

        const y = 14 + item.lane * laneHeight;
        let alpha = this.prefs.opacity;
        if (item.isPinnedReducedMotion) {
          const elapsed = item.totalSec - item.remainingSec;
          if (elapsed < 0.2) {
            alpha *= elapsed / 0.2;
          } else if (item.remainingSec < 0.35) {
            alpha *= Math.max(0, item.remainingSec / 0.35);
          }
        }

        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

        // 1. Circular sender avatar positioned neatly to the left of the text box
        const avatarCenterX = item.x + avatarSize / 2;
        const avatarCenterY = y + pillH / 2;
        const avatarRadius = avatarSize / 2;
        const loadedAvatar = this.getOrLoadAvatar(item.senderAvatarUrl);

        ctx.save();
        ctx.beginPath();
        ctx.arc(avatarCenterX, avatarCenterY, avatarRadius, 0, Math.PI * 2);
        ctx.clip();

        if (loadedAvatar) {
          const natW = loadedAvatar.naturalWidth;
          const natH = loadedAvatar.naturalHeight;
          const cropSide = Math.min(natW, natH);
          const sx = (natW - cropSide) / 2;
          const sy = (natH - cropSide) / 2;
          ctx.drawImage(
            loadedAvatar,
            sx,
            sy,
            cropSide,
            cropSide,
            item.x,
            y,
            avatarSize,
            avatarSize,
          );
        } else {
          ctx.fillStyle = item.senderBgColor;
          ctx.fillRect(item.x, y, avatarSize, avatarSize);
          const initialsFontPx = Math.max(10, Math.round(avatarSize * 0.4));
          ctx.font = `700 ${initialsFontPx}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#FFFFFF';
          const initMetrics = ctx.measureText(item.senderInitials);
          const initAscent = initMetrics.actualBoundingBoxAscent;
          const initDescent = initMetrics.actualBoundingBoxDescent;
          const initOffsetY =
            typeof initAscent === 'number' &&
            typeof initDescent === 'number' &&
            initAscent + initDescent > 0
              ? Math.max(
                  -initialsFontPx * 0.25,
                  Math.min(initialsFontPx * 0.25, (initAscent - initDescent) / 2),
                )
              : 0;
          ctx.fillText(item.senderInitials, avatarCenterX, avatarCenterY + initOffsetY);
        }
        ctx.restore();

        ctx.beginPath();
        ctx.arc(avatarCenterX, avatarCenterY, avatarRadius - 0.5, 0, Math.PI * 2);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = item.isMine ? 'rgba(248, 113, 113, 0.92)' : 'rgba(255, 255, 255, 0.72)';
        ctx.stroke();

        // 2. Pill container for message text
        const pillX = item.x + avatarSize + AVATAR_GAP_PX;
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = item.isMine ? 'rgba(24, 24, 27, 0.82)' : 'rgba(15, 23, 42, 0.72)';
        ctx.beginPath();
        ctx.roundRect(pillX, y, item.pillWidth, pillH, pillH / 2);
        ctx.fill();
        ctx.restore();

        ctx.lineWidth = 1.25;
        ctx.strokeStyle = item.isMine ? 'rgba(248, 113, 113, 0.88)' : 'rgba(255, 255, 255, 0.34)';
        ctx.beginPath();
        ctx.roundRect(pillX, y, item.pillWidth, pillH, pillH / 2);
        ctx.stroke();

        // 3. Optically centered text (horizontally & vertically centered inside pill)
        ctx.font = `600 ${fontPx}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const metrics = ctx.measureText(item.text);
        const ascent = metrics.actualBoundingBoxAscent;
        const descent = metrics.actualBoundingBoxDescent;
        const opticalOffsetY =
          typeof ascent === 'number' && typeof descent === 'number' && ascent + descent > 0
            ? Math.max(-fontPx * 0.25, Math.min(fontPx * 0.25, (ascent - descent) / 2))
            : 0;

        const textCenterX = pillX + item.pillWidth / 2;
        const textCenterY = y + pillH / 2 + opticalOffsetY;

        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(item.text, textCenterX, textCenterY);
      }
    }

    ctx.restore();
  }

  destroy(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.avatarCache.clear();
    this.clear();
  }
}
