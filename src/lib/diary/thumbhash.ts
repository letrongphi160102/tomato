/**
 * Compact pure-TypeScript ThumbHash encoder & decoder (based on Evan Wallace's public-domain
 * ThumbHash specification, MIT/CC0). Produces ~25-byte placeholders preserving aspect ratio
 * and smooth color gradients with zero external dependencies.
 */

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  if (typeof globalThis.btoa === 'function') {
    return globalThis.btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

function base64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.trim();
  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(cleaned);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  const buf = Buffer.from(cleaned, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

export function rgbaToThumbHash(w: number, h: number, rgba: Uint8Array): Uint8Array {
  if (w > 100 || h > 100) {
    throw new Error(`${w}x${h} does not fit in 100x100 ThumbHash input`);
  }
  const { PI, round, max, cos, abs } = Math;

  let avgR = 0;
  let avgG = 0;
  let avgB = 0;
  let avgA = 0;
  for (let i = 0, j = 0; i < w * h; i += 1, j += 4) {
    const alpha = (rgba[j + 3] ?? 255) / 255;
    avgR += (alpha / 255) * (rgba[j] ?? 0);
    avgG += (alpha / 255) * (rgba[j + 1] ?? 0);
    avgB += (alpha / 255) * (rgba[j + 2] ?? 0);
    avgA += alpha;
  }
  if (avgA > 0) {
    avgR /= avgA;
    avgG /= avgA;
    avgB /= avgA;
  }

  const hasAlpha = avgA < w * h;
  const lLimit = hasAlpha ? 5 : 7;
  const lx = max(1, round((lLimit * w) / max(w, h)));
  const ly = max(1, round((lLimit * h) / max(w, h)));
  const l = new Float32Array(w * h);
  const p = new Float32Array(w * h);
  const q = new Float32Array(w * h);
  const a = new Float32Array(w * h);

  for (let i = 0, j = 0; i < w * h; i += 1, j += 4) {
    const alpha = (rgba[j + 3] ?? 255) / 255;
    const r = avgR * (1 - alpha) + (alpha / 255) * (rgba[j] ?? 0);
    const g = avgG * (1 - alpha) + (alpha / 255) * (rgba[j + 1] ?? 0);
    const b = avgB * (1 - alpha) + (alpha / 255) * (rgba[j + 2] ?? 0);
    l[i] = (r + g + b) / 3;
    p[i] = (r + g) / 2 - b;
    q[i] = r - g;
    a[i] = alpha;
  }

  const encodeChannel = (channel: Float32Array, nx: number, ny: number) => {
    let dc = 0;
    const ac: number[] = [];
    let scale = 0;
    const fx = new Float32Array(w);
    for (let cy = 0; cy < ny; cy += 1) {
      for (let cx = 0; cx * ny < nx * (ny - cy); cx += 1) {
        let f = 0;
        for (let x = 0; x < w; x += 1) {
          fx[x] = cos((PI / w) * cx * (x + 0.5));
        }
        for (let y = 0; y < h; y += 1) {
          const fy = cos((PI / h) * cy * (y + 0.5));
          for (let x = 0; x < w; x += 1) {
            f += (channel[x + y * w] ?? 0) * (fx[x] ?? 0) * fy;
          }
        }
        f /= w * h;
        if (cx > 0 || cy > 0) {
          ac.push(f);
          scale = max(scale, abs(f));
        } else {
          dc = f;
        }
      }
    }
    if (scale > 0) {
      for (let i = 0; i < ac.length; i += 1) {
        ac[i] = 0.5 + (0.5 / scale) * ac[i]!;
      }
    }
    return [dc, ac, scale] as const;
  };

  const [lDc, lAc, lScale] = encodeChannel(l, max(3, lx), max(3, ly));
  const [pDc, pAc, pScale] = encodeChannel(p, 3, 3);
  const [qDc, qAc, qScale] = encodeChannel(q, 3, 3);
  const [aDc, aAc, aScale] = hasAlpha ? encodeChannel(a, 5, 5) : ([1, [], 1] as const);

  const isLandscape = w > h;
  const header24 =
    round(63 * lDc) |
    (round(31.5 + 31.5 * pDc) << 6) |
    (round(31.5 + 31.5 * qDc) << 12) |
    (round(31 * lScale) << 18) |
    (hasAlpha ? 1 << 23 : 0);
  const header16 =
    (isLandscape ? ly : lx) |
    (round(63 * pScale) << 3) |
    (round(63 * qScale) << 9) |
    (isLandscape ? 1 << 15 : 0);

  const hash: number[] = [
    header24 & 255,
    (header24 >> 8) & 255,
    (header24 >> 16) & 255,
    header16 & 255,
    (header16 >> 8) & 255,
  ];
  const acStart = hasAlpha ? 6 : 5;
  let acIndex = 0;
  if (hasAlpha) {
    hash.push(round(15 * aDc) | (round(15 * aScale) << 4));
  }
  for (const ac of hasAlpha ? [lAc, pAc, qAc, aAc] : [lAc, pAc, qAc]) {
    for (const f of ac) {
      const idx = acStart + (acIndex >> 1);
      hash[idx] = (hash[idx] ?? 0) | (round(15 * f) << ((acIndex & 1) * 4));
      acIndex += 1;
    }
  }
  return new Uint8Array(hash);
}

export function thumbHashToApproximateAspectRatio(hash: Uint8Array): number {
  const header = hash[3] ?? 0;
  const hasAlpha = ((hash[2] ?? 0) & 0x80) !== 0;
  const isLandscape = ((hash[4] ?? 0) & 0x80) !== 0;
  const lx = isLandscape ? (hasAlpha ? 5 : 7) : header & 7;
  const ly = isLandscape ? header & 7 : hasAlpha ? 5 : 7;
  return lx / Math.max(1, ly);
}

export function thumbHashToRGBA(hash: Uint8Array): {
  readonly w: number;
  readonly h: number;
  readonly rgba: Uint8Array;
} {
  const { PI, min, max, cos, round } = Math;
  const header24 = (hash[0] ?? 0) | ((hash[1] ?? 0) << 8) | ((hash[2] ?? 0) << 16);
  const header16 = (hash[3] ?? 0) | ((hash[4] ?? 0) << 8);
  const lDc = (header24 & 63) / 63;
  const pDc = ((header24 >> 6) & 63) / 31.5 - 1;
  const qDc = ((header24 >> 12) & 63) / 31.5 - 1;
  const lScale = ((header24 >> 18) & 31) / 31;
  const hasAlpha = (header24 >> 23) !== 0;
  const pScale = ((header16 >> 3) & 63) / 63;
  const qScale = ((header16 >> 9) & 63) / 63;
  const isLandscape = (header16 >> 15) !== 0;
  const lx = max(3, isLandscape ? (hasAlpha ? 5 : 7) : header16 & 7);
  const ly = max(3, isLandscape ? header16 & 7 : hasAlpha ? 5 : 7);
  const aDc = hasAlpha ? ((hash[5] ?? 0) & 15) / 15 : 1;
  const aScale = hasAlpha ? ((hash[5] ?? 0) >> 4) / 15 : 1;

  const acStart = hasAlpha ? 6 : 5;
  let acIndex = 0;
  const decodeChannel = (nx: number, ny: number, scale: number): number[] => {
    const ac: number[] = [];
    for (let cy = 0; cy < ny; cy += 1) {
      for (let cx = cy > 0 ? 0 : 1; cx * ny < nx * (ny - cy); cx += 1) {
        const byte = hash[acStart + (acIndex >> 1)] ?? 0;
        ac.push((((byte >> ((acIndex & 1) * 4)) & 15) / 7.5 - 1) * scale);
        acIndex += 1;
      }
    }
    return ac;
  };

  const lAc = decodeChannel(lx, ly, lScale);
  const pAc = decodeChannel(3, 3, pScale * 1.25);
  const qAc = decodeChannel(3, 3, qScale * 1.25);
  const aAc = hasAlpha ? decodeChannel(5, 5, aScale) : [];

  const ratio = thumbHashToApproximateAspectRatio(hash);
  const w = round(ratio > 1 ? 32 : 32 * ratio);
  const h = round(ratio > 1 ? 32 / ratio : 32);
  const rgba = new Uint8Array(w * h * 4);
  const fx = new Float32Array(max(lx, 5));
  const fy = new Float32Array(max(ly, 5));

  for (let y = 0, i = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1, i += 4) {
      let l = lDc;
      let p = pDc;
      let q = qDc;
      let a = aDc;

      for (let cx = 0; cx < max(lx, hasAlpha ? 5 : 3); cx += 1) {
        fx[cx] = cos((PI / w) * (x + 0.5) * cx);
      }
      for (let cy = 0; cy < max(ly, hasAlpha ? 5 : 3); cy += 1) {
        fy[cy] = cos((PI / h) * (y + 0.5) * cy);
      }

      for (let cy = 0, j = 0; cy < ly; cy += 1) {
        const fy2 = (fy[cy] ?? 0) * 2;
        for (let cx = cy > 0 ? 0 : 1; cx * ly < lx * (ly - cy); cx += 1, j += 1) {
          l += (lAc[j] ?? 0) * (fx[cx] ?? 0) * fy2;
        }
      }
      for (let cy = 0, j = 0; cy < 3; cy += 1) {
        const fy2 = (fy[cy] ?? 0) * 2;
        for (let cx = cy > 0 ? 0 : 1; cx < 3 - cy; cx += 1, j += 1) {
          const f = (fx[cx] ?? 0) * fy2;
          p += (pAc[j] ?? 0) * f;
          q += (qAc[j] ?? 0) * f;
        }
      }
      if (hasAlpha) {
        for (let cy = 0, j = 0; cy < 5; cy += 1) {
          const fy2 = (fy[cy] ?? 0) * 2;
          for (let cx = cy > 0 ? 0 : 1; cx < 5 - cy; cx += 1, j += 1) {
            a += (aAc[j] ?? 0) * (fx[cx] ?? 0) * fy2;
          }
        }
      }

      const b = l - (2 / 3) * p;
      const r = (3 * l - b + q) / 2;
      const g = r - q;
      rgba[i] = max(0, 255 * min(1, r));
      rgba[i + 1] = max(0, 255 * min(1, g));
      rgba[i + 2] = max(0, 255 * min(1, b));
      rgba[i + 3] = max(0, 255 * min(1, a));
    }
  }
  return { w, h, rgba };
}

function rgbaToPngDataUrl(w: number, h: number, rgba: Uint8Array): string {
  const row = w * 4 + 1;
  const idat = 6 + h * (5 + row);
  const bytes = [
    137,
    80,
    78,
    71,
    13,
    10,
    26,
    10,
    0,
    0,
    0,
    13,
    73,
    72,
    68,
    82,
    0,
    0,
    w >> 8,
    w & 255,
    0,
    0,
    h >> 8,
    h & 255,
    8,
    6,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    idat >>> 24,
    (idat >> 16) & 255,
    (idat >> 8) & 255,
    idat & 255,
    73,
    68,
    65,
    84,
    120,
    1,
  ];
  const table = [
    0, 498536548, 997073096, 651767980, 1994146192, 1802195444, 1303535960, 1342533948, -306674912,
    -267414716, -690576408, -882789492, -1687895376, -2032938284, -1609899400, -1111625188,
  ];
  let a = 1;
  let b = 0;
  let i = 0;
  let end = row - 1;
  for (let y = 0; y < h; y += 1) {
    bytes.push(y + 1 < h ? 0 : 1, row & 255, row >> 8, ~row & 255, (row >> 8) ^ 255, 0);
    for (b = (b + a) % 65521; i < end; i += 1) {
      const u = rgba[i] ?? 0;
      bytes.push(u);
      a = (a + u) % 65521;
      b = (b + a) % 65521;
    }
    end += row - 1;
  }
  bytes.push(
    b >> 8,
    b & 255,
    a >> 8,
    a & 255,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    73,
    69,
    78,
    68,
    174,
    66,
    96,
    130,
  );
  for (const [start, endIdx] of [
    [12, 29],
    [37, 41 + idat],
  ] as const) {
    let c = ~0;
    for (let k = start; k < endIdx; k += 1) {
      c ^= bytes[k] ?? 0;
      c = (c >>> 4) ^ (table[c & 15] ?? 0);
      c = (c >>> 4) ^ (table[c & 15] ?? 0);
    }
    c = ~c;
    bytes[endIdx] = c >>> 24;
    bytes[endIdx + 1] = (c >> 16) & 255;
    bytes[endIdx + 2] = (c >> 8) & 255;
    bytes[endIdx + 3] = c & 255;
  }
  return `data:image/png;base64,${bytesToBase64(new Uint8Array(bytes))}`;
}

export function rgbaToThumbHashBase64(w: number, h: number, rgba: Uint8Array): string {
  return bytesToBase64(rgbaToThumbHash(w, h, rgba));
}

export function thumbHashBase64ToRgba(hashBase64: string): {
  readonly w: number;
  readonly h: number;
  readonly rgba: Uint8Array;
} {
  return thumbHashToRGBA(base64ToBytes(hashBase64));
}

export function thumbHashBase64ToApproxAspectRatio(hashBase64: string): number {
  return thumbHashToApproximateAspectRatio(base64ToBytes(hashBase64));
}

export function thumbHashBase64ToDataUrl(hashBase64: string): string | null {
  try {
    const trimmed = hashBase64.trim();
    if (!trimmed || trimmed.length > 128) {
      return null;
    }
    const { w, h, rgba } = thumbHashToRGBA(base64ToBytes(trimmed));
    return rgbaToPngDataUrl(w, h, rgba);
  } catch {
    return null;
  }
}
