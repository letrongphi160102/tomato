import * as THREE from 'three';

function createOffscreenCanvas(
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

function createSeededPrng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Combines a pre-filled color-bled RGB canvas with a matching alpha mask canvas
 * so bilinear mipmap filtering NEVER bleeds dark/white fringe halos at leaf edges.
 */
function combineColorAndAlphaMask(
  colorCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  width: number,
  height: number,
): HTMLCanvasElement {
  const cCtx = colorCanvas.getContext('2d');
  const mCtx = maskCanvas.getContext('2d');
  if (!cCtx || !mCtx) {
    return colorCanvas;
  }
  const colorImg = cCtx.getImageData(0, 0, width, height);
  const maskImg = mCtx.getImageData(0, 0, width, height);
  const cd = colorImg.data;
  const md = maskImg.data;
  for (let i = 0; i < cd.length; i += 4) {
    cd[i + 3] = md[i] ?? 0;
  }
  cCtx.putImageData(colorImg, 0, 0);
  return colorCanvas;
}

/**
 * Helper drawing a stylized pointed oval broadleaf silhouette (reused identically on color & mask).
 */
function traceBroadleafPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-rx, 0);
  ctx.bezierCurveTo(-rx * 0.65, -ry * 1.05, rx * 0.45, -ry * 0.98, rx, 0);
  ctx.bezierCurveTo(rx * 0.45, ry * 0.98, -rx * 0.65, ry * 1.05, -rx, 0);
  ctx.closePath();
  ctx.restore();
}

/**
 * Helper drawing a slender pointed Vietnamese bamboo leaf (`lá tre`) silhouette.
 */
function traceBambooLeafPath(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  length: number,
  halfWidth: number,
  angle: number,
  droop: number,
): void {
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(
    length * 0.28,
    -halfWidth + droop * 0.22,
    length * 0.68,
    -halfWidth * 0.62 + droop * 0.68,
    length,
    droop,
  );
  ctx.bezierCurveTo(
    length * 0.68,
    halfWidth * 0.62 + droop * 0.78,
    length * 0.28,
    halfWidth + droop * 0.28,
    0,
    0,
  );
  ctx.closePath();
  ctx.restore();
}

/**
 * Cozy anime hand-painted broadleaf foliage cluster texture (`512×512`, `alphaTest` safe).
 * Channels encode semantic lighting rather than hardcoded daytime green so all 4 periods
 * (dawn, day, dusk, night + 10-min transitions) tint cleanly from `palettes.ts`:
 * - R: sunlit leaf-top highlight lift (`0..1`)
 * - G: mid-foliage gouache body value (`0..1`)
 * - B: subtle warm/cool leaf hue variation & vein softness (`0..1`)
 * - A: crisp bold organic cluster silhouette (zero tiny 1px noise -> zero stippling!)
 */
export function createBroadleafClusterTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas: colorCanvas, ctx: cCtx } = createOffscreenCanvas(size, size);
  const { canvas: maskCanvas, ctx: mCtx } = createOffscreenCanvas(size, size);

  if (cCtx && mCtx) {
    // Full RGB color-bleed base prevents mipmap dark borders around alpha edges
    cCtx.fillStyle = 'rgb(142, 168, 128)';
    cCtx.fillRect(0, 0, size, size);

    mCtx.fillStyle = '#000000';
    mCtx.fillRect(0, 0, size, size);

    const rand = createSeededPrng(31089);
    const cx = size * 0.5;
    const cy = size * 0.5;

    interface LeafStamp {
      readonly x: number;
      readonly y: number;
      readonly rx: number;
      readonly ry: number;
      readonly angle: number;
      readonly tier: number; // 0 = recessed shadow, 1 = mid body, 2 = sunlit crest
    }

    const leaves: LeafStamp[] = [];

    // Inner lush core ring (prevents pinholes/stippling through center of cluster)
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const dist = 26 + rand() * 44;
      leaves.push({
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        rx: 68 + rand() * 22,
        ry: 40 + rand() * 14,
        angle: a + (rand() - 0.5) * 0.55,
        tier: 0,
      });
    }

    // Mid overlapping petal ring forming painterly scalloped canopy edges
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + (rand() - 0.5) * 0.28;
      const dist = 76 + rand() * 44;
      const isUpper = Math.sin(a) < 0.22;
      leaves.push({
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        rx: 64 + rand() * 20,
        ry: 36 + rand() * 12,
        angle: a + (rand() - 0.5) * 0.42,
        tier: isUpper ? 1 : 0,
      });
    }

    // Sun-catching upper-front stylized broadleaf accents
    for (let i = 0; i < 9; i += 1) {
      const a = -Math.PI * 0.92 + (i / 8) * Math.PI * 1.15 + (rand() - 0.5) * 0.2;
      const dist = 42 + rand() * 78;
      leaves.push({
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist - 12,
        rx: 56 + rand() * 18,
        ry: 31 + rand() * 11,
        angle: a + (rand() - 0.5) * 0.45,
        tier: 2,
      });
    }

    // Paint back-to-front so sunlit outer leaves overlap deeper recessed leaves crisply
    for (const lf of leaves) {
      const rVal =
        lf.tier === 2
          ? Math.round(198 + rand() * 44)
          : lf.tier === 1
            ? Math.round(135 + rand() * 35)
            : Math.round(78 + rand() * 28);
      const gVal =
        lf.tier === 2
          ? Math.round(205 + rand() * 35)
          : lf.tier === 1
            ? Math.round(158 + rand() * 32)
            : Math.round(108 + rand() * 28);
      const bVal = Math.round(115 + rand() * 65);

      traceBroadleafPath(cCtx, lf.x, lf.y, lf.rx, lf.ry, lf.angle);
      const grad = cCtx.createRadialGradient(
        lf.x - lf.rx * 0.22,
        lf.y - lf.ry * 0.25,
        6,
        lf.x,
        lf.y,
        lf.rx * 1.05,
      );
      grad.addColorStop(
        0,
        `rgb(${Math.min(255, rVal + 24)}, ${Math.min(255, gVal + 20)}, ${bVal})`,
      );
      grad.addColorStop(0.72, `rgb(${rVal}, ${gVal}, ${bVal})`);
      grad.addColorStop(1, `rgb(${Math.max(40, rVal - 36)}, ${Math.max(55, gVal - 34)}, ${bVal})`);
      cCtx.fillStyle = grad;
      cCtx.fill();

      // Delicate painted edge contour separating overlapping leaves in cozy anime style
      cCtx.strokeStyle = `rgba(${Math.max(30, rVal - 58)}, ${Math.max(42, gVal - 50)}, 95, 0.42)`;
      cCtx.lineWidth = 3.2;
      cCtx.stroke();

      // Subtle painted midrib highlight along upper leaves
      if (lf.tier >= 1) {
        cCtx.save();
        cCtx.translate(lf.x, lf.y);
        cCtx.rotate(lf.angle);
        cCtx.beginPath();
        cCtx.moveTo(-lf.rx * 0.65, 0);
        cCtx.lineTo(lf.rx * 0.55, 0);
        cCtx.strokeStyle = `rgba(248, 250, 210, ${lf.tier === 2 ? 0.3 : 0.16})`;
        cCtx.lineWidth = 2.6;
        cCtx.stroke();
        cCtx.restore();
      }

      // Solid white mask matching exact leaf path
      traceBroadleafPath(mCtx, lf.x, lf.y, lf.rx, lf.ry, lf.angle);
      mCtx.fillStyle = '#FFFFFF';
      mCtx.fill();
    }

    combineColorAndAlphaMask(colorCanvas, maskCanvas, size, size);
  }

  const tex = new THREE.CanvasTexture(colorCanvas);
  tex.colorSpace = THREE.NoColorSpace; // Semantic R/G/B lighting channels, decoded linearly in shader!
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Cozy anime Vietnamese bamboo leaf-fan spray texture (`512×512`, `alphaTest` safe).
 * Paints bold, graceful lance-shaped bamboo leaf fans radiating from slender arching twigs
 * so bamboo groves read unmistakably as airy `lũy tre làng` without shimmering or stippling.
 */
export function createBambooLeafClusterTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas: colorCanvas, ctx: cCtx } = createOffscreenCanvas(size, size);
  const { canvas: maskCanvas, ctx: mCtx } = createOffscreenCanvas(size, size);

  if (cCtx && mCtx) {
    // Full RGB color-bleed base
    cCtx.fillStyle = 'rgb(154, 178, 132)';
    cCtx.fillRect(0, 0, size, size);
    mCtx.fillStyle = '#000000';
    mCtx.fillRect(0, 0, size, size);

    const rand = createSeededPrng(77401);

    // 4 arching bamboo fan hubs arranged organically inside safe margins
    const hubs: readonly {
      x: number;
      y: number;
      baseAngle: number;
      count: number;
      tier: number;
    }[] = [
      { x: 225, y: 270, baseAngle: -2.25, count: 6, tier: 0 },
      { x: 295, y: 262, baseAngle: -0.78, count: 6, tier: 0 },
      { x: 242, y: 205, baseAngle: -2.42, count: 6, tier: 1 },
      { x: 276, y: 196, baseAngle: -0.58, count: 6, tier: 2 },
      { x: 258, y: 242, baseAngle: -1.55, count: 5, tier: 2 },
    ];

    // Slender central twig stems tying fans together
    const drawTwigs = (ctx: CanvasRenderingContext2D, stroke: string, width: number) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(256, 372);
      ctx.quadraticCurveTo(252, 270, 240, 198);
      ctx.moveTo(255, 295);
      ctx.quadraticCurveTo(278, 250, 296, 200);
      ctx.stroke();
    };
    drawTwigs(cCtx, 'rgb(112, 132, 92)', 9);
    drawTwigs(mCtx, '#FFFFFF', 9);

    for (const hub of hubs) {
      for (let i = 0; i < hub.count; i += 1) {
        const spread = (i / Math.max(1, hub.count - 1) - 0.5) * 1.38;
        const angle = hub.baseAngle + spread + (rand() - 0.5) * 0.14;
        const len = 112 + rand() * 58;
        const halfW = 14.5 + rand() * 5.5; // Bold enough to mipmap cleanly without needle aliasing!
        const droop = (Math.cos(angle) >= 0 ? 1 : -1) * (14 + rand() * 16);

        const rVal =
          hub.tier === 2
            ? Math.round(202 + rand() * 40)
            : hub.tier === 1
              ? Math.round(145 + rand() * 34)
              : Math.round(92 + rand() * 28);
        const gVal =
          hub.tier === 2
            ? Math.round(212 + rand() * 32)
            : hub.tier === 1
              ? Math.round(166 + rand() * 30)
              : Math.round(118 + rand() * 28);
        const bVal = Math.round(125 + rand() * 58);

        traceBambooLeafPath(cCtx, hub.x, hub.y, len, halfW, angle, droop);
        const tipX = hub.x + Math.cos(angle) * len;
        const tipY = hub.y + Math.sin(angle) * len;
        const grad = cCtx.createLinearGradient(hub.x, hub.y, tipX, tipY);
        grad.addColorStop(
          0,
          `rgb(${Math.max(45, rVal - 34)}, ${Math.max(60, gVal - 30)}, ${bVal})`,
        );
        grad.addColorStop(0.55, `rgb(${rVal}, ${gVal}, ${bVal})`);
        grad.addColorStop(
          1,
          `rgb(${Math.min(255, rVal + 28)}, ${Math.min(255, gVal + 24)}, ${bVal})`,
        );
        cCtx.fillStyle = grad;
        cCtx.fill();

        cCtx.strokeStyle = `rgba(${Math.max(30, rVal - 55)}, ${Math.max(45, gVal - 48)}, 95, 0.35)`;
        cCtx.lineWidth = 2.4;
        cCtx.stroke();

        traceBambooLeafPath(mCtx, hub.x, hub.y, len, halfW, angle, droop);
        mCtx.fillStyle = '#FFFFFF';
        mCtx.fill();
      }
    }

    combineColorAndAlphaMask(colorCanvas, maskCanvas, size, size);
  }

  const tex = new THREE.CanvasTexture(colorCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Hand-painted warm cozy anime wood bark texture (`256×256`) for broadleaf trunks, branches & roots.
 * Encodes smooth gouache bark ridges in luminance so 4-period palette tints shade it cleanly.
 */
export function createAnimeBarkTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = createOffscreenCanvas(size, size);
  if (ctx) {
    ctx.fillStyle = '#A6A29C';
    ctx.fillRect(0, 0, size, size);

    const rand = createSeededPrng(50219);
    // Soft vertical painterly bark ridges
    for (let i = 0; i < 64; i += 1) {
      const x = rand() * size;
      const w = 3 + rand() * 8;
      const isDark = rand() > 0.45;
      ctx.fillStyle = isDark ? 'rgba(65, 58, 52, 0.28)' : 'rgba(235, 226, 210, 0.22)';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(
        x + (rand() - 0.5) * 14,
        size * 0.33,
        x + (rand() - 0.5) * 14,
        size * 0.66,
        x,
        size,
      );
      ctx.lineTo(x + w, size);
      ctx.bezierCurveTo(
        x + w + (rand() - 0.5) * 14,
        size * 0.66,
        x + w + (rand() - 0.5) * 14,
        size * 0.33,
        x + w,
        0,
      );
      ctx.closePath();
      ctx.fill();
    }

    // Subtle knot ovals
    for (let k = 0; k < 6; k += 1) {
      const kx = rand() * size;
      const ky = rand() * size;
      ctx.strokeStyle = 'rgba(58, 48, 40, 0.26)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(kx, ky, 5 + rand() * 6, 12 + rand() * 14, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Jointed Vietnamese bamboo culm texture (`128×256`) with crisp pale internode rings (`đốt tre`).
 */
export function createBambooCulmTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createOffscreenCanvas(128, 256);
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0, '#96A884');
    grad.addColorStop(0.5, '#C8D8A8');
    grad.addColorStop(1, '#8EA07E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 256);

    // Subtle longitudinal bamboo fibers
    const rand = createSeededPrng(61209);
    for (let i = 0; i < 42; i += 1) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(245, 252, 210, 0.14)' : 'rgba(55, 72, 46, 0.14)';
      ctx.fillRect(rand() * 128, 0, 1.5 + rand() * 2, 256);
    }

    // Authentic bamboo internode joints (dark recessed groove + pale chalky collar ring)
    for (const frac of [0.14, 0.31, 0.48, 0.65, 0.81, 0.93]) {
      const y = frac * 256;
      ctx.fillStyle = 'rgba(42, 56, 36, 0.55)';
      ctx.fillRect(0, y, 128, 3.5);
      ctx.fillStyle = 'rgba(242, 240, 200, 0.52)';
      ctx.fillRect(0, y + 3.5, 128, 2.8);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Far-depth Canvas-painted Vietnamese countryside treeline panorama (`1024×256`),
 * tileable seamlessly along X (`wrapS = RepeatWrapping`).
 * Features uneven organic treetops (broadleaf crowns, arching bamboo plumes, occasional slender palms)
 * with semantic RGB lighting channels (`R=sunlit crest`, `G=foliage mid`, `B=grove depth`, `A=silhouette`)
 * so distant bands adapt smoothly across all 4 periods and fade naturally into cool blue atmospheric mist.
 */
export function createDistantTreelineTexture(
  seed: number,
  density: 'near' | 'far',
): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const { canvas: colorCanvas, ctx: cCtx } = createOffscreenCanvas(w, h);
  const { canvas: maskCanvas, ctx: mCtx } = createOffscreenCanvas(w, h);

  if (cCtx && mCtx) {
    // Color-bleed base
    cCtx.fillStyle = 'rgb(122, 148, 125)';
    cCtx.fillRect(0, 0, w, h);
    mCtx.fillStyle = '#000000';
    mCtx.fillRect(0, 0, w, h);

    const rand = createSeededPrng(seed);
    const drawWrapped = (fn: (dx: number) => void) => {
      fn(0);
      fn(-w);
      fn(w);
    };

    // Continuous low wooded base ridge so bottom blends cleanly into shore/mountains with zero gaps
    const drawBaseRidge = (ctx: CanvasRenderingContext2D, fill: string) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 12) {
        const u = (x / w) * Math.PI * 2;
        const ridgeY =
          h -
          (density === 'near' ? 92 : 76) -
          Math.sin(u * 4 + seed) * 18 -
          Math.cos(u * 9 - seed * 0.5) * 11;
        ctx.lineTo(x, ridgeY);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    };
    drawBaseRidge(cCtx, 'rgb(74, 108, 102)');
    drawBaseRidge(mCtx, '#FFFFFF');

    // Finely scalloped painterly Vietnamese village forest silhouettes (varied heights, leafy crowns, feathery plumes)
    const treeCount = density === 'near' ? 76 : 92;
    for (let i = 0; i < treeCount; i += 1) {
      const tx = rand() * w;
      const kind = rand();
      const isBambooPlume = kind < 0.32;
      const isTallSpire = kind > 0.84;
      const crownW = isTallSpire ? 14 + rand() * 11 : 16 + rand() * 20;
      const crownH = isTallSpire ? 32 + rand() * 24 : 18 + rand() * 22;
      const baseTop =
        h - (density === 'near' ? 94 : 80) - (isTallSpire ? 44 + rand() * 44 : rand() * 54);

      // Paint clustered painterly foliage dabs (not smooth round cloud balloons!)
      const dabs = isBambooPlume ? 11 : 9;
      for (let l = 0; l < dabs; l += 1) {
        const spread = l / dabs;
        const lx = tx + (rand() - 0.5) * crownW * (isBambooPlume ? 1.7 : 1.45);
        const ly = baseTop + (spread - 0.45) * crownH * 1.15 + (rand() - 0.5) * 10;
        const rx = (isBambooPlume ? 8 : 10) + rand() * (crownW * 0.44);
        const ry = (isTallSpire ? 11 : 8) + rand() * (crownH * 0.34);
        const sunlit = Math.max(
          0,
          Math.min(1, 1 - (ly - (baseTop - crownH * 0.55)) / (crownH * 1.65)),
        );
        const rV = Math.round(72 + sunlit * 145);
        const gV = Math.round(98 + sunlit * 112 + (rand() - 0.5) * 26);
        const bV = Math.round(96 + (1 - sunlit) * 74);

        drawWrapped((dx) => {
          cCtx.fillStyle = `rgb(${rV}, ${gV}, ${bV})`;
          cCtx.beginPath();
          cCtx.ellipse(lx + dx, ly, rx, ry, (rand() - 0.5) * 0.9, 0, Math.PI * 2);
          cCtx.fill();

          mCtx.fillStyle = '#FFFFFF';
          mCtx.beginPath();
          mCtx.ellipse(lx + dx, ly, rx, ry, (rand() - 0.5) * 0.9, 0, Math.PI * 2);
          mCtx.fill();
        });
      }

      // Crisp feathery upper foliage peaks & irregular twigs so treetop contour reads unmistakably as trees
      const peakCount = isBambooPlume ? 10 : 7;
      for (let k = 0; k < peakCount; k += 1) {
        const px = tx + (rand() - 0.5) * crownW * 1.5;
        const py = baseTop - crownH * (0.2 + rand() * 0.55);
        const prx = 4 + rand() * 6.5;
        const pry = 5.5 + rand() * 8.5;
        const rot = (rand() - 0.5) * 1.2;
        drawWrapped((dx) => {
          cCtx.fillStyle = 'rgb(214, 198, 126)';
          cCtx.beginPath();
          cCtx.ellipse(px + dx, py, prx, pry, rot, 0, Math.PI * 2);
          cCtx.fill();

          mCtx.fillStyle = '#FFFFFF';
          mCtx.beginPath();
          mCtx.ellipse(px + dx, py, prx, pry, rot, 0, Math.PI * 2);
          mCtx.fill();
        });
      }
    }

    combineColorAndAlphaMask(colorCanvas, maskCanvas, w, h);
  }

  const tex = new THREE.CanvasTexture(colorCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Low-tier (`qualityTier === 'low'`) hand-painted cozy anime billboard for the Hero Broadleaf Tree.
 * Encodes semantic channels so all 4 periods + 10-min transitions shade trunk & canopy smoothly:
 * - R: sunlit highlight factor (`0..1`)
 * - G: gouache brush luminance (`0..1`)
 * - B: material mask (`0.0 = bark/wood`, `1.0 = leafy canopy`)
 * - A: smooth anti-aliased silhouette
 */
export function createLowTierBroadleafBillboardTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas: colorCanvas, ctx: cCtx } = createOffscreenCanvas(size, size);
  const { canvas: maskCanvas, ctx: mCtx } = createOffscreenCanvas(size, size);

  if (cCtx && mCtx) {
    cCtx.fillStyle = 'rgb(142, 162, 255)';
    cCtx.fillRect(0, 0, size, size);
    mCtx.fillStyle = '#000000';
    mCtx.fillRect(0, 0, size, size);

    const rand = createSeededPrng(88211);

    // 1. Trunk, exposed roots & forked V-branches (`B = 0` -> bark shader path)
    const drawWoodStroke = (
      x0: number,
      y0: number,
      cx1: number,
      cy1: number,
      x1: number,
      y1: number,
      w0: number,
      sunFactor: number,
    ) => {
      const rV = Math.round(90 + sunFactor * 130);
      const gV = Math.round(120 + sunFactor * 85);
      cCtx.strokeStyle = `rgb(${rV}, ${gV}, 12)`;
      cCtx.lineWidth = w0;
      cCtx.lineCap = 'round';
      cCtx.beginPath();
      cCtx.moveTo(x0, y0);
      cCtx.quadraticCurveTo(cx1, cy1, x1, y1);
      cCtx.stroke();

      mCtx.strokeStyle = '#FFFFFF';
      mCtx.lineWidth = w0;
      mCtx.lineCap = 'round';
      mCtx.beginPath();
      mCtx.moveTo(x0, y0);
      mCtx.quadraticCurveTo(cx1, cy1, x1, y1);
      mCtx.stroke();
    };

    // Roots clasping downward
    drawWoodStroke(248, 456, 210, 468, 178, 492, 18, 0.35);
    drawWoodStroke(256, 460, 245, 480, 232, 498, 15, 0.28);
    drawWoodStroke(268, 458, 304, 472, 336, 494, 17, 0.45);
    // Main trunk + curving primary boughs
    drawWoodStroke(256, 470, 248, 385, 256, 305, 34, 0.55);
    drawWoodStroke(254, 330, 208, 286, 158, 245, 19, 0.62);
    drawWoodStroke(258, 318, 312, 272, 354, 232, 18, 0.48);
    drawWoodStroke(254, 310, 248, 255, 242, 198, 16, 0.65);
    drawWoodStroke(196, 275, 168, 232, 132, 202, 11, 0.6);
    drawWoodStroke(318, 264, 344, 224, 378, 194, 11, 0.46);

    // 2. Layered painterly broadleaf sub-crowns (`B = 255` -> foliage shader path)
    const subCrowns: readonly { x: number; y: number; rx: number; ry: number; sun: number }[] = [
      { x: 162, y: 235, rx: 84, ry: 56, sun: 0.52 },
      { x: 342, y: 224, rx: 88, ry: 58, sun: 0.46 },
      { x: 256, y: 245, rx: 95, ry: 52, sun: 0.32 },
      { x: 205, y: 168, rx: 92, ry: 66, sun: 0.78 },
      { x: 306, y: 164, rx: 88, ry: 62, sun: 0.72 },
      { x: 252, y: 118, rx: 96, ry: 64, sun: 0.94 },
    ];

    for (const sc of subCrowns) {
      for (let i = 0; i < 22; i += 1) {
        const a = rand() * Math.PI * 2;
        const rad = Math.sqrt(rand());
        const lx = sc.x + Math.cos(a) * sc.rx * rad;
        const ly = sc.y + Math.sin(a) * sc.ry * rad;
        const localTop = Math.max(0, Math.min(1, 0.5 - (ly - sc.y) / (sc.ry * 1.9)));
        const sun = Math.max(
          0.08,
          Math.min(1, sc.sun * 0.68 + localTop * 0.46 - (lx - 220) * 0.0007),
        );
        const rV = Math.round(62 + sun * 182);
        const gV = Math.round(105 + sun * 126 + (rand() - 0.5) * 20);
        const leafRx = 26 + rand() * 18;
        const leafRy = 16 + rand() * 11;
        const rot = (rand() - 0.5) * 2.2;

        traceBroadleafPath(cCtx, lx, ly, leafRx, leafRy, rot);
        cCtx.fillStyle = `rgb(${rV}, ${gV}, 250)`;
        cCtx.fill();

        traceBroadleafPath(mCtx, lx, ly, leafRx, leafRy, rot);
        mCtx.fillStyle = '#FFFFFF';
        mCtx.fill();
      }
    }

    combineColorAndAlphaMask(colorCanvas, maskCanvas, size, size);
  }

  const tex = new THREE.CanvasTexture(colorCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Low-tier (`qualityTier === 'low'`) hand-painted cozy anime billboard for the Hero Bamboo Grove (`lũy tre`).
 * Uses the same semantic `R/G/B/A` channel layout for 4-period lighting & smooth transitions.
 */
export function createLowTierBambooBillboardTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas: colorCanvas, ctx: cCtx } = createOffscreenCanvas(size, size);
  const { canvas: maskCanvas, ctx: mCtx } = createOffscreenCanvas(size, size);

  if (cCtx && mCtx) {
    cCtx.fillStyle = 'rgb(154, 178, 250)';
    cCtx.fillRect(0, 0, size, size);
    mCtx.fillStyle = '#000000';
    mCtx.fillRect(0, 0, size, size);

    const rand = createSeededPrng(99103);

    // 1. Arching jointed green bamboo culms (`B = 220` -> green foliage/culm shader path, NOT brown wood!)
    const culms: readonly { bx: number; tx: number; ty: number; w: number }[] = [
      { bx: 175, tx: 88, ty: 132, w: 9 },
      { bx: 205, tx: 148, ty: 82, w: 11 },
      { bx: 238, tx: 218, ty: 54, w: 12 },
      { bx: 272, tx: 304, ty: 68, w: 11 },
      { bx: 304, tx: 376, ty: 108, w: 10 },
      { bx: 332, tx: 422, ty: 158, w: 8 },
    ];

    for (const c of culms) {
      const cx1 = (c.bx + c.tx) * 0.5 + (c.tx - c.bx) * 0.22;
      const cy1 = (496 + c.ty) * 0.44;

      cCtx.strokeStyle = 'rgb(148, 178, 228)';
      cCtx.lineWidth = c.w;
      cCtx.lineCap = 'round';
      cCtx.beginPath();
      cCtx.moveTo(c.bx, 496);
      cCtx.quadraticCurveTo(cx1, cy1, c.tx, c.ty);
      cCtx.stroke();

      mCtx.strokeStyle = '#FFFFFF';
      mCtx.lineWidth = c.w;
      mCtx.lineCap = 'round';
      mCtx.beginPath();
      mCtx.moveTo(c.bx, 496);
      mCtx.quadraticCurveTo(cx1, cy1, c.tx, c.ty);
      mCtx.stroke();
    }

    // 2. Layered airy fans of pointed bamboo leaves (`B = 255`)
    for (const c of culms) {
      for (let cluster = 0; cluster < 4; cluster += 1) {
        const frac = 0.42 + cluster * 0.19;
        const inv = 1 - frac;
        const cx1 = (c.bx + c.tx) * 0.5 + (c.tx - c.bx) * 0.12;
        const cy1 = (496 + c.ty) * 0.46;
        const hx = inv * inv * c.bx + 2 * inv * frac * cx1 + frac * frac * c.tx;
        const hy = inv * inv * 496 + 2 * inv * frac * cy1 + frac * frac * c.ty;

        const sun = Math.max(0.18, Math.min(1, 0.25 + frac * 0.72));
        for (let k = 0; k < 10; k += 1) {
          const ang = -Math.PI * 0.95 + (k / 9) * Math.PI * 1.15 + (rand() - 0.5) * 0.24;
          const len = 48 + rand() * 38;
          const halfW = 7.5 + rand() * 3.5;
          const droop = (Math.cos(ang) >= 0 ? 1 : -1) * (8 + rand() * 10);
          const rV = Math.round(74 + sun * 165 + (rand() - 0.5) * 24);
          const gV = Math.round(115 + sun * 116 + (rand() - 0.5) * 20);

          traceBambooLeafPath(cCtx, hx, hy, len, halfW, ang, droop);
          cCtx.fillStyle = `rgb(${Math.max(40, Math.min(255, rV))}, ${Math.max(60, Math.min(255, gV))}, 252)`;
          cCtx.fill();

          traceBambooLeafPath(mCtx, hx, hy, len, halfW, ang, droop);
          mCtx.fillStyle = '#FFFFFF';
          mCtx.fill();
        }
      }
    }

    combineColorAndAlphaMask(colorCanvas, maskCanvas, size, size);
  }

  const tex = new THREE.CanvasTexture(colorCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
