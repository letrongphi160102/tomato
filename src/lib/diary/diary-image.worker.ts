/// <reference lib="webworker" />

import { rgbaToThumbHashBase64 } from '@/lib/diary/thumbhash';

const MAX_DIARY_IMAGE_DIMENSION = 2048;
const MAX_DIARY_IMAGE_BYTES = 10 * 1024 * 1024;
const THUMBHASH_MAX_DIMENSION = 100;

interface WorkerProcessRequest {
  readonly id: string;
  readonly bytes: ArrayBuffer;
  readonly mimeType: string;
}

interface WorkerProcessResponse {
  readonly id: string;
  readonly ok: boolean;
  readonly encodedBytes?: ArrayBuffer;
  readonly mimeType?: 'image/webp' | 'image/jpeg';
  readonly width?: number;
  readonly height?: number;
  readonly thumbhash?: string;
  readonly error?: string;
}

self.onmessage = async (event: MessageEvent<WorkerProcessRequest>) => {
  const { id, bytes, mimeType } = event.data;
  try {
    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
      throw new Error('OFFSCREEN_UNSUPPORTED');
    }

    const inputBlob = new Blob([bytes], { type: mimeType });
    const bitmap = await createImageBitmap(inputBlob, { imageOrientation: 'from-image' });

    try {
      if (bitmap.width <= 0 || bitmap.height <= 0) {
        throw new Error('INVALID_DIMENSIONS');
      }

      const scale = Math.min(1, MAX_DIARY_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
      const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
      const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = new OffscreenCanvas(targetWidth, targetHeight);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('CANVAS_CONTEXT_FAILED');
      }
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

      const qualitySteps = [0.88, 0.8, 0.72] as const;
      let encodedBlob: Blob | null = null;
      let encodedMime: 'image/webp' | 'image/jpeg' = 'image/webp';

      for (const quality of qualitySteps) {
        try {
          const webp = await canvas.convertToBlob({ type: 'image/webp', quality });
          if (webp && webp.type === 'image/webp') {
            encodedBlob = webp;
            encodedMime = 'image/webp';
          } else {
            encodedBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
            encodedMime = 'image/jpeg';
          }
        } catch {
          encodedBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
          encodedMime = 'image/jpeg';
        }
        if (encodedBlob && encodedBlob.size <= MAX_DIARY_IMAGE_BYTES) {
          break;
        }
      }

      if (!encodedBlob || encodedBlob.size === 0 || encodedBlob.size > MAX_DIARY_IMAGE_BYTES) {
        throw new Error('IMAGE_TOO_LARGE');
      }

      // Compute compact ThumbHash (~25B) on a <=100px OffscreenCanvas sample.
      const thumbScale = Math.min(1, THUMBHASH_MAX_DIMENSION / Math.max(targetWidth, targetHeight));
      const thumbW = Math.max(1, Math.min(100, Math.round(targetWidth * thumbScale)));
      const thumbH = Math.max(1, Math.min(100, Math.round(targetHeight * thumbScale)));
      const thumbCanvas = new OffscreenCanvas(thumbW, thumbH);
      const thumbCtx = thumbCanvas.getContext('2d');
      let thumbhash: string | undefined;
      if (thumbCtx) {
        thumbCtx.drawImage(canvas, 0, 0, thumbW, thumbH);
        const imageData = thumbCtx.getImageData(0, 0, thumbW, thumbH);
        thumbhash = rgbaToThumbHashBase64(
          thumbW,
          thumbH,
          new Uint8Array(
            imageData.data.buffer,
            imageData.data.byteOffset,
            imageData.data.byteLength,
          ),
        );
      }

      const encodedBytes = await encodedBlob.arrayBuffer();
      const response: WorkerProcessResponse = {
        id,
        ok: true,
        encodedBytes,
        mimeType: encodedMime,
        width: targetWidth,
        height: targetHeight,
        thumbhash,
      };
      self.postMessage(response, [encodedBytes]);
    } finally {
      bitmap.close();
    }
  } catch (error) {
    const response: WorkerProcessResponse = {
      id,
      ok: false,
      error: error instanceof Error ? error.message : 'WORKER_ERROR',
    };
    self.postMessage(response);
  }
};
