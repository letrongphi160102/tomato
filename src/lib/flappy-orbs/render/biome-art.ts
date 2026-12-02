import type {
  BiomeManifest,
  BiomeScenicDescriptor,
  ScenicArchetype,
} from '@/lib/flappy-orbs/biomes';

export type ObstacleCapPosition = 'top' | 'bottom';

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawPineTree(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  w: number,
  h: number,
  bodyColor: string,
  snowTipColor: string | null,
): void {
  const tiers = 4;
  ctx.fillStyle = '#3a2618';
  ctx.fillRect(cx - w * 0.08, baseY - h * 0.2, w * 0.16, h * 0.2 + 2);

  for (let i = 0; i < tiers; i += 1) {
    const t = i / tiers;
    const tierW = w * (1 - t * 0.62);
    const tierBottom = baseY - h * (0.14 + t * 0.62);
    const tierTop = tierBottom - h * 0.34;

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(cx, tierTop);
    ctx.lineTo(cx - tierW * 0.5, tierBottom);
    ctx.lineTo(cx + tierW * 0.5, tierBottom);
    ctx.closePath();
    ctx.fill();

    if (snowTipColor) {
      ctx.fillStyle = snowTipColor;
      ctx.beginPath();
      ctx.moveTo(cx, tierTop);
      ctx.lineTo(cx - tierW * 0.24, tierTop + (tierBottom - tierTop) * 0.42);
      ctx.quadraticCurveTo(
        cx,
        tierTop + (tierBottom - tierTop) * 0.52,
        cx + tierW * 0.24,
        tierTop + (tierBottom - tierTop) * 0.42,
      );
      ctx.closePath();
      ctx.fill();
    }
  }
}

function fillCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function fillTopSemiCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
}

function drawBlossomCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  highlightColor?: string,
): void {
  ctx.fillStyle = color;
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2 - Math.PI * 0.5;
    ctx.beginPath();
    ctx.arc(
      cx + Math.cos(angle) * radius * 0.55,
      cy + Math.sin(angle) * radius * 0.55,
      radius * 0.56,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.fillStyle = highlightColor ?? '#fef08a';
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Pure 2D Canvas scenic piece painter shared by WebGL texture baking and map preview thumbnails.
 * Every grounded archetype anchors firmly to `y = h + 2` so objects never hover above the ground line.
 */
export function drawScenicPiece(
  ctx: CanvasRenderingContext2D,
  piece: BiomeScenicDescriptor,
  biome: BiomeManifest,
): void {
  const w = piece.width;
  const h = piece.height;
  const groundY = h + 2;
  const baseColor = piece.layer === 'far' ? biome.farSilhouetteHex : biome.midSilhouetteHex;
  const accent = biome.accentDetailHex;
  const archetype: ScenicArchetype = piece.archetype;
  const v = piece.variant;

  ctx.save();

  switch (archetype) {
    case 'city_tower': {
      const buildingCount = 2 + (v % 2);
      for (let i = 0; i < buildingCount; i += 1) {
        const bw = (w / buildingCount) * (0.78 + ((i + v) % 3) * 0.08);
        const bh = h * (0.58 + ((i * 7 + v * 3) % 5) / 12);
        const bx = (w / buildingCount) * i + 4;
        const by = h - bh;

        const grad = ctx.createLinearGradient(bx, by, bx + bw, groundY);
        grad.addColorStop(0, baseColor);
        grad.addColorStop(1, '#0d1526');
        ctx.fillStyle = grad;
        ctx.fillRect(bx, by, bw, bh + 2);

        ctx.fillStyle = baseColor;
        ctx.fillRect(bx + bw * 0.22, by - 12, bw * 0.56, 12);
        if ((i + v) % 2 === 0) {
          ctx.fillRect(bx + bw * 0.47, by - 32, 3, 20);
        }

        ctx.fillStyle = accent;
        const cols = Math.max(2, Math.floor((bw - 12) / 11));
        const rows = Math.max(3, Math.floor((bh - 20) / 14));
        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < cols; c += 1) {
            if ((r * 13 + c * 7 + v * 5 + i * 3) % 11 < 5) {
              ctx.globalAlpha = piece.layer === 'far' ? 0.35 : 0.72;
              ctx.fillRect(bx + 7 + c * 11, by + 10 + r * 14, 5, 7);
            }
          }
        }
        ctx.globalAlpha = 1;
      }
      break;
    }

    case 'city_bridge': {
      ctx.fillStyle = baseColor;
      ctx.fillRect(0, h - 26, w, 12);
      ctx.fillRect(w * 0.22, h - 130, 14, 132);
      ctx.fillRect(w * 0.72, h - 130, 14, 132);
      // Grounded stone abutments under deck
      ctx.fillRect(0, h - 18, 22, 20);
      ctx.fillRect(w - 22, h - 18, 22, 20);
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, h - 30);
      ctx.quadraticCurveTo(w * 0.12, h - 70, w * 0.22 + 7, h - 126);
      ctx.quadraticCurveTo(w * 0.48, h - 42, w * 0.72 + 7, h - 126);
      ctx.quadraticCurveTo(w * 0.88, h - 70, w, h - 30);
      ctx.stroke();

      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.5;
      for (let x = 16; x < w - 12; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x, h - 26);
        ctx.lineTo(x, h - 68);
        ctx.stroke();
      }
      break;
    }

    case 'city_billboard': {
      ctx.fillStyle = baseColor;
      ctx.fillRect(14, h * 0.28, w - 28, h * 0.72 + 2);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(24, h * 0.12, w - 48, 34);
      ctx.strokeStyle = v % 2 === 0 ? '#38bdf8' : '#f472b6';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(26, h * 0.12 + 2, w - 52, 30);
      ctx.fillStyle = v % 2 === 0 ? '#38bdf8' : '#f472b6';
      ctx.globalAlpha = 0.75;
      ctx.fillRect(36, h * 0.12 + 11, (w - 72) * 0.7, 5);
      ctx.fillRect(36, h * 0.12 + 20, (w - 72) * 0.45, 4);
      break;
    }

    case 'city_watertower': {
      ctx.fillStyle = baseColor;
      ctx.fillRect(18, h * 0.44, w - 36, h * 0.56 + 2);
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.36, h * 0.44);
      ctx.lineTo(w * 0.42, h * 0.26);
      ctx.moveTo(w * 0.64, h * 0.44);
      ctx.lineTo(w * 0.58, h * 0.26);
      ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.fillRect(w * 0.34, h * 0.14, w * 0.32, h * 0.14);
      ctx.beginPath();
      ctx.moveTo(w * 0.31, h * 0.14);
      ctx.lineTo(w * 0.5, h * 0.05);
      ctx.lineTo(w * 0.69, h * 0.14);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'ocean_island': {
      // Layered tropical volcanic island anchored smoothly into sea surf at y = h
      const ridgeGrad = ctx.createLinearGradient(0, h * 0.18, 0, groundY);
      ridgeGrad.addColorStop(0, piece.layer === 'far' ? '#2c6f8f' : '#1b536e');
      ridgeGrad.addColorStop(0.65, piece.layer === 'far' ? '#1c4d69' : '#123a52');
      ridgeGrad.addColorStop(1, '#0b2c40');
      ctx.fillStyle = ridgeGrad;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.bezierCurveTo(
        w * 0.18,
        h * (0.34 + (v % 2) * 0.08),
        w * 0.38,
        h * 0.18,
        w * 0.52,
        h * 0.36,
      );
      ctx.bezierCurveTo(w * 0.68, h * 0.24, w * 0.85, h * 0.42, w, groundY);
      ctx.closePath();
      ctx.fill();

      // Sunlit tropical greenery along upper crest
      ctx.fillStyle =
        piece.layer === 'far' ? 'rgba(45, 134, 128, 0.55)' : 'rgba(22, 128, 92, 0.72)';
      ctx.beginPath();
      ctx.moveTo(w * 0.12, h * 0.72);
      ctx.quadraticCurveTo(w * 0.36, h * 0.2, w * 0.55, h * 0.42);
      ctx.quadraticCurveTo(w * 0.74, h * 0.28, w * 0.88, h * 0.72);
      ctx.quadraticCurveTo(w * 0.52, h * 0.64, w * 0.12, h * 0.72);
      ctx.closePath();
      ctx.fill();

      // Sunlit rock flank highlight
      ctx.fillStyle = 'rgba(186, 230, 253, 0.14)';
      ctx.beginPath();
      ctx.moveTo(w * 0.36, h * 0.26);
      ctx.lineTo(w * 0.52, h * 0.38);
      ctx.lineTo(w * 0.44, h * 0.9);
      ctx.lineTo(w * 0.2, h * 0.9);
      ctx.closePath();
      ctx.fill();

      // Sandy cove strip + white foaming surf collar anchored right at waterline
      ctx.fillStyle =
        piece.layer === 'far' ? 'rgba(226, 214, 182, 0.45)' : 'rgba(253, 230, 138, 0.58)';
      ctx.beginPath();
      ctx.ellipse(w * 0.52, h - 5, w * 0.34, 6, 0, Math.PI, 0);
      ctx.fill();

      ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h - 1, w * 0.46, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'ocean_seastack': {
      // Sculpted weathered basalt sea arch / coastal monolith grounded into foaming waves
      const rockGrad = ctx.createLinearGradient(w * 0.12, h * 0.1, w * 0.88, groundY);
      rockGrad.addColorStop(0, '#36586e');
      rockGrad.addColorStop(0.55, baseColor);
      rockGrad.addColorStop(1, '#0b2538');
      ctx.fillStyle = rockGrad;

      ctx.beginPath();
      ctx.moveTo(w * 0.08, groundY);
      ctx.lineTo(w * 0.18, h * 0.44);
      ctx.lineTo(w * 0.32, h * 0.16);
      ctx.lineTo(w * 0.52, h * 0.1);
      ctx.lineTo(w * 0.74, h * 0.26);
      ctx.lineTo(w * 0.92, groundY);
      ctx.closePath();
      ctx.fill();

      // Carved natural coastal sea-arch cutout on variant 1
      if (v % 2 === 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.arc(w * 0.52, h * 0.86, w * 0.16, Math.PI, 0);
        ctx.lineTo(w * 0.68, groundY);
        ctx.lineTo(w * 0.36, groundY);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Stratified sunlit cliff facets
      ctx.fillStyle = 'rgba(186, 230, 253, 0.18)';
      ctx.beginPath();
      ctx.moveTo(w * 0.32, h * 0.16);
      ctx.lineTo(w * 0.52, h * 0.1);
      ctx.lineTo(w * 0.48, h * 0.66);
      ctx.lineTo(w * 0.24, h * 0.62);
      ctx.closePath();
      ctx.fill();

      // Sea-moss cap on summit
      ctx.fillStyle = 'rgba(34, 139, 98, 0.72)';
      ctx.beginPath();
      ctx.ellipse(w * 0.48, h * 0.14, w * 0.14, 7, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Breaking white sea-foam waves at waterline
      ctx.fillStyle = 'rgba(240, 249, 255, 0.82)';
      ctx.beginPath();
      ctx.ellipse(w * 0.24, h - 1, w * 0.18, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(w * 0.76, h - 1, w * 0.18, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'ocean_lighthouse': {
      // Rocky promontory headland firmly grounded at waterline
      const rockGrad = ctx.createLinearGradient(0, h * 0.56, 0, groundY);
      rockGrad.addColorStop(0, '#3b586b');
      rockGrad.addColorStop(1, '#10283a');
      ctx.fillStyle = rockGrad;
      ctx.beginPath();
      ctx.moveTo(2, groundY);
      ctx.quadraticCurveTo(w * 0.18, h * 0.62, w * 0.48, h * 0.6);
      ctx.quadraticCurveTo(w * 0.84, h * 0.62, w - 2, groundY);
      ctx.closePath();
      ctx.fill();

      // Coastal grass crown on headland
      ctx.fillStyle = '#1f6f54';
      ctx.beginPath();
      ctx.ellipse(w * 0.48, h * 0.64, w * 0.32, 8, 0, Math.PI, 0);
      ctx.fill();

      // Small keeper's cottage nestled beside tower
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(w * 0.6, h * 0.56, w * 0.22, h * 0.14);
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.moveTo(w * 0.57, h * 0.57);
      ctx.lineTo(w * 0.71, h * 0.49);
      ctx.lineTo(w * 0.85, h * 0.57);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(w * 0.68, h * 0.61, 6, 7);

      // Tapered lighthouse masonry tower with cylindrical shading
      const towerGrad = ctx.createLinearGradient(w * 0.36, 0, w * 0.6, 0);
      towerGrad.addColorStop(0, '#cbd5e1');
      towerGrad.addColorStop(0.35, '#ffffff');
      towerGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = towerGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.36, h * 0.66);
      ctx.lineTo(w * 0.41, h * 0.2);
      ctx.lineTo(w * 0.55, h * 0.2);
      ctx.lineTo(w * 0.6, h * 0.66);
      ctx.closePath();
      ctx.fill();

      // Crisp maritime crimson bands
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(w * 0.398, h * 0.31);
      ctx.lineTo(w * 0.562, h * 0.31);
      ctx.lineTo(w * 0.572, h * 0.4);
      ctx.lineTo(w * 0.388, h * 0.4);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(w * 0.378, h * 0.49);
      ctx.lineTo(w * 0.582, h * 0.49);
      ctx.lineTo(w * 0.592, h * 0.58);
      ctx.lineTo(w * 0.368, h * 0.58);
      ctx.closePath();
      ctx.fill();

      // Gallery deck, iron lantern room & red cupola
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(w * 0.37, h * 0.19, w * 0.22, 4);
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(w * 0.42, h * 0.12, w * 0.12, h * 0.07);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(w * 0.42, h * 0.12, w * 0.12, h * 0.07);
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.moveTo(w * 0.4, h * 0.12);
      ctx.quadraticCurveTo(w * 0.48, h * 0.05, w * 0.56, h * 0.12);
      ctx.closePath();
      ctx.fill();

      // Sweeping golden light beams + halo
      const beamGrad = ctx.createLinearGradient(w * 0.48, h * 0.15, w, h * 0.06);
      beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
      beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.52, h * 0.14);
      ctx.lineTo(w, h * 0.02);
      ctx.lineTo(w, h * 0.24);
      ctx.lineTo(w * 0.52, h * 0.17);
      ctx.closePath();
      ctx.fill();

      const beacon = ctx.createRadialGradient(w * 0.48, h * 0.15, 2, w * 0.48, h * 0.15, 24);
      beacon.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
      beacon.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = beacon;
      ctx.beginPath();
      ctx.arc(w * 0.48, h * 0.15, 24, 0, Math.PI * 2);
      ctx.fill();

      // Surf spray along base of promontory at y = h
      ctx.fillStyle = 'rgba(240, 249, 255, 0.84)';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h - 1, w * 0.47, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'ocean_sailboat': {
      // Realistic sailboat sitting right IN the sea waterline (y = h, zero hovering!)
      const waterlineY = h;
      const deckY = h * 0.84;

      // Mast & boom
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(w * 0.48, deckY);
      ctx.lineTo(w * 0.48, h * 0.12);
      ctx.moveTo(w * 0.48, h * 0.77);
      ctx.lineTo(w * 0.82, h * 0.77);
      ctx.stroke();

      // Rigging stays
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w * 0.48, h * 0.14);
      ctx.lineTo(w * 0.14, deckY);
      ctx.moveTo(w * 0.48, h * 0.14);
      ctx.lineTo(w * 0.85, deckY);
      ctx.stroke();

      // Billowing sunlit mainsail
      const mainSailGrad = ctx.createLinearGradient(w * 0.48, h * 0.16, w * 0.84, h * 0.76);
      mainSailGrad.addColorStop(0, '#ffffff');
      mainSailGrad.addColorStop(0.65, '#f1f5f9');
      mainSailGrad.addColorStop(1, '#cbd5e1');
      ctx.fillStyle = mainSailGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.15);
      ctx.quadraticCurveTo(w * 0.76, h * 0.44, w * 0.83, h * 0.76);
      ctx.quadraticCurveTo(w * 0.65, h * 0.73, w * 0.5, h * 0.76);
      ctx.closePath();
      ctx.fill();

      // Foresail / jib
      const jibGrad = ctx.createLinearGradient(w * 0.18, h * 0.28, w * 0.46, h * 0.77);
      jibGrad.addColorStop(0, '#f8fafc');
      jibGrad.addColorStop(1, '#cbd5e1');
      ctx.fillStyle = jibGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.46, h * 0.24);
      ctx.quadraticCurveTo(w * 0.28, h * 0.5, w * 0.17, h * 0.78);
      ctx.quadraticCurveTo(w * 0.34, h * 0.74, w * 0.46, h * 0.77);
      ctx.closePath();
      ctx.fill();

      // Masthead pennant
      ctx.fillStyle = v % 2 === 0 ? '#ef4444' : '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(w * 0.48, h * 0.12);
      ctx.lineTo(w * 0.35, h * 0.15);
      ctx.lineTo(w * 0.48, h * 0.18);
      ctx.closePath();
      ctx.fill();

      // Cabin roof
      ctx.fillStyle = '#e2e8f0';
      drawRoundedRect(ctx, w * 0.34, deckY - 7, w * 0.32, 8, 3);
      ctx.fill();

      // Curved yacht hull anchored flush down into the waterline
      const hullGrad = ctx.createLinearGradient(0, deckY, 0, waterlineY + 2);
      hullGrad.addColorStop(0, v % 2 === 0 ? '#f8fafc' : '#1e3a5f');
      hullGrad.addColorStop(0.55, v % 2 === 0 ? '#1e3a5f' : '#0f2942');
      hullGrad.addColorStop(1, '#091f33');
      ctx.fillStyle = hullGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.11, deckY);
      ctx.quadraticCurveTo(w * 0.5, deckY + 4, w * 0.89, deckY - 1);
      ctx.lineTo(w * 0.81, waterlineY + 2);
      ctx.lineTo(w * 0.21, waterlineY + 2);
      ctx.closePath();
      ctx.fill();

      // Accent waterline stripe
      ctx.fillStyle = v % 2 === 0 ? '#ef4444' : '#38bdf8';
      ctx.fillRect(w * 0.18, deckY + 5, w * 0.65, 2.5);

      // Foaming bow wake sitting cleanly at y = h
      ctx.fillStyle = 'rgba(240, 249, 255, 0.85)';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, waterlineY - 0.5, w * 0.41, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'beach_palm': {
      const lean = v % 2 === 0 ? 18 : -16;
      ctx.strokeStyle = '#6b4226';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.5, groundY);
      ctx.quadraticCurveTo(w * 0.5 + lean * 0.6, h * 0.55, w * 0.5 + lean, h * 0.24);
      ctx.stroke();

      const topX = w * 0.5 + lean;
      const topY = h * 0.24;
      ctx.fillStyle = '#15803d';
      const angles = [-2.5, -1.9, -1.2, -0.5, 0.2, 0.8];
      for (const a of angles) {
        ctx.save();
        ctx.translate(topX, topY);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(26, -12, 52, 6);
        ctx.quadraticCurveTo(24, 4, 0, 0);
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    case 'beach_cabana': {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(w * 0.24, h * 0.45, 7, h * 0.55 + 2);
      ctx.fillRect(w * 0.72, h * 0.45, 7, h * 0.55 + 2);
      // Grounded wooden platform deck anchored solidly at y = h
      ctx.fillStyle = '#92400e';
      ctx.fillRect(w * 0.18, h * 0.9, w * 0.64, h * 0.1 + 2);
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.moveTo(w * 0.1, h * 0.48);
      ctx.lineTo(w * 0.5, h * 0.18);
      ctx.lineTo(w * 0.9, h * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.globalAlpha = 0.45;
      ctx.fillRect(w * 0.26, h * 0.62, w * 0.48, h * 0.29);
      break;
    }

    case 'beach_cliff':
    case 'beach_dune': {
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.bezierCurveTo(w * 0.25, h * 0.25, w * 0.65, h * 0.3, w, groundY);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'forest_redwood': {
      const trunkW = 24 + (v % 2) * 8;
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(w * 0.5 - trunkW * 0.5, h * 0.35, trunkW, h * 0.65 + 2);
      // Flared grounded root buttresses & mossy fern mound at y = h
      ctx.beginPath();
      ctx.moveTo(w * 0.5 - trunkW * 0.9, groundY);
      ctx.quadraticCurveTo(w * 0.5 - trunkW * 0.4, h * 0.86, w * 0.5 + trunkW * 0.4, h * 0.86);
      ctx.quadraticCurveTo(w * 0.5 + trunkW * 0.9, groundY, w * 0.5 + trunkW * 0.95, groundY);
      ctx.closePath();
      ctx.fill();
      drawPineTree(ctx, w * 0.5, h * 0.88, w * 0.88, h * 0.88, baseColor, null);
      break;
    }

    case 'forest_pine_ridge': {
      const count = 4;
      for (let i = 0; i < count; i += 1) {
        const px = (w / count) * (i + 0.5);
        const ph = h * (0.68 + ((i + v) % 3) * 0.12);
        drawPineTree(ctx, px, groundY, w * 0.42, ph, baseColor, null);
      }
      break;
    }

    case 'forest_cabin': {
      ctx.fillStyle = '#4a2e1b';
      ctx.fillRect(w * 0.22, h * 0.48, w * 0.56, h * 0.52 + 2);
      ctx.fillStyle = '#2b1b10';
      ctx.beginPath();
      ctx.moveTo(w * 0.12, h * 0.5);
      ctx.lineTo(w * 0.5, h * 0.22);
      ctx.lineTo(w * 0.88, h * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(w * 0.38, h * 0.64, 16, 16);
      ctx.fillRect(w * 0.58, h * 0.64, 14, 14);
      break;
    }

    case 'forest_waterfall': {
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w * 0.18, h * 0.2);
      ctx.lineTo(w * 0.82, h * 0.18);
      ctx.lineTo(w, groundY);
      ctx.closePath();
      ctx.fill();
      const waterGrad = ctx.createLinearGradient(0, h * 0.22, 0, groundY);
      waterGrad.addColorStop(0, 'rgba(186, 230, 253, 0.85)');
      waterGrad.addColorStop(1, 'rgba(56, 189, 248, 0.55)');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(w * 0.42, h * 0.22, w * 0.16, h * 0.78 + 2);
      break;
    }

    case 'mountain_peak':
    case 'snow_peak': {
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w * 0.46, h * 0.08);
      ctx.lineTo(w, groundY);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = archetype === 'snow_peak' ? '#f8fafc' : 'rgba(241, 245, 249, 0.86)';
      ctx.beginPath();
      ctx.moveTo(w * 0.46, h * 0.08);
      ctx.lineTo(w * 0.32, h * 0.38);
      ctx.lineTo(w * 0.44, h * 0.32);
      ctx.lineTo(w * 0.54, h * 0.42);
      ctx.lineTo(w * 0.62, h * 0.35);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'mountain_ridge': {
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w * 0.28, h * 0.32);
      ctx.lineTo(w * 0.52, h * 0.48);
      ctx.lineTo(w * 0.78, h * 0.22);
      ctx.lineTo(w, groundY);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'mountain_tower': {
      ctx.fillStyle = baseColor;
      ctx.fillRect(w * 0.34, h * 0.24, w * 0.32, h * 0.76 + 2);
      ctx.fillRect(w * 0.26, h * 0.2, w * 0.48, 12);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(w * 0.44, h * 0.34, w * 0.12, 14);
      break;
    }

    case 'mountain_pine':
    case 'snow_pine': {
      const snowCap = archetype === 'snow_pine' ? '#f8fafc' : '#e2e8f0';
      drawPineTree(ctx, w * 0.35, groundY, w * 0.56, h * 0.9, baseColor, snowCap);
      drawPineTree(ctx, w * 0.7, groundY, w * 0.48, h * 0.74, baseColor, snowCap);
      break;
    }

    case 'desert_dune': {
      const grad = ctx.createLinearGradient(0, h * 0.2, 0, groundY);
      grad.addColorStop(0, baseColor);
      grad.addColorStop(1, '#5c280e');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.bezierCurveTo(w * 0.32, h * 0.15, w * 0.65, h * 0.3, w, groundY);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'desert_mesa': {
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w * 0.18, h * 0.28);
      ctx.lineTo(w * 0.8, h * 0.28);
      ctx.lineTo(w, groundY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 215, 170, 0.22)';
      ctx.fillRect(w * 0.18, h * 0.28, w * 0.62, 10);
      break;
    }

    case 'desert_pyramid': {
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.moveTo(10, groundY);
      ctx.lineTo(w * 0.5, h * 0.15);
      ctx.lineTo(w - 10, groundY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.15);
      ctx.lineTo(w * 0.5, groundY);
      ctx.lineTo(w - 10, groundY);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'desert_cactus': {
      ctx.fillStyle = '#2d5a34';
      drawRoundedRect(ctx, w * 0.44, h * 0.16, 16, h * 0.84 + 2, 8);
      ctx.fill();
      drawRoundedRect(ctx, w * 0.2, h * 0.38, 12, h * 0.24, 6);
      ctx.fill();
      drawRoundedRect(ctx, w * 0.2, h * 0.54, w * 0.28, 11, 5);
      ctx.fill();
      drawRoundedRect(ctx, w * 0.68, h * 0.32, 12, h * 0.26, 6);
      ctx.fill();
      drawRoundedRect(ctx, w * 0.52, h * 0.5, w * 0.26, 11, 5);
      ctx.fill();
      break;
    }

    case 'snow_chalet':
    case 'christmas_house': {
      ctx.fillStyle = archetype === 'christmas_house' ? '#7c2d12' : '#573b27';
      ctx.fillRect(w * 0.18, h * 0.46, w * 0.64, h * 0.54 + 2);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(w * 0.08, h * 0.5);
      ctx.lineTo(w * 0.5, h * 0.16);
      ctx.lineTo(w * 0.92, h * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(w * 0.3, h * 0.6, 18, 18);
      ctx.fillRect(w * 0.56, h * 0.6, 18, 18);
      break;
    }

    case 'snow_spire': {
      ctx.fillStyle = '#7dd3fc';
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.moveTo(w * 0.22, groundY);
      ctx.lineTo(w * 0.5, h * 0.08);
      ctx.lineTo(w * 0.78, groundY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.08);
      ctx.lineTo(w * 0.5, groundY);
      ctx.lineTo(w * 0.78, groundY);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'country_hill':
    case 'meadow_hill':
    case 'meadow_brook': {
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.quadraticCurveTo(w * 0.5, h * 0.14, w, groundY);
      ctx.closePath();
      ctx.fill();
      if (archetype === 'meadow_brook') {
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 6;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(w * 0.25, groundY);
        ctx.quadraticCurveTo(w * 0.5, h * 0.66, w * 0.72, groundY);
        ctx.stroke();
      }
      break;
    }

    case 'country_windmill': {
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.moveTo(w * 0.34, groundY);
      ctx.lineTo(w * 0.42, h * 0.28);
      ctx.lineTo(w * 0.58, h * 0.28);
      ctx.lineTo(w * 0.66, groundY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 4;
      const cx = w * 0.5;
      const cy = h * 0.34;
      for (const a of [0.4, 1.97, 3.54, 5.11]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * 52, cy + Math.sin(a) * 52);
        ctx.stroke();
      }
      break;
    }

    case 'country_barn': {
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(w * 0.18, h * 0.48, w * 0.64, h * 0.52 + 2);
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.moveTo(w * 0.12, h * 0.5);
      ctx.lineTo(w * 0.32, h * 0.24);
      ctx.lineTo(w * 0.5, h * 0.16);
      ctx.lineTo(w * 0.68, h * 0.24);
      ctx.lineTo(w * 0.88, h * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(w * 0.4, h * 0.66, w * 0.2, h * 0.34);
      break;
    }

    case 'country_cottage': {
      ctx.fillStyle = '#d6d3d1';
      ctx.fillRect(w * 0.22, h * 0.5, w * 0.56, h * 0.5 + 2);
      ctx.fillStyle = '#9a3412';
      ctx.beginPath();
      ctx.moveTo(w * 0.14, h * 0.52);
      ctx.lineTo(w * 0.5, h * 0.22);
      ctx.lineTo(w * 0.86, h * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(w * 0.36, h * 0.66, 15, 16);
      break;
    }

    case 'meadow_oak': {
      ctx.fillStyle = '#5c3a21';
      ctx.fillRect(w * 0.45, h * 0.52, 16, h * 0.48 + 2);
      ctx.fillStyle = baseColor;
      fillCircle(ctx, w * 0.5, h * 0.38, w * 0.28);
      fillCircle(ctx, w * 0.34, h * 0.46, w * 0.2);
      fillCircle(ctx, w * 0.66, h * 0.46, w * 0.2);
      break;
    }

    case 'meadow_fence': {
      ctx.fillStyle = '#f8fafc';
      ctx.globalAlpha = 0.86;
      for (let x = 14; x < w - 10; x += 28) {
        ctx.fillRect(x, h * 0.45, 7, h * 0.55 + 2);
      }
      ctx.fillRect(10, h * 0.58, w - 20, 6);
      ctx.fillRect(10, h * 0.78, w - 20, 6);
      break;
    }

    case 'flower_terrace': {
      // Sunlit botanical rolling hill grounded smoothly across y = h with layered floral ribbons
      const hillGrad = ctx.createLinearGradient(0, h * 0.16, 0, groundY);
      hillGrad.addColorStop(0, piece.layer === 'far' ? '#6db88c' : '#3d8f61');
      hillGrad.addColorStop(0.55, piece.layer === 'far' ? '#49936d' : '#266d48');
      hillGrad.addColorStop(1, '#184b32');
      ctx.fillStyle = hillGrad;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.bezierCurveTo(w * 0.24, h * 0.18, w * 0.76, h * 0.16, w, groundY);
      ctx.closePath();
      ctx.fill();

      // Clip floral ribbons cleanly to the hill silhouette so zero flowers ever hover outside!
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.bezierCurveTo(w * 0.24, h * 0.18, w * 0.76, h * 0.16, w, groundY);
      ctx.closePath();
      ctx.clip();

      const bandPalettes: readonly (readonly [string, string])[] = [
        ['#f472b6', '#fbcfe8'],
        ['#c084fc', '#e9d5ff'],
        ['#facc15', '#fef08a'],
        ['#fb7185', '#ffe4e6'],
      ];
      for (let band = 0; band < 4; band += 1) {
        const yBase = h * (0.42 + band * 0.15);
        const [petals, hi] = bandPalettes[(band + v) % bandPalettes.length]!;
        ctx.strokeStyle = petals;
        ctx.globalAlpha = piece.layer === 'far' ? 0.55 : 0.72;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(0, yBase + 16);
        ctx.quadraticCurveTo(w * 0.5, yBase - 14, w, yBase + 18);
        ctx.stroke();

        ctx.globalAlpha = piece.layer === 'far' ? 0.72 : 0.95;
        for (let i = 0; i < 14; i += 1) {
          const t = (i + 0.5) / 14;
          const fx = t * w;
          const fy = yBase + Math.sin(t * Math.PI) * -12 + ((i * 11 + v * 5) % 9) - 2;
          // Stem anchored down into hill foliage
          ctx.strokeStyle = '#15803d';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(fx, fy + 2);
          ctx.lineTo(fx, fy + 9);
          ctx.stroke();
          drawBlossomCluster(ctx, fx, fy, piece.layer === 'far' ? 3.2 : 4.2, petals, hi);
        }
      }
      ctx.restore();
      break;
    }

    case 'flower_sakura': {
      // Realistic cherry-blossom tree grounded with flared roots & blooming grass tufts at y = h
      const trunkGrad = ctx.createLinearGradient(w * 0.42, h * 0.45, w * 0.58, groundY);
      trunkGrad.addColorStop(0, '#6b422d');
      trunkGrad.addColorStop(1, '#3d2215');
      ctx.fillStyle = trunkGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.36, groundY);
      ctx.quadraticCurveTo(w * 0.45, h * 0.84, w * 0.45, h * 0.48);
      ctx.lineTo(w * 0.55, h * 0.48);
      ctx.quadraticCurveTo(w * 0.56, h * 0.84, w * 0.65, groundY);
      ctx.closePath();
      ctx.fill();

      // Organic spreading boughs reaching into canopy
      ctx.strokeStyle = '#53301f';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.48, h * 0.56);
      ctx.quadraticCurveTo(w * 0.36, h * 0.48, w * 0.28, h * 0.4);
      ctx.moveTo(w * 0.52, h * 0.54);
      ctx.quadraticCurveTo(w * 0.64, h * 0.46, w * 0.72, h * 0.38);
      ctx.stroke();

      // Deep rose shadow foliage layer
      ctx.fillStyle = '#db2777';
      fillCircle(ctx, w * 0.5, h * 0.38, w * 0.27);
      fillCircle(ctx, w * 0.29, h * 0.46, w * 0.2);
      fillCircle(ctx, w * 0.71, h * 0.45, w * 0.2);

      // Mid-tone sakura pink blossom puffs
      ctx.fillStyle = '#f472b6';
      fillCircle(ctx, w * 0.49, h * 0.33, w * 0.26);
      fillCircle(ctx, w * 0.28, h * 0.42, w * 0.19);
      fillCircle(ctx, w * 0.71, h * 0.41, w * 0.19);
      fillCircle(ctx, w * 0.42, h * 0.24, w * 0.17);
      fillCircle(ctx, w * 0.6, h * 0.26, w * 0.16);

      // Sunlit pastel ivory-pink crown highlights
      ctx.fillStyle = '#fbcfe8';
      fillCircle(ctx, w * 0.44, h * 0.23, w * 0.13);
      fillCircle(ctx, w * 0.27, h * 0.38, w * 0.11);
      fillCircle(ctx, w * 0.65, h * 0.34, w * 0.12);

      ctx.fillStyle = '#fff1f2';
      for (let i = 0; i < 9; i += 1) {
        const px = w * (0.24 + ((i * 19 + v * 7) % 52) / 100);
        const py = h * (0.2 + ((i * 13) % 24) / 100);
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Grounded meadow grass & wildflower bush hugging the roots at y = h
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, groundY - 2, w * 0.26, 12, 0, Math.PI, 0);
      ctx.fill();
      drawBlossomCluster(ctx, w * 0.38, h - 6, 4, '#f472b6', '#fef08a');
      drawBlossomCluster(ctx, w * 0.61, h - 7, 4, '#facc15', '#ffffff');
      break;
    }

    case 'flower_gazebo': {
      // Refined Victorian garden pavilion anchored on a solid stepped stone terrace at y = h
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(w * 0.14, h * 0.9, w * 0.72, h * 0.1 + 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(w * 0.19, h * 0.85, w * 0.62, h * 0.06);

      // Pavilion columns
      ctx.fillStyle = '#f8fafc';
      const cols = [0.23, 0.4, 0.6, 0.77];
      for (const c of cols) {
        ctx.fillRect(w * c - 3, h * 0.43, 6, h * 0.44);
        ctx.fillRect(w * c - 5, h * 0.43, 10, 4);
      }

      // Delicate balustrade railing
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.strokeRect(w * 0.23, h * 0.71, w * 0.17, h * 0.14);
      ctx.strokeRect(w * 0.6, h * 0.71, w * 0.17, h * 0.14);

      // Scalloped rose-copper dome cupola roof + spire finial
      const roofGrad = ctx.createLinearGradient(w * 0.12, h * 0.14, w * 0.88, h * 0.44);
      roofGrad.addColorStop(0, '#f472b6');
      roofGrad.addColorStop(0.5, '#db2777');
      roofGrad.addColorStop(1, '#9d174d');
      ctx.fillStyle = roofGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.12, h * 0.44);
      ctx.quadraticCurveTo(w * 0.5, h * 0.08, w * 0.88, h * 0.44);
      ctx.closePath();
      ctx.fill();

      // White eaves trim + finial
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(w * 0.14, h * 0.42, w * 0.72, 5);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(w * 0.49, h * 0.12, 3, 14);
      ctx.beginPath();
      ctx.arc(w * 0.505, h * 0.11, 4, 0, Math.PI * 2);
      ctx.fill();

      // Grounded flowering shrubs flanking pavilion base at y = h
      ctx.fillStyle = '#166534';
      fillTopSemiCircle(ctx, w * 0.17, h - 2, 16);
      fillTopSemiCircle(ctx, w * 0.83, h - 2, 16);
      drawBlossomCluster(ctx, w * 0.16, h - 10, 4.2, '#fb7185', '#fef08a');
      drawBlossomCluster(ctx, w * 0.84, h - 10, 4.2, '#c084fc', '#ffffff');
      drawBlossomCluster(ctx, w * 0.5, h * 0.47, 4.5, '#f472b6', '#fef08a');
      break;
    }

    case 'flower_arch': {
      // Grounded ornate botanical pergola arch firmly rooted in stone plinths & rosebeds at y = h!
      const archCenterX = w * 0.5;
      const archSpringY = h * 0.48;
      const archRadius = w * 0.31;
      const leftColX = archCenterX - archRadius;
      const rightColX = archCenterX + archRadius;

      // Twin vertical lattice columns extending solidly down into stone plinths at y = h
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(leftColX - 6, archSpringY, 12, groundY - archSpringY);
      ctx.fillRect(rightColX - 6, archSpringY, 12, groundY - archSpringY);

      // Subtle ivory lattice criss-cross inside columns
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      for (let y = archSpringY + 6; y < h - 16; y += 14) {
        ctx.beginPath();
        ctx.moveTo(leftColX - 5, y);
        ctx.lineTo(leftColX + 5, y + 10);
        ctx.moveTo(rightColX - 5, y);
        ctx.lineTo(rightColX + 5, y + 10);
        ctx.stroke();
      }

      // Stone plinth footings firmly on ground
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(leftColX - 10, h - 14, 20, 16);
      ctx.fillRect(rightColX - 10, h - 14, 20, 16);

      // Overhead ivory arch frame
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(archCenterX, archSpringY, archRadius, Math.PI, 0);
      ctx.stroke();

      // Lush green climbing vines wrapping columns and arch
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(archCenterX, archSpringY, archRadius + 2, Math.PI, 0);
      ctx.stroke();

      // Blooming roses & wisteria draped along the entire arch + columns
      const archColors = ['#f472b6', '#fb7185', '#c084fc', '#fde047'];
      for (let i = 0; i <= 10; i += 1) {
        const a = Math.PI + (i / 10) * Math.PI;
        const bx = archCenterX + Math.cos(a) * archRadius;
        const by = archSpringY + Math.sin(a) * archRadius;
        drawBlossomCluster(ctx, bx, by, 5.2, archColors[(i + v) % archColors.length]!, '#fffbeb');
      }

      // Grounded rosebushes anchoring both sides at y = h
      ctx.fillStyle = '#166534';
      fillTopSemiCircle(ctx, leftColX, h - 2, 18);
      fillTopSemiCircle(ctx, rightColX, h - 2, 18);
      drawBlossomCluster(ctx, leftColX - 5, h - 12, 4.2, '#f472b6', '#fef08a');
      drawBlossomCluster(ctx, leftColX + 7, h - 8, 3.8, '#fde047', '#ffffff');
      drawBlossomCluster(ctx, rightColX - 6, h - 9, 4, '#fb7185', '#fef08a');
      drawBlossomCluster(ctx, rightColX + 6, h - 12, 4.2, '#c084fc', '#ffffff');
      break;
    }

    case 'christmas_tree': {
      drawPineTree(ctx, w * 0.5, groundY, w * 0.82, h * 0.88, '#14532d', '#f8fafc');
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.1, 7, 0, Math.PI * 2);
      ctx.fill();
      const bulbColors = ['#ef4444', '#facc15', '#38bdf8', '#fb7185'];
      for (let i = 0; i < 10; i += 1) {
        const t = (i + 1) / 11;
        const spread = w * 0.32 * t;
        const ox = w * 0.5 + (i % 2 === 0 ? -1 : 1) * spread * 0.65;
        const oy = h * (0.2 + t * 0.64);
        ctx.fillStyle = bulbColors[i % bulbColors.length]!;
        ctx.beginPath();
        ctx.arc(ox, oy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'christmas_lamp': {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(w * 0.47, h * 0.25, 6, h * 0.75 + 2);
      ctx.fillRect(w * 0.41, h - 10, w * 0.18, 12);
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.24, 2, w * 0.5, h * 0.24, 28);
      glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
      glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.24, 28, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'christmas_sleigh': {
      // Grounded snowbank mound with cozy holiday sleigh & gift boxes resting solidly on snow (zero hovering!)
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.quadraticCurveTo(w * 0.5, h * 0.62, w, groundY);
      ctx.closePath();
      ctx.fill();

      // Golden sleigh runners anchored directly into snowbank
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.18, h * 0.86);
      ctx.lineTo(w * 0.78, h * 0.86);
      ctx.quadraticCurveTo(w * 0.88, h * 0.86, w * 0.86, h * 0.72);
      ctx.stroke();

      // Crimson holiday sleigh body
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.moveTo(w * 0.22, h * 0.83);
      ctx.lineTo(w * 0.2, h * 0.58);
      ctx.quadraticCurveTo(w * 0.34, h * 0.66, w * 0.58, h * 0.66);
      ctx.lineTo(w * 0.74, h * 0.6);
      ctx.lineTo(w * 0.7, h * 0.83);
      ctx.closePath();
      ctx.fill();

      // Festive wrapped gift boxes tucked inside sleigh
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(w * 0.28, h * 0.48, 18, 16);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(w * 0.36, h * 0.48, 3, 16);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(w * 0.48, h * 0.52, 16, 14);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(w * 0.55, h * 0.52, 3, 14);
      break;
    }
  }

  ctx.restore();
}

/**
 * Draws the custom-themed seamless pillar shaft for each of the 11 maps.
 */
export function drawObstacleBody(
  ctx: CanvasRenderingContext2D,
  bodyW: number,
  bodyH: number,
  biome: BiomeManifest,
): void {
  const { obstacle } = biome;

  ctx.save();
  const grad = ctx.createLinearGradient(0, 0, bodyW, 0);
  grad.addColorStop(0, obstacle.bodyShadow);
  grad.addColorStop(0.22, obstacle.bodyLight);
  grad.addColorStop(0.55, obstacle.bodyBase);
  grad.addColorStop(0.86, obstacle.bodyShadow);
  grad.addColorStop(1, '#090d16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, bodyW, bodyH);

  switch (obstacle.pattern) {
    case 'neon_glass': {
      // Dark architectural skyscraper steel mullions & glowing window bands
      ctx.fillStyle = '#0f172a';
      ctx.globalAlpha = 0.55;
      ctx.fillRect(8, 0, 4, bodyH);
      ctx.fillRect(bodyW - 12, 0, 4, bodyH);
      ctx.fillStyle = obstacle.capAccent;
      ctx.globalAlpha = 0.48;
      ctx.fillRect(10, 0, 2.5, bodyH);
      ctx.fillRect(bodyW - 12.5, 0, 2.5, bodyH);
      ctx.globalAlpha = 0.28;
      for (let y = 10; y < bodyH; y += 22) {
        ctx.fillStyle = y % 44 === 10 ? '#38bdf8' : '#f472b6';
        ctx.fillRect(18, y, bodyW - 36, 7);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(20, y + 1, bodyW - 44, 2);
      }
      break;
    }

    case 'coral': {
      // Stratified deep-sea limestone reef shaft with coral polyps & bubbles
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
      ctx.lineWidth = 2;
      for (let y = 14; y < bodyH; y += 26) {
        ctx.beginPath();
        ctx.moveTo(4, y);
        ctx.quadraticCurveTo(bodyW * 0.5, y + (y % 52 === 14 ? 6 : -6), bodyW - 4, y);
        ctx.stroke();
      }
      // Small coral barnacles & sea-fan clusters embedded on shaft
      const coralSpots = [
        { x: 16, y: 24, r: 6, col: '#fb7185' },
        { x: 48, y: 58, r: 7, col: '#f472b6' },
        { x: 20, y: 96, r: 6, col: '#38bdf8' },
        { x: 50, y: 112, r: 5, col: '#fb923c' },
      ];
      for (const s of coralSpots) {
        ctx.fillStyle = s.col;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'bamboo': {
      // Segmented tropical bamboo totem with woven rope collars
      ctx.fillStyle = 'rgba(254, 243, 199, 0.22)';
      ctx.fillRect(14, 0, 8, bodyH);
      ctx.fillRect(38, 0, 5, bodyH);
      for (let y = 30; y < bodyH; y += 32) {
        ctx.fillStyle = '#78350f';
        ctx.globalAlpha = 0.85;
        ctx.fillRect(0, y, bodyW, 5);
        ctx.fillStyle = '#fde68a';
        ctx.globalAlpha = 0.65;
        ctx.fillRect(2, y + 1, bodyW - 4, 2);
      }
      break;
    }

    case 'moss_bark': {
      // Gnarled redwood bark vertical fissures & clinging moss patches
      ctx.strokeStyle = 'rgba(20, 10, 4, 0.55)';
      ctx.lineWidth = 2.2;
      for (let x = 10; x < bodyW - 6; x += 11) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + 3, bodyH * 0.35, x - 3, bodyH * 0.7, x + 1, bodyH);
        ctx.stroke();
      }
      // Emerald moss veins
      ctx.fillStyle = '#22c55e';
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(14, 34, 7, 16, 0.15, 0, Math.PI * 2);
      ctx.ellipse(52, 86, 8, 18, -0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'granite': {
      // Chiseled alpine granite stone masonry blocks with bevel highlights
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 1.6;
      for (let y = 0; y < bodyH; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(bodyW, y);
        ctx.stroke();
        const splitX = y % 48 === 0 ? bodyW * 0.42 : bodyW * 0.64;
        ctx.beginPath();
        ctx.moveTo(splitX, y);
        ctx.lineTo(splitX, y + 24);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.fillRect(2, y + 2, bodyW - 4, 3);
      }
      break;
    }

    case 'sandstone': {
      // Fluted sandstone temple shaft with carved golden hieroglyph frieze bands
      ctx.fillStyle = 'rgba(255, 251, 235, 0.22)';
      for (let x = 12; x < bodyW - 10; x += 14) {
        ctx.fillRect(x, 0, 5, bodyH);
      }
      ctx.fillStyle = '#78350f';
      ctx.globalAlpha = 0.55;
      for (let y = 26; y < bodyH; y += 42) {
        ctx.fillRect(0, y, bodyW, 12);
        ctx.fillStyle = '#fbbf24';
        ctx.globalAlpha = 0.72;
        for (let gx = 8; gx < bodyW - 8; gx += 12) {
          ctx.fillRect(gx, y + 3, 6, 6);
        }
        ctx.fillStyle = '#78350f';
        ctx.globalAlpha = 0.55;
      }
      break;
    }

    case 'icicle': {
      // Faceted glacier ice pillar with bright diagonal crystalline refraction planes
      ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(28, bodyH);
      ctx.lineTo(18, bodyH);
      ctx.lineTo(4, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(224, 242, 254, 0.28)';
      ctx.beginPath();
      ctx.moveTo(42, 0);
      ctx.lineTo(58, bodyH);
      ctx.lineTo(50, bodyH);
      ctx.lineTo(34, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.2;
      for (let y = 18; y < bodyH; y += 34) {
        ctx.beginPath();
        ctx.moveTo(8, y);
        ctx.lineTo(bodyW * 0.55, y + 14);
        ctx.lineTo(bodyW - 8, y + 4);
        ctx.stroke();
      }
      break;
    }

    case 'brick_silo': {
      // Classic red-brick farmhouse silo masonry with mortar & creeping ivy
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.35)';
      ctx.lineWidth = 1.4;
      for (let row = 0; row < bodyH / 16; row += 1) {
        const y = row * 16;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(bodyW, y);
        ctx.stroke();
        const offset = row % 2 === 0 ? 18 : 6;
        for (let x = offset; x < bodyW; x += 22) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 16);
          ctx.stroke();
        }
      }
      // Climbing green ivy leaf clusters
      ctx.fillStyle = '#22c55e';
      ctx.globalAlpha = 0.72;
      for (let i = 0; i < 6; i += 1) {
        ctx.beginPath();
        ctx.ellipse(10 + (i % 2) * 8, 12 + i * 20, 6, 4, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'oak_hedge': {
      // Sculpted sunlit garden hedge & stone pillar with layered foliage puffs & wild daisies
      ctx.fillStyle = '#14532d';
      ctx.globalAlpha = 0.4;
      for (let y = 12; y < bodyH; y += 22) {
        ctx.beginPath();
        ctx.arc(14, y, 10, 0, Math.PI * 2);
        ctx.arc(bodyW - 14, y + 8, 10, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      drawBlossomCluster(ctx, 18, 28, 3.8, '#ffffff', '#facc15');
      drawBlossomCluster(ctx, 46, 66, 3.8, '#fef08a', '#f59e0b');
      drawBlossomCluster(ctx, 22, 102, 3.6, '#ffffff', '#facc15');
      break;
    }

    case 'floral_trellis': {
      // Ivory white garden lattice column woven with green rose vines & blooming buds
      const ivoryGrad = ctx.createLinearGradient(0, 0, bodyW, 0);
      ivoryGrad.addColorStop(0, '#cbd5e1');
      ivoryGrad.addColorStop(0.28, '#ffffff');
      ivoryGrad.addColorStop(0.7, '#f1f5f9');
      ivoryGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = ivoryGrad;
      ctx.fillRect(0, 0, bodyW, bodyH);

      // Diamond garden lattice lines
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
      ctx.lineWidth = 1.6;
      for (let y = -bodyW; y < bodyH + bodyW; y += 18) {
        ctx.beginPath();
        ctx.moveTo(4, y);
        ctx.lineTo(bodyW - 4, y + bodyW - 8);
        ctx.moveTo(bodyW - 4, y);
        ctx.lineTo(4, y + bodyW - 8);
        ctx.stroke();
      }

      // Climbing green rose vine & pink blossoms
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.bezierCurveTo(bodyW - 10, bodyH * 0.33, 10, bodyH * 0.66, bodyW - 14, bodyH);
      ctx.stroke();

      drawBlossomCluster(ctx, 24, 24, 5, '#f472b6', '#fef08a');
      drawBlossomCluster(ctx, 44, 62, 5.2, '#fb7185', '#fffbeb');
      drawBlossomCluster(ctx, 20, 104, 4.8, '#c084fc', '#ffffff');
      break;
    }

    case 'candy_cane': {
      // Glossy red-and-white peppermint candy-cane pillar with lacquer highlight
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.92;
      for (let y = -64; y < bodyH + 64; y += 30) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(bodyW, y + 26);
        ctx.lineTo(bodyW, y + 39);
        ctx.lineTo(0, y + 13);
        ctx.closePath();
        ctx.fill();
      }
      // Glossy specular candy reflection bar
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.fillRect(10, 0, 8, bodyH);
      break;
    }
  }

  ctx.globalAlpha = 0.42;
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 0, bodyW - 2, bodyH);
  ctx.restore();
}

/**
 * Draws a sculpted directional cap (`top` hanging into the gap or `bottom` rising into the gap)
 * tailored specifically to each of the 11 biomes.
 */
export function drawObstacleCap(
  ctx: CanvasRenderingContext2D,
  capW: number,
  capH: number,
  biome: BiomeManifest,
  position: ObstacleCapPosition,
): void {
  const { obstacle } = biome;
  const isTop = position === 'top';

  ctx.save();

  // Base sculpted collar body (occupies inner 26px so outer 8px holds directional crowns/icicles/petals)
  const collarY = isTop ? 0 : 8;
  const collarH = capH - 8;

  const capGrad = ctx.createLinearGradient(0, 0, capW, 0);
  capGrad.addColorStop(0, obstacle.bodyShadow);
  capGrad.addColorStop(0.24, obstacle.bodyLight);
  capGrad.addColorStop(0.6, obstacle.capBase);
  capGrad.addColorStop(1, obstacle.bodyShadow);

  ctx.fillStyle = capGrad;
  drawRoundedRect(ctx, 2, collarY + 1, capW - 4, collarH - 2, 7);
  ctx.fill();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.lineWidth = 1.8;
  drawRoundedRect(ctx, 2, collarY + 1, capW - 4, collarH - 2, 7);
  ctx.stroke();

  // Biome-specific sculpted cap trims & directional silhouettes
  switch (obstacle.pattern) {
    case 'neon_glass': {
      // Metallic cornice + glowing neon strip on gap-facing edge
      const stripY = isTop ? collarY + collarH - 6 : collarY + 2;
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(7, stripY, capW - 14, 4);
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(capW * 0.35, collarY + collarH * 0.5 - 1.5, capW * 0.3, 3);
      break;
    }

    case 'coral': {
      // Sculpted coral branches & sea-foam rim facing into the gap
      const rimY = isTop ? collarY + collarH - 1 : collarY + 1;
      const dir = isTop ? 1 : -1;
      const coralCols = ['#fb7185', '#f472b6', '#fb923c', '#38bdf8'];
      for (let i = 0; i < 6; i += 1) {
        const cx = 12 + i * 10.8;
        ctx.fillStyle = coralCols[i % coralCols.length]!;
        ctx.beginPath();
        ctx.arc(cx, rimY + dir * 2.5, 5.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
      ctx.fillRect(8, collarY + collarH * 0.5 - 1.5, capW - 16, 3);
      break;
    }

    case 'bamboo': {
      // Woven tropical rope band + tiki flame crest on bottom / thatch visor on top
      ctx.fillStyle = '#b45309';
      ctx.fillRect(4, collarY + 6, capW - 8, 5);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(6, collarY + 7.5, capW - 12, 2);
      if (!isTop) {
        // Flickering carved tiki flame tips rising slightly along cap rim
        ctx.fillStyle = '#f97316';
        for (let i = 0; i < 3; i += 1) {
          const fx = 20 + i * 19;
          ctx.beginPath();
          ctx.moveTo(fx - 5, collarY + 2);
          ctx.quadraticCurveTo(fx, 0, fx + 5, collarY + 2);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        // Hanging tropical leaf fringes
        ctx.fillStyle = '#15803d';
        for (let i = 0; i < 5; i += 1) {
          const lx = 12 + i * 13;
          ctx.beginPath();
          ctx.moveTo(lx - 5, collarY + collarH - 2);
          ctx.lineTo(lx, capH - 1);
          ctx.lineTo(lx + 5, collarY + collarH - 2);
          ctx.closePath();
          ctx.fill();
        }
      }
      break;
    }

    case 'moss_bark': {
      // Draping emerald moss carpet & hanging vines facing into the gap
      const rimY = isTop ? collarY + collarH - 4 : collarY;
      ctx.fillStyle = '#16a34a';
      drawRoundedRect(ctx, 4, rimY, capW - 8, 6, 3);
      ctx.fill();
      if (isTop) {
        ctx.fillStyle = '#22c55e';
        for (let i = 0; i < 5; i += 1) {
          const vx = 14 + i * 12;
          ctx.beginPath();
          ctx.moveTo(vx - 3, rimY + 4);
          ctx.lineTo(vx, capH - 1);
          ctx.lineTo(vx + 3, rimY + 4);
          ctx.closePath();
          ctx.fill();
        }
      }
      break;
    }

    case 'granite': {
      // Carved stone castle battlements + crisp snow ledge on bottom cap
      if (!isTop) {
        ctx.fillStyle = '#f8fafc';
        drawRoundedRect(ctx, 4, collarY - 3, capW - 8, 7, 3);
        ctx.fill();
      } else {
        ctx.fillStyle = '#94a3b8';
        for (let x = 8; x < capW - 12; x += 16) {
          ctx.fillRect(x, collarY + collarH - 2, 9, 5);
        }
      }
      break;
    }

    case 'sandstone': {
      // Ornate Egyptian golden cornice & central sun-disc ornament
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(6, collarY + collarH * 0.5 - 2.5, capW - 12, 5);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(capW * 0.5, collarY + collarH * 0.5, 5.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'icicle': {
      if (isTop) {
        // Jagged translucent hanging icicles pointing downward into the gap
        ctx.fillStyle = '#e0f2fe';
        const teeth = [12, 24, 38, 52, 64];
        for (let i = 0; i < teeth.length; i += 1) {
          const tx = teeth[i]!;
          const drop = i % 2 === 0 ? capH : capH - 3;
          ctx.beginPath();
          ctx.moveTo(tx - 6, collarY + collarH - 2);
          ctx.lineTo(tx, drop);
          ctx.lineTo(tx + 6, collarY + collarH - 2);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        // Fresh snowbank cushion resting on top of the lower ice pillar
        ctx.fillStyle = '#ffffff';
        drawRoundedRect(ctx, 3, collarY - 4, capW - 6, 9, 4);
        ctx.fill();
      }
      break;
    }

    case 'brick_silo': {
      // Terracotta shingle overhang + timber beam rim
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(5, collarY + collarH * 0.5 - 2, capW - 10, 4);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(10, isTop ? collarY + collarH - 5 : collarY + 2, capW - 20, 3);
      break;
    }

    case 'oak_hedge': {
      // Mossy limestone coping topped with wild meadow daisies
      ctx.fillStyle = '#22c55e';
      drawRoundedRect(ctx, 5, isTop ? collarY + collarH - 6 : collarY, capW - 10, 6, 3);
      ctx.fill();
      drawBlossomCluster(ctx, 18, collarY + collarH * 0.5, 3.8, '#ffffff', '#facc15');
      drawBlossomCluster(ctx, capW * 0.5, collarY + collarH * 0.5, 4, '#fef08a', '#f59e0b');
      drawBlossomCluster(ctx, capW - 18, collarY + collarH * 0.5, 3.8, '#ffffff', '#facc15');
      break;
    }

    case 'floral_trellis': {
      // Ivory garden cornice overflowed with blooming pink roses & sakura petals
      ctx.fillStyle = '#ffffff';
      drawRoundedRect(ctx, 3, collarY + 1, capW - 6, collarH - 2, 6);
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      const rimY = isTop ? collarY + collarH - 2 : collarY + 2;
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(8, rimY - 2, capW - 16, 4);
      const colors = ['#f472b6', '#fb7185', '#fde047', '#c084fc', '#f472b6'];
      for (let i = 0; i < 5; i += 1) {
        drawBlossomCluster(ctx, 13 + i * 13, rimY, 5.2, colors[i]!, '#fffbeb');
      }
      break;
    }

    case 'candy_cane': {
      // Evergreen holly wreath cap with glossy red berries & centered golden bow
      ctx.fillStyle = '#15803d';
      drawRoundedRect(ctx, 3, collarY + 2, capW - 6, collarH - 4, 6);
      ctx.fill();
      // White snow frosting trim
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, isTop ? collarY + collarH - 5 : collarY + 1, capW - 12, 3.5);
      // Golden center ribbon bow + crimson holly berries
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.ellipse(capW * 0.5 - 7, collarY + collarH * 0.5, 6, 3.5, -0.2, 0, Math.PI * 2);
      ctx.ellipse(capW * 0.5 + 7, collarY + collarH * 0.5, 6, 3.5, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(capW * 0.5, collarY + collarH * 0.5, 3.6, 0, Math.PI * 2);
      ctx.arc(14, collarY + collarH * 0.5, 2.8, 0, Math.PI * 2);
      ctx.arc(capW - 14, collarY + collarH * 0.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

/**
 * Draws an additive live-animated accent overlay (`obstacleAccentContainer`, 1 batched draw call)
 * that pulses/shimmers softly on active obstacles per biome.
 */
export function drawObstacleAccent(
  ctx: CanvasRenderingContext2D,
  capW: number,
  capH: number,
  biome: BiomeManifest,
): void {
  ctx.save();
  const cy = capH * 0.5;

  switch (biome.obstacle.pattern) {
    case 'neon_glass': {
      const grad = ctx.createLinearGradient(6, 0, capW - 6, 0);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.25, 'rgba(56, 189, 248, 0.85)');
      grad.addColorStop(0.5, 'rgba(244, 114, 182, 0.9)');
      grad.addColorStop(0.75, 'rgba(56, 189, 248, 0.85)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(6, cy - 4, capW - 12, 8);
      break;
    }

    case 'candy_cane': {
      const bulbs = [
        { x: 14, col: 'rgba(239, 68, 68, 0.95)' },
        { x: 28, col: 'rgba(250, 204, 21, 0.95)' },
        { x: 40, col: 'rgba(56, 189, 248, 0.95)' },
        { x: 52, col: 'rgba(74, 222, 128, 0.95)' },
        { x: 64, col: 'rgba(244, 114, 182, 0.95)' },
      ];
      for (const b of bulbs) {
        const g = ctx.createRadialGradient(b.x, cy, 1, b.x, cy, 9);
        g.addColorStop(0, b.col);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, cy, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    default: {
      // Soft glowing specular shimmer / torch / firefly / frost sparkle spots keyed to biome accent
      const glowHex = biome.obstacle.capAccent;
      const pts = [16, capW * 0.5, capW - 16];
      for (const px of pts) {
        const g = ctx.createRadialGradient(px, cy, 1, px, cy, 11);
        g.addColorStop(0, glowHex);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(px, cy, 11, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }

  ctx.restore();
}

/**
 * Draws the seamlessly tileable ground / ocean surface strip for a biome (`w x h`).
 */
export function drawGroundStrip(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  biome: BiomeManifest,
): void {
  const { ground } = biome;
  ctx.save();

  if (ground.style === 'wave') {
    // Smooth open-ocean swells replacing flat sawtooth bar
    const seaGrad = ctx.createLinearGradient(0, 0, 0, h);
    seaGrad.addColorStop(0, '#0c7fb0');
    seaGrad.addColorStop(0.32, ground.midFill);
    seaGrad.addColorStop(1, ground.deepFill);
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle sunlit surface sheen at horizon edge
    const surfGrad = ctx.createLinearGradient(0, 0, 0, 16);
    surfGrad.addColorStop(0, 'rgba(186, 230, 253, 0.62)');
    surfGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = surfGrad;
    ctx.fillRect(0, 0, w, 16);

    // Seamless sinusoidal wave swell highlights (tile period = w)
    for (let row = 0; row < 3; row += 1) {
      const yBase = 10 + row * 18;
      ctx.strokeStyle = row === 0 ? 'rgba(240, 249, 255, 0.58)' : 'rgba(125, 211, 252, 0.28)';
      ctx.lineWidth = row === 0 ? 2.4 : 1.8;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const phase = (x / w) * Math.PI * 4 + row * 1.4;
        const y = yBase + Math.sin(phase) * (row === 0 ? 2.5 : 3.2);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (ground.style === 'flowerbed') {
    // Rich sunlit botanical grass & wildflower garden floor
    const soilGrad = ctx.createLinearGradient(0, 0, 0, h);
    soilGrad.addColorStop(0, '#22c55e');
    soilGrad.addColorStop(0.22, ground.midFill);
    soilGrad.addColorStop(1, ground.deepFill);
    ctx.fillStyle = soilGrad;
    ctx.fillRect(0, 0, w, h);

    // Soft sunlit grass top edge
    ctx.fillStyle = ground.topStrip;
    ctx.fillRect(0, 0, w, 10);

    // Grass blades + layered wildflowers seamlessly repeating across w
    const blossomColors = ['#f472b6', '#facc15', '#c084fc', '#fb7185', '#ffffff'];
    for (let x = 6; x < w; x += 16) {
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, 18);
      ctx.lineTo(x - 2, 5);
      ctx.moveTo(x + 5, 20);
      ctx.lineTo(x + 7, 6);
      ctx.stroke();

      const color = blossomColors[Math.floor(x / 16) % blossomColors.length]!;
      drawBlossomCluster(ctx, x + 2, 8 + ((x * 7) % 8), 3.6, color, '#fef08a');
    }
    ctx.restore();
    return;
  }

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, ground.midFill);
  grad.addColorStop(1, ground.deepFill);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = ground.topStrip;
  ctx.fillRect(0, 0, w, 14);

  ctx.fillStyle = ground.accent;
  ctx.globalAlpha = 0.35;
  for (let x = 0; x < w; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 14);
    ctx.lineTo(x + 14, 14);
    ctx.lineTo(x + 6, 30);
    ctx.lineTo(x - 8, 30);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
