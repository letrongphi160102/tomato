import * as THREE from 'three';

function makeCanvas(
  width: number,
  height: number,
): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function finalizeTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function seededUnit(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Warm honey-cork grain texture for the rod lower butt handle. */
export function createCorkTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, '#B98752');
    grad.addColorStop(0.5, '#CFA06A');
    grad.addColorStop(1, '#B98752');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    const rand = seededUnit(1041);
    for (let i = 0; i < 420; i += 1) {
      const x = rand() * 256;
      const y = rand() * 256;
      const w = 3 + rand() * 14;
      const h = 1.5 + rand() * 4.5;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(92, 56, 28, 0.24)' : 'rgba(244, 214, 168, 0.22)';
      ctx.fillRect(x, y, w, h);
    }

    // Subtle horizontal cork ring seams
    ctx.fillStyle = 'rgba(84, 52, 26, 0.26)';
    for (let y = 32; y < 256; y += 64) {
      ctx.fillRect(0, y, 256, 2);
    }
  }
  return finalizeTexture(canvas, 1, 2);
}

/** Rich warm cedar-bamboo cane texture with delicate longitudinal grain & decorative guide wraps. */
export function createBambooBlankTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 512);
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#8A5226');
    grad.addColorStop(0.45, '#A96B35');
    grad.addColorStop(0.85, '#B97A3E');
    grad.addColorStop(1, '#9E5D2B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);

    const rand = seededUnit(2087);
    for (let i = 0; i < 180; i += 1) {
      const x = rand() * 256;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(64, 34, 12, 0.14)' : 'rgba(248, 208, 148, 0.12)';
      ctx.fillRect(x, 0, 1 + rand() * 2, 512);
    }

    // Subtle warm bamboo internode rings
    for (const frac of [0.18, 0.42, 0.66, 0.86]) {
      const y = frac * 512;
      ctx.fillStyle = 'rgba(68, 36, 14, 0.34)';
      ctx.fillRect(0, y, 256, 4);
      ctx.fillStyle = 'rgba(245, 209, 140, 0.25)';
      ctx.fillRect(0, y + 4, 256, 2);
    }
  }
  return finalizeTexture(canvas, 1, 1);
}

/**
 * Vintage mahogany-burgundy & satin-gold round reel sideplate faceplate,
 * directly inspired by classic drum casting reels.
 */
export function createReelSideplateTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    const cx = 128;
    const cy = 128;

    // Outer satin burgundy enamel base
    const baseGrad = ctx.createRadialGradient(cx - 24, cy - 28, 18, cx, cy, 126);
    baseGrad.addColorStop(0, '#7E352B');
    baseGrad.addColorStop(0.65, '#59211B');
    baseGrad.addColorStop(1, '#3D1511');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 256, 256);

    // Outer cream-gold engraved ring
    ctx.strokeStyle = '#E5CFA0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 108, 0, Math.PI * 2);
    ctx.stroke();

    // Inner filigree accent ring
    ctx.strokeStyle = 'rgba(229, 207, 160, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 84, 0, Math.PI * 2);
    ctx.stroke();

    // Horizontal vintage crossbar emblem
    ctx.strokeStyle = '#E5CFA0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 104, cy);
    ctx.lineTo(cx - 38, cy);
    ctx.moveTo(cx + 38, cy);
    ctx.lineTo(cx + 104, cy);
    ctx.stroke();

    // Center hub ring
    ctx.fillStyle = '#4B1C17';
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E9D5AA';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Four delicate brass corner rivets + twin star motifs
    const rivetAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    for (const a of rivetAngles) {
      const rx = cx + Math.cos(a) * 96;
      const ry = cy + Math.sin(a) * 96;
      ctx.fillStyle = '#D9B97A';
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6A4C24';
      ctx.beginPath();
      ctx.arc(rx, ry, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Twin stylized 5-point gold stars at top & bottom arcs
    const drawStar = (sx: number, sy: number, outerR: number, innerR: number) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const r = i % 2 === 0 ? outerR : innerR;
        const ang = (i * Math.PI) / 5 - Math.PI / 2;
        const px = sx + Math.cos(ang) * r;
        const py = sy + Math.sin(ang) * r;
        if (i === 0) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.closePath();
      ctx.fillStyle = '#ECD39B';
      ctx.fill();
    };
    drawStar(cx, cy - 60, 11, 4.8);
    drawStar(cx, cy + 60, 11, 4.8);
  }
  return finalizeTexture(canvas, 1, 1);
}

/** Wound creamy-ivory monofilament spool texture with crisp horizontal thread grooves. */
export function createSpoolLineTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128, 256);
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0, '#DCD6C6');
    grad.addColorStop(0.5, '#F6F3EA');
    grad.addColorStop(1, '#DCD6C6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 256);

    // Fine tightly wound monofilament strand lines
    for (let y = 0; y < 256; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(155, 146, 126, 0.34)' : 'rgba(255, 255, 255, 0.42)';
      ctx.fillRect(0, y, 128, 1.3);
    }

    // Subtle edge darkening where line meets the silver spool flanges
    const topFade = ctx.createLinearGradient(0, 0, 0, 28);
    topFade.addColorStop(0, 'rgba(72, 78, 86, 0.38)');
    topFade.addColorStop(1, 'rgba(72, 78, 86, 0)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, 128, 28);

    const botFade = ctx.createLinearGradient(0, 228, 0, 256);
    botFade.addColorStop(0, 'rgba(72, 78, 86, 0)');
    botFade.addColorStop(1, 'rgba(72, 78, 86, 0.38)');
    ctx.fillStyle = botFade;
    ctx.fillRect(0, 228, 128, 28);
  }
  return finalizeTexture(canvas, 2, 1);
}

/**
 * Pre-baked anime sky + mountain + bamboo-shore reflection panorama texture
 * used on Medium graphics quality (`AV-22`) for wave-distorted reflections without FBO cost.
 */
export function createBakedDayReflectionTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 256);
  if (ctx) {
    // Upper sky band (reflected near horizon) to zenith blue (reflected nearer camera)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 256);
    skyGrad.addColorStop(0.0, '#D6F0FF');
    skyGrad.addColorStop(0.28, '#9FD2F4');
    skyGrad.addColorStop(0.7, '#64B2EA');
    skyGrad.addColorStop(1.0, '#4E9CE0');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, 512, 256);

    // Soft anime sun reflection bloom
    const sunGrad = ctx.createRadialGradient(178, 88, 6, 178, 88, 84);
    sunGrad.addColorStop(0, 'rgba(255, 248, 224, 0.85)');
    sunGrad.addColorStop(0.45, 'rgba(255, 243, 214, 0.28)');
    sunGrad.addColorStop(1, 'rgba(255, 243, 214, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(80, 0, 200, 180);

    // Soft horizontal sky-cloud sheen bands (natural diffuse water reflection without boxy circles)
    const cloudBand = ctx.createLinearGradient(0, 82, 0, 178);
    cloudBand.addColorStop(0, 'rgba(246, 252, 255, 0)');
    cloudBand.addColorStop(0.45, 'rgba(246, 252, 255, 0.26)');
    cloudBand.addColorStop(1, 'rgba(246, 252, 255, 0)');
    ctx.fillStyle = cloudBand;
    ctx.fillRect(0, 82, 512, 96);

    // Distant blue mountains near top (horizon line y=0..46)
    ctx.fillStyle = 'rgba(132, 174, 198, 0.68)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= 512; x += 16) {
      const h = 36 + Math.sin(x * 0.025) * 14 + Math.cos(x * 0.062) * 8;
      ctx.lineTo(x, h);
    }
    ctx.lineTo(512, 0);
    ctx.closePath();
    ctx.fill();

    // Lush bamboo shore reflection silhouette band right near horizon
    ctx.fillStyle = 'rgba(68, 118, 74, 0.72)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= 512; x += 12) {
      const h = 16 + Math.sin(x * 0.05 + 1.1) * 9 + Math.cos(x * 0.14) * 5;
      ctx.lineTo(x, h);
    }
    ctx.lineTo(512, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Subtle radial vein texture for cozy stylized water lily pads (`hoa súng`). */
export function createLilyPadTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    const cx = 128;
    const cy = 128;
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 126);
    grad.addColorStop(0, '#62A35A');
    grad.addColorStop(0.68, '#448248');
    grad.addColorStop(1, '#31653A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(155, 206, 120, 0.36)';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 120, cy + Math.sin(a) * 120);
      ctx.stroke();
    }
  }
  return finalizeTexture(canvas, 1, 1);
}
