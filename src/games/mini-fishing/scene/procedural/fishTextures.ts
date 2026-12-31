import * as THREE from 'three';

import type { FishPreset } from '@/games/mini-fishing/config/species';

function hash2d(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Generates an anime-stylized `CanvasTexture` mapped to the parametric lofted fish body UV:
 * - Horizontal `u ∈ [0..1]` wraps around `phi = u * 2π` (`x = r*sin(phi), z = r*cos(phi)`):
 *   - `u = 0.0 / 1.0` -> `+Z` near flank
 *   - `u = 0.25` -> `+X` ventral belly
 *   - `u = 0.50` -> `-Z` far flank
 *   - `u = 0.75` -> `-X` dorsal back
 * - Vertical canvas `y = 0` maps to snout (`v = 1`), `y = height` maps to tail peduncle (`v = 0`).
 */
export function createFishSkinTexture(preset: FishPreset): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const { back, side, belly } = preset.colors;
    const W = canvas.width;
    const H = canvas.height;

    // 1. Base dorsal -> lateral side -> ventral belly gradient around circumference
    const baseGrad = ctx.createLinearGradient(0, 0, W, 0);
    baseGrad.addColorStop(0.0, side);
    baseGrad.addColorStop(0.15, side);
    baseGrad.addColorStop(0.25, belly);
    baseGrad.addColorStop(0.35, side);
    baseGrad.addColorStop(0.5, side);
    baseGrad.addColorStop(0.65, side);
    baseGrad.addColorStop(0.75, back);
    baseGrad.addColorStop(0.85, side);
    baseGrad.addColorStop(1.0, side);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle dark dorsal crown blending gently onto upper flanks
    const dorsalCrown = ctx.createLinearGradient(W * 0.56, 0, W * 0.94, 0);
    dorsalCrown.addColorStop(0, 'rgba(0,0,0,0)');
    dorsalCrown.addColorStop(0.5, 'rgba(0,0,0,0.16)');
    dorsalCrown.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = dorsalCrown;
    ctx.fillRect(0, 0, W, H);

    // 2. Species-specific skin patterns (`03-du-lieu.md` Section 2.3)
    switch (preset.pattern) {
      case 'bars': {
        // Cá rô phi: subtle vertical dusky bars across flanks & back (avoiding pure white belly)
        ctx.fillStyle = 'rgba(26, 40, 42, 0.24)';
        for (let row = 28; row < H - 10; row += 13) {
          // Left flank & back (x: 0..40 and 150..256), right flank (x: 88..168)
          ctx.fillRect(0, row, 42, 6);
          ctx.fillRect(92, row, 164, 6);
        }
        // Subtle dark tilapia gill-cover ear spot on both flanks
        ctx.fillStyle = 'rgba(22, 34, 36, 0.48)';
        for (const gx of [4, 128, 252]) {
          ctx.beginPath();
          ctx.ellipse(gx, 28, 5, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'diagonal': {
        // Cá sặc rằn: bold dark snakeskin diagonal stripes sweeping down both flanks
        ctx.strokeStyle = 'rgba(34, 33, 24, 0.54)';
        ctx.lineWidth = 4.5;
        for (let i = -3; i < 14; i += 1) {
          const yStart = 20 + i * 10;
          // Near flank (+Z, around x=0/256)
          ctx.beginPath();
          ctx.moveTo(0, yStart);
          ctx.lineTo(44, yStart + 16);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(196, yStart - 18);
          ctx.lineTo(256, yStart);
          ctx.stroke();
          // Far flank (-Z, around x=128)
          ctx.beginPath();
          ctx.moveTo(86, yStart + 16);
          ctx.lineTo(180, yStart - 16);
          ctx.stroke();
        }
        // Distinctive broken lateral dark mid-line dot stripe of snakeskin gourami
        ctx.fillStyle = 'rgba(28, 28, 20, 0.45)';
        for (let y = 30; y < H - 14; y += 11) {
          for (const fx of [4, 128, 252]) {
            ctx.beginPath();
            ctx.ellipse(fx, y, 4.5, 2.6, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }

      case 'chevrons': {
        // Cá lóc (Striped snakehead): bold dark olive-charcoal V-chevron camo bars on flanks & back
        ctx.strokeStyle = 'rgba(14, 19, 13, 0.62)';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        for (let y = 26; y < H - 8; y += 13) {
          // Near flank chevron centered at x = 0 / 256
          ctx.beginPath();
          ctx.moveTo(212, y - 6);
          ctx.lineTo(256, y + 6);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, y + 6);
          ctx.lineTo(40, y - 5);
          ctx.stroke();
          // Far flank chevron centered at x = 128
          ctx.beginPath();
          ctx.moveTo(88, y - 5);
          ctx.lineTo(128, y + 6);
          ctx.lineTo(172, y - 6);
          ctx.stroke();
        }
        // Mottled dark dorsal camo patches along back (x ≈ 192)
        ctx.fillStyle = 'rgba(12, 16, 11, 0.42)';
        for (let y = 14; y < H - 6; y += 14) {
          ctx.beginPath();
          ctx.ellipse(192 + (y % 10) - 5, y, 18, 5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'spots': {
        // Cá trê vàng: smooth golden-brown catfish skin with neat rows of crisp pale-cream spots
        ctx.fillStyle = 'rgba(255, 245, 206, 0.78)';
        for (let row = 28; row < H - 10; row += 10) {
          // 2 subtle rows along each lateral flank
          for (const sx of [6, 20, 108, 128, 148, 236, 250]) {
            ctx.beginPath();
            ctx.arc(sx, row + (sx % 3), 2.1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }

      case 'marble': {
        // Cá bống tượng: rich warm espresso & ochre marbled blotches across head & bulky body
        for (let i = 0; i < 42; i += 1) {
          const rx = hash2d(i, 1.3) * W;
          // Avoid painting heavy dark patches right on center pale belly (x ≈ 52..76)
          if (rx > 50 && rx < 78) {
            continue;
          }
          const ry = 8 + hash2d(i, 4.7) * (H - 16);
          const radX = 9 + hash2d(i, 8.1) * 14;
          const radY = 5 + hash2d(i, 11.9) * 10;
          ctx.fillStyle = i % 3 === 0 ? 'rgba(38, 24, 14, 0.56)' : 'rgba(196, 158, 92, 0.35)';
          ctx.beginPath();
          ctx.ellipse(rx, ry, radX, radY, hash2d(i, 2.9) * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'none':
        break;
    }

    // 3. Scale texture layer (`bold` for Cá chép / Cá rô đồng, `subtle` for others, `smooth` for catfish/featherback/goby)
    const emphasis = preset.scaleEmphasis ?? 'subtle';
    if (emphasis !== 'smooth') {
      const isBold = emphasis === 'bold';
      ctx.strokeStyle = isBold ? 'rgba(42, 32, 14, 0.38)' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = isBold ? 1.7 : 1.15;
      const stepY = isBold ? 10 : 9;
      const stepX = isBold ? 15 : 14;
      for (let row = 30; row < H - 10; row += stepY) {
        const stagger = ((row / stepY) % 2) * (stepX * 0.5);
        for (let col = 0; col < W; col += stepX) {
          // Keep ventral belly softly smooth
          if (col > 52 && col < 76) {
            continue;
          }
          ctx.beginPath();
          ctx.arc(col + stagger, row, isBold ? 6.5 : 5.2, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        }
      }
      if (isBold) {
        // Warm golden specular rim highlight on upper scale edges
        ctx.strokeStyle = 'rgba(255, 246, 214, 0.28)';
        ctx.lineWidth = 1.0;
        for (let row = 29; row < H - 10; row += stepY) {
          const stagger = ((row / stepY) % 2) * (stepX * 0.5);
          for (let col = 0; col < W; col += stepX) {
            if (col > 52 && col < 76) {
              continue;
            }
            ctx.beginPath();
            ctx.arc(col + stagger, row - 1.5, 5.5, 0.2 * Math.PI, 0.8 * Math.PI);
            ctx.stroke();
          }
        }
      }
    }

    // 4. Signature tail-base black spot (Cá rô đồng)
    if (preset.tailBaseSpot) {
      for (const tx of [2, 128, 254]) {
        ctx.fillStyle = 'rgba(232, 210, 128, 0.55)';
        ctx.beginPath();
        ctx.arc(tx, H - 15, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1B2014';
        ctx.beginPath();
        ctx.arc(tx, H - 15, 6.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Crisp curved anime gill operculum cleanly behind the eye (never encircling the eye)
    ctx.strokeStyle = 'rgba(20, 26, 24, 0.34)';
    ctx.lineWidth = 2.0;
    for (const fx of [4, 128, 252]) {
      ctx.beginPath();
      ctx.arc(fx, 31, 13, 0.22 * Math.PI, 0.78 * Math.PI);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a pearlescent blue-teal carapace & segmented shell texture for `tom_cang_xanh`.
 */
export function createPrawnShellTexture(preset: FishPreset): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const { back, side, belly } = preset.colors;
    const grad = ctx.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0.0, side);
    grad.addColorStop(0.25, belly);
    grad.addColorStop(0.5, side);
    grad.addColorStop(0.75, back);
    grad.addColorStop(1.0, side);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    // Subtle translucent shell highlights & warm amber-gold ridge accents
    ctx.strokeStyle = 'rgba(235, 250, 255, 0.32)';
    ctx.lineWidth = 2;
    for (let y = 20; y < 118; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(240, 198, 118, 0.25)';
    ctx.fillRect(0, 18, 128, 6);
    ctx.fillRect(0, 64, 128, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
