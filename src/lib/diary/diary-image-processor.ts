import { rgbaToThumbHashBase64 } from '@/lib/diary/thumbhash';
import {
  MAX_CHAT_IMAGE_INPUT_BYTES,
  MAX_CHAT_IMAGE_MAX_DIMENSION,
  detectSupportedChatImageMime,
} from '@/lib/e2ee/media-cipher';
import { E2eeCryptoError } from '@/lib/e2ee/types';

export interface ProcessedDiaryImageResult {
  readonly blob: Blob;
  readonly mimeType: 'image/webp' | 'image/jpeg';
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
  readonly thumbhash?: string;
}

/**
 * Snapshots a browser `<input type="file">` live `FileList` into a detached `File[]`
 * BEFORE resetting `input.value = ''`. Clearing `value` first empties the live `FileList`
 * in Chrome/Firefox/Safari, silently dropping every picked photo.
 */
export function snapshotAndClearFileInput(input: {
  readonly files: ArrayLike<File> | null;
  value: string;
}): File[] {
  const pickedFiles = input.files ? Array.from(input.files) : [];
  input.value = '';
  return pickedFiles;
}

const THUMBHASH_MAX_DIM = 100;

interface WorkerOutcome {
  readonly id: string;
  readonly ok: boolean;
  readonly encodedBytes?: ArrayBuffer;
  readonly mimeType?: 'image/webp' | 'image/jpeg';
  readonly width?: number;
  readonly height?: number;
  readonly thumbhash?: string;
  readonly error?: string;
}

async function processInDedicatedWorker(
  rawBytes: Uint8Array,
  detectedMime: string,
): Promise<ProcessedDiaryImageResult | null> {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    return null;
  }

  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('./diary-image.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }

  const transferBuffer = rawBytes.slice().buffer;
  const reqId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  try {
    const result = await new Promise<WorkerOutcome>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('WORKER_TIMEOUT')), 20_000);
      worker!.onmessage = (event: MessageEvent<WorkerOutcome>) => {
        if (event.data?.id !== reqId) {
          return;
        }
        clearTimeout(timeout);
        resolve(event.data);
      };
      worker!.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('WORKER_ERROR'));
      };
      worker!.postMessage({ id: reqId, bytes: transferBuffer, mimeType: detectedMime }, [
        transferBuffer,
      ]);
    });

    if (!result.ok || !result.encodedBytes || !result.mimeType || !result.width || !result.height) {
      if (result.error === 'IMAGE_TOO_LARGE') {
        throw new E2eeCryptoError('MEDIA_TOO_LARGE', 'Ảnh sau khi nén vẫn vượt quá 10 MB.');
      }
      return null;
    }

    const blob = new Blob([result.encodedBytes], { type: result.mimeType });
    return {
      blob,
      mimeType: result.mimeType,
      sizeBytes: blob.size,
      width: result.width,
      height: result.height,
      ...(result.thumbhash ? { thumbhash: result.thumbhash } : {}),
    };
  } catch (error) {
    if (error instanceof E2eeCryptoError) {
      throw error;
    }
    return null;
  } finally {
    worker?.terminate();
  }
}

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function processOnMainThreadCanvas(
  rawBytes: Uint8Array,
  detectedMime: string,
): Promise<ProcessedDiaryImageResult> {
  if (typeof document === 'undefined') {
    throw new E2eeCryptoError('MEDIA_INVALID_TYPE', 'Trình duyệt không hỗ trợ xử lý ảnh.');
  }

  const safeBlob = new Blob([rawBytes.slice()], { type: detectedMime });
  let source: CanvasImageSource;
  let width: number;
  let height: number;
  let dispose: () => void;

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(safeBlob, { imageOrientation: 'from-image' });
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
      dispose = () => bitmap.close();
    } catch {
      const objectUrl = URL.createObjectURL(safeBlob);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new E2eeCryptoError('MEDIA_INVALID_TYPE', 'Không thể đọc ảnh.'));
        el.src = objectUrl;
      });
      source = img;
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      dispose = () => URL.revokeObjectURL(objectUrl);
    }
  } else {
    const objectUrl = URL.createObjectURL(safeBlob);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new E2eeCryptoError('MEDIA_INVALID_TYPE', 'Không thể đọc ảnh.'));
      el.src = objectUrl;
    });
    source = img;
    width = img.naturalWidth || img.width;
    height = img.naturalHeight || img.height;
    dispose = () => URL.revokeObjectURL(objectUrl);
  }

  try {
    if (width <= 0 || height <= 0) {
      throw new E2eeCryptoError('MEDIA_INVALID_TYPE', 'Kích thước ảnh không hợp lệ.');
    }

    const scale = Math.min(1, MAX_CHAT_IMAGE_MAX_DIMENSION / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new E2eeCryptoError('MEDIA_INVALID_TYPE', 'Không thể khởi tạo bộ xử lý ảnh.');
    }
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const qualitySteps = [0.88, 0.8, 0.72] as const;
    let encodedBlob: Blob | null = null;
    let encodedMime: 'image/webp' | 'image/jpeg' = 'image/webp';

    for (const quality of qualitySteps) {
      const webpBlob = await canvasToBlobAsync(canvas, 'image/webp', quality);
      if (webpBlob && webpBlob.type === 'image/webp') {
        encodedBlob = webpBlob;
        encodedMime = 'image/webp';
      } else {
        encodedBlob = await canvasToBlobAsync(canvas, 'image/jpeg', quality);
        encodedMime = 'image/jpeg';
      }
      if (encodedBlob && encodedBlob.size <= MAX_CHAT_IMAGE_INPUT_BYTES) {
        break;
      }
    }

    if (!encodedBlob || encodedBlob.size === 0) {
      throw new E2eeCryptoError('MEDIA_INVALID_TYPE', 'Không thể xử lý ảnh này.');
    }
    if (encodedBlob.size > MAX_CHAT_IMAGE_INPUT_BYTES) {
      throw new E2eeCryptoError('MEDIA_TOO_LARGE', 'Ảnh sau khi nén vẫn vượt quá 10 MB.');
    }

    const thumbScale = Math.min(1, THUMBHASH_MAX_DIM / Math.max(targetWidth, targetHeight));
    const thumbW = Math.max(1, Math.min(100, Math.round(targetWidth * thumbScale)));
    const thumbH = Math.max(1, Math.min(100, Math.round(targetHeight * thumbScale)));
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const thumbCtx = thumbCanvas.getContext('2d');
    let thumbhash: string | undefined;
    if (thumbCtx) {
      thumbCtx.drawImage(canvas, 0, 0, thumbW, thumbH);
      const imageData = thumbCtx.getImageData(0, 0, thumbW, thumbH);
      thumbhash = rgbaToThumbHashBase64(
        thumbW,
        thumbH,
        new Uint8Array(imageData.data.buffer, imageData.data.byteOffset, imageData.data.byteLength),
      );
    }

    canvas.width = 0;
    canvas.height = 0;
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;

    return {
      blob: encodedBlob,
      mimeType: encodedMime,
      sizeBytes: encodedBlob.size,
      width: targetWidth,
      height: targetHeight,
      ...(thumbhash ? { thumbhash } : {}),
    };
  } finally {
    dispose();
  }
}

/**
 * Prepares a diary photo immediately upon selection:
 * 1. Validates magic bytes (JPEG/PNG/WebP only; rejects SVG & malformed files) and <= 10 MB.
 * 2. Offloads resizing (<= 2048px WebP/JPEG), EXIF/GPS stripping, and ThumbHash extraction to a Web Worker
 *    with transparent main-thread Canvas fallback.
 */
export async function prepareDiaryImageFile(file: File | Blob): Promise<ProcessedDiaryImageResult> {
  if (file.size <= 0) {
    throw new E2eeCryptoError('MEDIA_INVALID_TYPE', 'Tệp ảnh trống hoặc không hợp lệ.');
  }
  if (file.size > MAX_CHAT_IMAGE_INPUT_BYTES) {
    throw new E2eeCryptoError('MEDIA_TOO_LARGE', 'Ảnh vượt quá kích thước tối đa 10 MB.');
  }

  const rawBuf = await file.arrayBuffer();
  const rawBytes = new Uint8Array(rawBuf);
  const detectedMime = detectSupportedChatImageMime(rawBytes, file.type);

  const workerResult = await processInDedicatedWorker(rawBytes, detectedMime);
  if (workerResult) {
    return workerResult;
  }

  return processOnMainThreadCanvas(rawBytes, detectedMime);
}
