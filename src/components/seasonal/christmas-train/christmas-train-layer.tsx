'use client';

import * as React from 'react';

import type { ChristmasSceneLabels } from '@/components/seasonal/christmas-train/i18n';

export type CarriageId = 1 | 2 | 3 | 4;

export interface ChristmasTrainLayerProps {
  readonly labels: ChristmasSceneLabels;
  readonly boostedCarriage: CarriageId | null;
  readonly boostNonce: number;
  readonly onInteractCarriage: (carriageId: CarriageId) => void;
}

const SPOKE_ANGLES = [0, 45, 90, 135] as const;

interface SpokedWheelProps {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly animClass: string;
}

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

function SpokedWheel({ cx, cy, r, animClass }: SpokedWheelProps) {
  const innerR = roundCoord(r * 0.8);
  const spokeR = roundCoord(r * 0.77);
  const hubR = roundCoord(r * 0.2);
  const rimStroke = roundCoord(Math.max(2, r * 0.085));
  const spokeStroke = roundCoord(Math.max(1.8, r * 0.075));
  const hubStroke = roundCoord(Math.max(1.5, r * 0.06));
  const shadowCy = roundCoord(r * 0.88);
  const shadowRx = roundCoord(r * 0.86);
  const shadowRy = roundCoord(r * 0.24);
  const highlightOffset = roundCoord(-hubR * 0.28);
  const highlightR = roundCoord(hubR * 0.34);

  return (
    <g transform={`translate(${cx}, ${cy})`}>
      {/* Soft contact shadow beneath wheel */}
      <ellipse cx="0" cy={shadowCy} rx={shadowRx} ry={shadowRy} fill="rgba(15,23,42,0.18)" />
      <g className={animClass}>
        <circle cx="0" cy="0" r={r} fill="url(#ct-wheel-red)" />
        <circle cx="0" cy="0" r={innerR} fill="none" stroke="#ffffff" strokeWidth={rimStroke} />
        {SPOKE_ANGLES.map((deg) => (
          <line
            key={deg}
            x1={-spokeR}
            y1="0"
            x2={spokeR}
            y2="0"
            stroke="#ffffff"
            strokeWidth={spokeStroke}
            strokeLinecap="round"
            transform={`rotate(${deg})`}
          />
        ))}
        <circle cx="0" cy="0" r={hubR} fill="#d91815" stroke="#ffffff" strokeWidth={hubStroke} />
        <circle
          cx={highlightOffset}
          cy={highlightOffset}
          r={highlightR}
          fill="#ff8a80"
          opacity="0.7"
        />
      </g>
    </g>
  );
}

interface SparkleBurstProps {
  readonly cx: number;
  readonly cy: number;
  readonly nonce: number;
}

function SparkleBurst({ cx, cy, nonce }: SparkleBurstProps) {
  const stars = [
    { dx: -44, dy: -8, sx: '-24px', color: '#ffd166', delay: '0ms', scale: 1.05 },
    { dx: -16, dy: -26, sx: '-10px', color: '#ffffff', delay: '70ms', scale: 0.85 },
    { dx: 18, dy: -24, sx: '12px', color: '#ffe699', delay: '40ms', scale: 1.15 },
    { dx: 46, dy: -6, sx: '26px', color: '#93c5fd', delay: '110ms', scale: 0.9 },
    { dx: 0, dy: -34, sx: '4px', color: '#ffd166', delay: '140ms', scale: 0.8 },
  ] as const;

  return (
    <g key={nonce} pointerEvents="none">
      {stars.map((s, idx) => (
        <g key={idx} transform={`translate(${cx + s.dx}, ${cy + s.dy})`}>
          <g
            className="ct-sparkle-star"
            style={
              {
                animationDelay: s.delay,
                '--ct-sx': s.sx,
              } as React.CSSProperties
            }
          >
            <path
              d="M0 -9 L2.4 -2.4 L9 0 L2.4 2.4 L0 9 L-2.4 2.4 L-9 0 L-2.4 -2.4 Z"
              fill={s.color}
              transform={`scale(${s.scale})`}
            />
          </g>
        </g>
      ))}
    </g>
  );
}

interface FairyBulbSpec {
  readonly x: number;
  readonly y: number;
  readonly color: string;
  readonly alt?: boolean;
}

function FairyStringLights({
  wirePath,
  bulbs,
}: {
  readonly wirePath: string;
  readonly bulbs: readonly FairyBulbSpec[];
}) {
  return (
    <g className="ct-fairy-lights" pointerEvents="none">
      <path d={wirePath} fill="none" stroke="#1e293b" strokeWidth="1.9" opacity="0.82" />
      {bulbs.map((b, i) => (
        <g key={i} className={b.alt ? 'ct-bulb-b' : 'ct-bulb-a'}>
          <circle cx={b.x} cy={b.y} r="13" fill={b.color} opacity="0.46" />
          <circle cx={b.x} cy={b.y} r="4.3" fill={b.color} />
          <circle cx={b.x - 1} cy={b.y - 1.1} r="1.5" fill="#ffffff" opacity="0.95" />
        </g>
      ))}
    </g>
  );
}

function handleCarriageKeyDown(
  event: React.KeyboardEvent<SVGGElement>,
  carriageId: CarriageId,
  onInteractCarriage: (id: CarriageId) => void,
): void {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    onInteractCarriage(carriageId);
  }
}

/**
 * Plane 2 Midground Hero — Four-Carriage Animated Christmas Train heading LEFT.
 * Faithfully reproduces every carriage, character, snow drip, snowflake crest,
 * spoked wheel, and color harmony from the reference artwork with anatomical
 * joint pivots and Dark-Mode volumetric lighting upgrades.
 */
export function ChristmasTrainLayer({
  labels,
  boostedCarriage,
  boostNonce,
  onInteractCarriage,
}: ChristmasTrainLayerProps) {
  return (
    <svg
      viewBox="0 0 1200 415"
      preserveAspectRatio="xMidYMax meet"
      className="h-auto w-full select-none overflow-visible"
    >
      <defs>
        {/* Festive Train Red Gradients */}
        <linearGradient id="ct-train-red" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ff3b30" />
          <stop offset="52%" stopColor="#e61c17" />
          <stop offset="100%" stopColor="#ad0f0d" />
        </linearGradient>

        <linearGradient id="ct-train-red-deep" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f42a22" />
          <stop offset="100%" stopColor="#9f0c0a" />
        </linearGradient>

        <radialGradient id="ct-wheel-red" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#ff473d" />
          <stop offset="68%" stopColor="#d91612" />
          <stop offset="100%" stopColor="#990d0b" />
        </radialGradient>

        {/* Festive Train Green Gradients */}
        <linearGradient id="ct-train-green" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#41a85f" />
          <stop offset="58%" stopColor="#278044" />
          <stop offset="100%" stopColor="#1b5c31" />
        </linearGradient>

        <linearGradient id="ct-train-green-dark" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#2e8e4c" />
          <stop offset="100%" stopColor="#144d28" />
        </linearGradient>

        {/* Snow Frosting & White Fur Shading */}
        <linearGradient id="ct-snow-frost" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="76%" stopColor="#f3f8fe" />
          <stop offset="100%" stopColor="#d7e7f7" />
        </linearGradient>

        <radialGradient id="ct-snow-body" cx="35%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="72%" stopColor="#f2f7fd" />
          <stop offset="100%" stopColor="#d4e4f5" />
        </radialGradient>

        {/* Skin & Fur Gradients */}
        <radialGradient id="ct-skin-warm" cx="42%" cy="36%" r="65%">
          <stop offset="0%" stopColor="#ffe4d1" />
          <stop offset="78%" stopColor="#fcc4a3" />
          <stop offset="100%" stopColor="#eead88" />
        </radialGradient>

        <linearGradient id="ct-reindeer-fur" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#df9f62" />
          <stop offset="100%" stopColor="#b26c34" />
        </linearGradient>

        <linearGradient id="ct-penguin-coat" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4b5563" />
          <stop offset="100%" stopColor="#1f242d" />
        </linearGradient>

        <linearGradient id="ct-tophat-black" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="45%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#0b1120" />
        </linearGradient>

        {/* Dark-Mode Volumetric Headlight Beam */}
        <linearGradient id="ct-headlight-beam" x1="100%" y1="50%" x2="0%" y2="50%">
          <stop offset="0%" stopColor="#fff4c2" stopOpacity="0.95" />
          <stop offset="35%" stopColor="#ffe082" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ffd166" stopOpacity="0" />
        </linearGradient>

        <radialGradient id="ct-headlight-bulb" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#ffe082" />
          <stop offset="100%" stopColor="#f59e0b" />
        </radialGradient>
      </defs>

      {/* Subtle Dark-Mode Headlight Beam Projecting Left Ahead of Locomotive */}
      <g className="ct-headlight-cone" pointerEvents="none">
        <polygon points="84,264 -160,185 -160,342 84,282" fill="url(#ct-headlight-beam)" />
        <ellipse cx="78" cy="272" rx="18" ry="18" fill="url(#ct-headlight-bulb)" opacity="0.55" />
      </g>

      {/* Flexible Red Coupler Cords Connecting All 4 Carriages */}
      <g fill="none" stroke="#e11d18" strokeWidth="3.2" strokeLinecap="round">
        <path className="ct-coupler-1" d="M368 320 Q395 334 426 322" />
        <path className="ct-coupler-2" d="M622 322 Q646 336 672 326" />
        <path className="ct-coupler-3" d="M880 318 Q904 332 928 320" />
      </g>

      {/* ===================================================================
          CARRIAGE 1 — LOCOMOTIVE & SANTA CLAUS (LEFTMOST)
      =================================================================== */}
      <g className="ct-train-body-tone">
        <g
          role="button"
          tabIndex={0}
          aria-label={labels.carriageSantaAria}
          data-carriage="1"
          onMouseEnter={() => onInteractCarriage(1)}
          onClick={() => onInteractCarriage(1)}
          onKeyDown={(e) => handleCarriageKeyDown(e, 1, onInteractCarriage)}
          className={`ct-carriage-hit${boostedCarriage === 1 ? ' ct-carriage-boosted' : ''}`}
        >
          <g className="ct-car-bounce-1">
            {/* Zero-cost baked chassis shadow */}
            <ellipse cx="228" cy="332" rx="142" ry="12" fill="rgba(15,23,42,0.16)" />
            {/* Chimney Steam Puffs Drifting Upward & Right */}
            <g transform="translate(116, 110)" pointerEvents="none">
              <g className="ct-steam-1">
                <circle cx="0" cy="0" r="14" fill="var(--ct-steam-color)" />
                <circle cx="10" cy="-4" r="10" fill="var(--ct-steam-color)" />
                <circle cx="-8" cy="2" r="9" fill="var(--ct-steam-shadow)" />
              </g>
              <g className="ct-steam-2">
                <circle cx="0" cy="0" r="12" fill="var(--ct-steam-color)" />
                <circle cx="9" cy="-5" r="9" fill="var(--ct-steam-color)" />
              </g>
              <g className="ct-steam-3">
                <circle cx="0" cy="0" r="15" fill="var(--ct-steam-color)" />
                <circle cx="-7" cy="-3" r="10" fill="var(--ct-steam-color)" />
              </g>
              {boostNonce > 0 ? (
                <g key={`burst-${boostNonce}`} className="ct-steam-boost-puff">
                  <circle cx="0" cy="0" r="16" fill="var(--ct-steam-color)" />
                  <circle cx="14" cy="-6" r="12" fill="var(--ct-steam-color)" />
                  <circle cx="-9" cy="-2" r="11" fill="var(--ct-steam-color)" />
                </g>
              ) : null}
            </g>

            {/* Locomotive Smokestack (Flared Red Funnel + Green Collar + Red Stem) */}
            <g>
              <rect x="103" y="168" width="28" height="32" rx="3" fill="url(#ct-train-red)" />
              <rect x="101" y="142" width="32" height="28" rx="4" fill="url(#ct-train-green)" />
              <polygon points="94,116 140,116 133,144 101,144" fill="url(#ct-train-red)" />
              <polygon points="118,116 140,116 133,144 118,144" fill="#b40f0c" opacity="0.35" />
              <rect x="92" y="111" width="50" height="8" rx="4" fill="#ff473d" />
            </g>

            {/* Rounded Green Steam Dome */}
            <g>
              <path
                d="M168 186 L168 164 A18 18 0 0 1 204 164 L204 186 Z"
                fill="url(#ct-train-green)"
              />
              <ellipse cx="182" cy="158" rx="6" ry="9" fill="#63c77e" opacity="0.28" />
              <rect x="165" y="176" width="42" height="6" rx="3" fill="#e61c17" />
            </g>

            {/* Back Cab Pillars & Open Canopy Roof */}
            <rect x="234" y="112" width="11" height="106" rx="4" fill="url(#ct-train-green-dark)" />
            <rect x="348" y="112" width="11" height="106" rx="4" fill="url(#ct-train-green-dark)" />
            <path
              d="M222 118 Q296 96 370 118 L366 127 Q296 108 226 127 Z"
              fill="url(#ct-train-green)"
            />
            <path
              d="M225 113 Q296 92 367 113"
              fill="none"
              stroke="#ff3b30"
              strokeWidth="4.5"
              strokeLinecap="round"
            />

            {/* === SANTA CLAUS (Inside Cab Window, Both Arms Rigged & Waving) === */}
            <g>
              {/* Santa Red Suit Torso */}
              <path d="M258 156 Q296 146 334 156 L342 214 L250 214 Z" fill="url(#ct-train-red)" />
              {/* Black belt peeking above window sill */}
              <rect x="256" y="198" width="80" height="10" rx="3" fill="#1f2937" />
              <rect
                x="288"
                y="196"
                width="16"
                height="14"
                rx="2.5"
                fill="none"
                stroke="#fbbf24"
                strokeWidth="3"
              />

              {/* Santa Left Arm (viewer's left, shoulder pivot at 262, 166) */}
              <g transform="translate(262, 166)">
                <g className="ct-arm-wave-left">
                  <path
                    d="M0 0 Q-22 -14 -40 -26"
                    fill="none"
                    stroke="#e61c17"
                    strokeWidth="17"
                    strokeLinecap="round"
                  />
                  {/* Fluffy white fur cuff */}
                  <ellipse
                    cx="-35"
                    cy="-23"
                    rx="6"
                    ry="10"
                    transform="rotate(-32 -35 -23)"
                    fill="#ffffff"
                  />
                  {/* Black mitten */}
                  <circle cx="-46" cy="-30" r="10.5" fill="#1e293b" />
                  <ellipse
                    cx="-41"
                    cy="-38"
                    rx="4.5"
                    ry="6"
                    transform="rotate(24 -41 -38)"
                    fill="#1e293b"
                  />
                </g>
              </g>

              {/* Santa Right Arm (viewer's right, shoulder pivot at 330, 166) */}
              <g transform="translate(330, 166)">
                <g className="ct-arm-wave-right">
                  <path
                    d="M0 0 Q22 -14 42 -26"
                    fill="none"
                    stroke="#e61c17"
                    strokeWidth="17"
                    strokeLinecap="round"
                  />
                  <ellipse
                    cx="36"
                    cy="-23"
                    rx="6"
                    ry="10"
                    transform="rotate(32 36 -23)"
                    fill="#ffffff"
                  />
                  <circle cx="47" cy="-30" r="10.5" fill="#1e293b" />
                  <ellipse
                    cx="42"
                    cy="-38"
                    rx="4.5"
                    ry="6"
                    transform="rotate(-24 42 -38)"
                    fill="#1e293b"
                  />
                </g>
              </g>

              {/* Santa Head (gentle joyful bob, neck pivot at 296, 150) */}
              <g transform="translate(296, 150)">
                <g className="ct-head-bob">
                  {/* Round cheeks & face */}
                  <circle cx="0" cy="-26" r="29" fill="url(#ct-skin-warm)" />
                  {/* Cute ears */}
                  <circle cx="-28" cy="-24" r="6" fill="#fbc19d" />
                  <circle cx="28" cy="-24" r="6" fill="#fbc19d" />
                  {/* Lush billowing white beard */}
                  <path
                    d="M-30 -24 C-38 -8 -34 16 -20 26 C-10 38 10 38 20 26 C34 16 38 -8 30 -24
                     C22 -16 14 -16 8 -20 C2 -14 -2 -14 -8 -20 C-14 -16 -22 -16 -30 -24 Z"
                    fill="url(#ct-snow-body)"
                  />
                  {/* Rosy cheeks */}
                  <ellipse cx="-16" cy="-21" rx="6.5" ry="4.5" fill="#ff8585" opacity="0.65" />
                  <ellipse cx="16" cy="-21" rx="6.5" ry="4.5" fill="#ff8585" opacity="0.65" />
                  {/* Sparkling eyes with natural blink */}
                  <g className="ct-blink-a">
                    <circle cx="-11" cy="-31" r="3.4" fill="#1e1b18" />
                    <circle cx="-12.1" cy="-32.2" r="1.2" fill="#ffffff" />
                    <circle cx="11" cy="-31" r="3.4" fill="#1e1b18" />
                    <circle cx="9.9" cy="-32.2" r="1.2" fill="#ffffff" />
                  </g>
                  {/* Fluffy white eyebrows */}
                  <path
                    d="M-18 -38 Q-11 -42 -5 -38"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M5 -38 Q11 -42 18 -38"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  {/* Joyful open laugh & pink tongue */}
                  <path d="M-11 -11 Q0 4 11 -11 Z" fill="#4c0d0d" />
                  <ellipse cx="0" cy="-6" rx="5.5" ry="3.2" fill="#fb7185" />
                  {/* Swooping curled white mustache */}
                  <path
                    d="M0 -18 C-7 -22 -22 -20 -25 -10 C-16 -8 -7 -10 0 -14 C7 -10 16 -8 25 -10 C22 -20 7 -22 0 -18 Z"
                    fill="#ffffff"
                  />
                  {/* Cute rosy button nose */}
                  <ellipse cx="0" cy="-22" rx="5.2" ry="4.2" fill="#f98072" />

                  {/* Classic Plush Red Santa Hat tilted right */}
                  <path
                    d="M-30 -40 C-24 -74 14 -88 38 -62 C44 -54 47 -46 49 -38 C37 -44 26 -50 18 -46 L-30 -40 Z"
                    fill="url(#ct-train-red)"
                  />
                  {/* Fluffy scalloped white fur brim */}
                  <path
                    d="M-34 -37 C-34 -46 -22 -49 -14 -45 C-6 -51 6 -51 14 -45 C22 -49 34 -46 34 -37
                     C32 -31 22 -31 14 -34 C6 -30 -6 -30 -14 -34 C-22 -31 -32 -31 -34 -37 Z"
                    fill="url(#ct-snow-body)"
                  />
                  {/* Dangling white pom-pom */}
                  <circle cx="51" cy="-35" r="8.5" fill="url(#ct-snow-body)" />
                </g>
              </g>
            </g>

            {/* Locomotive Front Green Boiler & Snowflake Emblem Panel */}
            <rect x="86" y="196" width="76" height="68" rx="5" fill="url(#ct-train-green)" />
            <rect x="160" y="182" width="74" height="82" rx="5" fill="url(#ct-train-green-dark)" />

            {/* Crisp White 8-Pointed Snowflake Crest (matching reference image!) */}
            <g
              transform="translate(197, 223)"
              stroke="#ffffff"
              strokeWidth="2.4"
              strokeLinecap="round"
            >
              <line x1="0" y1="-19" x2="0" y2="19" />
              <line x1="-19" y1="0" x2="19" y2="0" />
              <line x1="-13.5" y1="-13.5" x2="13.5" y2="13.5" />
              <line x1="-13.5" y1="13.5" x2="13.5" y2="-13.5" />
              <path
                d="M-5 -14 L0 -9 L5 -14 M-5 14 L0 9 L5 14 M-14 -5 L-9 0 L-14 5 M14 -5 L9 0 L14 5"
                fill="none"
                strokeWidth="2"
              />
              <circle cx="0" cy="0" r="3.5" fill="#ffffff" stroke="none" />
            </g>

            {/* Lower Red Cab Side Wall */}
            <rect x="234" y="206" width="126" height="68" rx="6" fill="url(#ct-train-red)" />

            {/* Main Vibrant Red Locomotive Chassis & Rounded Front Bumper */}
            <path
              d="M72 264 Q72 252 86 252 L364 252 Q374 252 374 264 L374 316 L76 316 Q66 300 72 264 Z"
              fill="url(#ct-train-red)"
            />
            {/* Subtle golden specular highlight stripe */}
            <rect x="92" y="294" width="268" height="4" rx="2" fill="#ff756b" opacity="0.45" />
            {/* Warm Brass Headlamp on Locomotive Nose */}
            <rect x="70" y="263" width="14" height="18" rx="4" fill="#d97706" />
            <ellipse cx="72" cy="272" rx="4.5" ry="7.5" fill="url(#ct-headlight-bulb)" />

            {/* Thick Dripping White Snow Frosting Over Locomotive Hood & Cab Window Sill */}
            <path
              d="M72 256 C78 242 96 244 108 246 C122 242 142 244 156 246 C172 242 186 246 190 256
               C188 272 178 276 174 264 C168 278 158 286 153 272 C146 280 138 272 132 266
               C126 284 114 286 110 270 C102 278 94 272 90 264 C84 274 74 270 72 256 Z"
              fill="url(#ct-snow-frost)"
            />
            <path
              d="M230 206 C244 196 276 198 298 198 C322 198 352 196 364 206
               C366 220 356 224 351 214 C346 232 336 236 331 220 C324 228 314 224 308 216
               C300 242 288 244 283 222 C274 232 264 226 258 216 C250 230 236 226 230 206 Z"
              fill="url(#ct-snow-frost)"
            />
            {/* Rear vertical snow cap on back ledge */}
            <path
              d="M342 252 C352 244 374 246 378 258 C380 272 372 282 366 268 C358 274 348 268 342 252 Z"
              fill="url(#ct-snow-frost)"
            />

            {/* Green Undercarriage Rail */}
            <rect x="76" y="314" width="302" height="14" rx="5" fill="url(#ct-train-green)" />

            {/* Dark-Mode Fairy Lights Draped Across Locomotive Red Body & Cab */}
            <FairyStringLights
              wirePath="M90 282 Q144 298 200 284 M242 242 Q298 258 356 242"
              bulbs={[
                { x: 108, y: 288, color: '#ffd166' },
                { x: 145, y: 292, color: '#fef08a', alt: true },
                { x: 184, y: 288, color: '#86efac' },
                { x: 266, y: 250, color: '#ffd166', alt: true },
                { x: 298, y: 253, color: '#93c5fd' },
                { x: 332, y: 250, color: '#ffd166', alt: true },
              ]}
            />

            {/* Three Synchronized Red Spoked Wheels */}
            <SpokedWheel cx={114} cy={340} r={25} animClass="ct-wheel-sm" />
            <SpokedWheel cx={196} cy={334} r={34} animClass="ct-wheel-md" />
            <SpokedWheel cx={296} cy={324} r={44} animClass="ct-wheel-lg" />
          </g>

          {boostedCarriage === 1 ? <SparkleBurst cx={292} cy={88} nonce={boostNonce} /> : null}
        </g>

        {/* ===================================================================
          CARRIAGE 2 — REINDEER, WRAPPED GIFTS & PENGUIN
      =================================================================== */}
        <g
          role="button"
          tabIndex={0}
          aria-label={labels.carriageReindeerAria}
          data-carriage="2"
          onMouseEnter={() => onInteractCarriage(2)}
          onClick={() => onInteractCarriage(2)}
          onKeyDown={(e) => handleCarriageKeyDown(e, 2, onInteractCarriage)}
          className={`ct-carriage-hit${boostedCarriage === 2 ? ' ct-carriage-boosted' : ''}`}
        >
          <g className="ct-car-bounce-2">
            <ellipse cx="523" cy="328" rx="94" ry="10" fill="rgba(15,23,42,0.15)" />
            {/* Wrapped Christmas Gift Pile (Behind Reindeer & Penguin) */}
            <g>
              {/* Golden Gift Box */}
              <g transform="translate(524, 186) rotate(-10)">
                <rect x="-20" y="-22" width="40" height="44" rx="4" fill="#fbbf24" />
                <rect x="-4.5" y="-22" width="9" height="44" fill="#dc2626" />
                <rect x="-20" y="-5" width="40" height="9" fill="#dc2626" />
                <path
                  d="M0 -22 C-12 -34 -18 -20 -4 -22 M0 -22 C12 -34 18 -20 4 -22"
                  fill="none"
                  stroke="#dc2626"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </g>
              {/* Emerald Gift Box */}
              <g transform="translate(556, 174) rotate(8)">
                <rect x="-18" y="-20" width="36" height="40" rx="4" fill="#22c55e" />
                <rect x="-4" y="-20" width="8" height="40" fill="#fde047" />
                <rect x="-18" y="-4" width="36" height="8" fill="#fde047" />
                <path
                  d="M0 -20 C-10 -30 -14 -18 -3 -20 M0 -20 C10 -30 14 -18 3 -20"
                  fill="none"
                  stroke="#fde047"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              </g>
              {/* Deep Blue & Coral Front Gifts */}
              <g transform="translate(504, 212) rotate(-5)">
                <rect x="-16" y="-16" width="32" height="32" rx="3" fill="#2563eb" />
                <rect x="-3.5" y="-16" width="7" height="32" fill="#facc15" />
              </g>
              <g transform="translate(544, 216) rotate(4)">
                <rect x="-22" y="-16" width="44" height="32" rx="4" fill="#f97316" />
                <rect x="-4" y="-16" width="8" height="32" fill="#fef08a" />
              </g>
            </g>

            {/* === REINDEER (Left Side of Carriage 2) === */}
            <g>
              {/* Torso */}
              <ellipse cx="470" cy="224" rx="28" ry="30" fill="url(#ct-reindeer-fur)" />
              <ellipse cx="470" cy="230" rx="16" ry="20" fill="#f7dfc2" />

              {/* Reindeer Left & Right Waving Forelegs */}
              <g transform="translate(448, 212)">
                <g className="ct-arm-wave-left">
                  <path
                    d="M0 0 Q-16 -12 -22 -24"
                    fill="none"
                    stroke="#c88346"
                    strokeWidth="10.5"
                    strokeLinecap="round"
                  />
                  <circle cx="-23" cy="-26" r="5.5" fill="#6b3b18" />
                </g>
              </g>
              <g transform="translate(492, 212)">
                <g className="ct-arm-wave-right">
                  <path
                    d="M0 0 Q15 -10 21 -22"
                    fill="none"
                    stroke="#c88346"
                    strokeWidth="10.5"
                    strokeLinecap="round"
                  />
                  <circle cx="22" cy="-24" r="5.5" fill="#6b3b18" />
                </g>
              </g>

              {/* Festive Green Neck Scarf & Bow */}
              <path
                d="M446 200 Q470 214 494 200 Q490 218 470 220 Q450 218 446 200 Z"
                fill="#22a846"
              />
              <ellipse
                cx="460"
                cy="212"
                rx="10"
                ry="6"
                transform="rotate(-18 460 212)"
                fill="#2fd15a"
              />
              <ellipse
                cx="480"
                cy="212"
                rx="10"
                ry="6"
                transform="rotate(18 480 212)"
                fill="#2fd15a"
              />
              <circle cx="470" cy="212" r="5" fill="#1b7e34" />

              {/* Reindeer Head & Antlers (neck pivot at 470, 198) */}
              <g transform="translate(470, 198)">
                <g className="ct-head-bob-alt">
                  {/* Expressive Branching Chestnut Antlers */}
                  <g
                    fill="none"
                    stroke="#6d3d19"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M-14 -48 C-26 -72 -38 -88 -42 -114 M-28 -80 L-46 -86 M-34 -96 L-22 -106" />
                    <path d="M14 -48 C26 -72 38 -88 42 -114 M28 -80 L46 -86 M34 -96 L22 -106" />
                  </g>
                  {/* Cute Ears */}
                  <ellipse
                    cx="-27"
                    cy="-42"
                    rx="11"
                    ry="6.5"
                    transform="rotate(-26 -27 -42)"
                    fill="#c98548"
                  />
                  <ellipse
                    cx="-27"
                    cy="-42"
                    rx="6"
                    ry="3.2"
                    transform="rotate(-26 -27 -42)"
                    fill="#f9b5a6"
                  />
                  <ellipse
                    cx="27"
                    cy="-42"
                    rx="11"
                    ry="6.5"
                    transform="rotate(26 27 -42)"
                    fill="#c98548"
                  />
                  <ellipse
                    cx="27"
                    cy="-42"
                    rx="6"
                    ry="3.2"
                    transform="rotate(26 27 -42)"
                    fill="#f9b5a6"
                  />

                  {/* Head & Creamy Muzzle */}
                  <ellipse cx="0" cy="-26" rx="25" ry="27" fill="url(#ct-reindeer-fur)" />
                  <ellipse cx="0" cy="-14" rx="20" ry="15" fill="#f7dfc2" />

                  {/* Sparkling Eyes */}
                  <g className="ct-blink-b">
                    <circle cx="-10" cy="-32" r="3.4" fill="#1e1b18" />
                    <circle cx="-11" cy="-33.2" r="1.2" fill="#ffffff" />
                    <circle cx="10" cy="-32" r="3.4" fill="#1e1b18" />
                    <circle cx="9" cy="-33.2" r="1.2" fill="#ffffff" />
                  </g>
                  {/* Rosy cheeks */}
                  <ellipse cx="-16" cy="-22" rx="4.5" ry="3" fill="#ff8f8f" opacity="0.55" />
                  <ellipse cx="16" cy="-22" rx="4.5" ry="3" fill="#ff8f8f" opacity="0.55" />
                  {/* Big Glossy Red Rudolph Nose */}
                  <ellipse cx="0" cy="-20" rx="8.5" ry="6.8" fill="#e61c17" />
                  <ellipse cx="-2.5" cy="-22.2" rx="2.8" ry="1.8" fill="#ff9e99" opacity="0.8" />
                  {/* Joyful Open Smile */}
                  <path d="M-8 -8 Q0 2 8 -8 Z" fill="#521212" />
                </g>
              </g>
            </g>

            {/* === PENGUIN (Right Side of Carriage 2) === */}
            <g>
              {/* Flippers Rigged at Shoulders */}
              <g transform="translate(566, 214)">
                <g className="ct-flipper-left">
                  <ellipse
                    cx="-12"
                    cy="-6"
                    rx="15"
                    ry="6.5"
                    transform="rotate(28 -12 -6)"
                    fill="url(#ct-penguin-coat)"
                  />
                </g>
              </g>
              <g transform="translate(610, 214)">
                <g className="ct-flipper-right">
                  <ellipse
                    cx="12"
                    cy="-6"
                    rx="15"
                    ry="6.5"
                    transform="rotate(-28 12 -6)"
                    fill="url(#ct-penguin-coat)"
                  />
                </g>
              </g>

              {/* Plump Penguin Body & White Belly */}
              <ellipse cx="588" cy="214" rx="27" ry="36" fill="url(#ct-penguin-coat)" />
              <ellipse cx="588" cy="224" rx="19" ry="24" fill="#f8fafc" />
              {/* Heart-shaped White Face Mask */}
              <circle cx="580" cy="193" r="10.5" fill="#f8fafc" />
              <circle cx="596" cy="193" r="10.5" fill="#f8fafc" />
              <ellipse cx="588" cy="200" rx="15" ry="10" fill="#f8fafc" />

              {/* Cute Eyes, Rosy Cheeks & Orange Beak */}
              <g className="ct-blink-a">
                <circle cx="580" cy="192" r="2.8" fill="#111827" />
                <circle cx="579.2" cy="191.1" r="1" fill="#ffffff" />
                <circle cx="596" cy="192" r="2.8" fill="#111827" />
                <circle cx="595.2" cy="191.1" r="1" fill="#ffffff" />
              </g>
              <ellipse cx="574" cy="198" rx="3.8" ry="2.4" fill="#ff9494" opacity="0.6" />
              <ellipse cx="602" cy="198" rx="3.8" ry="2.4" fill="#ff9494" opacity="0.6" />
              <polygon points="582,197 594,197 588,206" fill="#f59e0b" />

              {/* Cozy Red-and-White Striped Scarf */}
              <path d="M565 208 Q588 219 611 208 L609 220 Q588 230 567 220 Z" fill="#dc2626" />
              <g stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round">
                <line x1="574" y1="212" x2="572" y2="221" />
                <line x1="585" y1="215" x2="584" y2="224" />
                <line x1="596" y1="215" x2="597" y2="224" />
                <line x1="605" y1="212" x2="607" y2="220" />
              </g>
              {/* Dangling Scarf Tail */}
              <path d="M597 218 L607 244 L596 246 L588 222 Z" fill="#dc2626" />
              <line x1="592" y1="229" x2="602" y2="227" stroke="#ffffff" strokeWidth="3" />
              <line x1="595" y1="238" x2="605" y2="236" stroke="#ffffff" strokeWidth="3" />

              {/* Adorable Red-and-White Penguin Beanie */}
              <path d="M565 182 C568 158 608 158 611 182 Z" fill="url(#ct-train-red)" />
              <rect x="562" y="177" width="52" height="10" rx="5" fill="url(#ct-snow-body)" />
              <circle cx="588" cy="157" r="6.5" fill="url(#ct-snow-body)" />
            </g>

            {/* Carriage 2 Red Wagon Body & Undercarriage */}
            <polygon points="424,244 624,248 616,314 432,312" fill="url(#ct-train-red)" />
            <polygon points="432,296 616,298 615,314 432,312" fill="#990d0b" opacity="0.28" />
            <rect x="424" y="310" width="198" height="13" rx="5" fill="url(#ct-train-green)" />

            {/* Dripping White Snow Frosting Along Wagon Rim */}
            <path
              d="M418 242 C436 234 468 236 522 238 C576 240 612 238 628 246
               C630 264 622 280 617 264 C612 278 602 278 598 260 C592 274 584 268 578 258
               C572 276 560 278 556 260 C548 268 538 264 532 256 C524 276 512 278 507 258
               C498 268 486 264 478 256 C470 280 458 282 453 260 C444 270 434 266 428 256
               C422 268 416 260 418 242 Z"
              fill="url(#ct-snow-frost)"
            />

            {/* Dark-Mode Fairy String Lights Draped Across Crimson Wagon Wall */}
            <FairyStringLights
              wirePath="M434 276 Q482 296 528 280 Q574 296 616 280"
              bulbs={[
                { x: 456, y: 286, color: '#ffd166' },
                { x: 492, y: 290, color: '#93c5fd', alt: true },
                { x: 528, y: 282, color: '#fef08a' },
                { x: 564, y: 290, color: '#86efac', alt: true },
                { x: 598, y: 286, color: '#ffd166' },
              ]}
            />

            {/* Two Synchronized Wagon Wheels */}
            <SpokedWheel cx={466} cy={336} r={31} animClass="ct-wheel-wagon" />
            <SpokedWheel cx={576} cy={336} r={31} animClass="ct-wheel-wagon" />
          </g>

          {boostedCarriage === 2 ? <SparkleBurst cx={526} cy={120} nonce={boostNonce} /> : null}
        </g>

        {/* ===================================================================
          CARRIAGE 3 — CHRISTMAS ELF & POLAR BEAR
      =================================================================== */}
        <g
          role="button"
          tabIndex={0}
          aria-label={labels.carriageElfBearAria}
          data-carriage="3"
          onMouseEnter={() => onInteractCarriage(3)}
          onClick={() => onInteractCarriage(3)}
          onKeyDown={(e) => handleCarriageKeyDown(e, 3, onInteractCarriage)}
          className={`ct-carriage-hit${boostedCarriage === 3 ? ' ct-carriage-boosted' : ''}`}
        >
          <g className="ct-car-bounce-3">
            <ellipse cx="775" cy="328" rx="96" ry="10" fill="rgba(15,23,42,0.15)" />
            <g transform="rotate(-2 776 310)">
              {/* === CHRISTMAS ELF (Left Half of Carriage 3) === */}
              <g>
                {/* Elf Tunic */}
                <path d="M694 198 L748 198 L758 248 L684 248 Z" fill="url(#ct-train-green)" />
                {/* Scalloped Red Elf Collar */}
                <polygon points="694,198 708,216 721,202 734,216 748,198" fill="#e61c17" />
                <circle cx="721" cy="224" r="3.4" fill="#fde047" />
                <circle cx="721" cy="236" r="3.4" fill="#fde047" />

                {/* Elf Left Arm Outstretched Waving (shoulder pivot 696, 206) */}
                <g transform="translate(696, 206)">
                  <g className="ct-arm-wave-elf-left">
                    <path
                      d="M0 0 Q-20 -2 -36 -10"
                      fill="none"
                      stroke="#2d8e4c"
                      strokeWidth="13"
                      strokeLinecap="round"
                    />
                    <circle cx="-32" cy="-8" r="7" fill="#e61c17" />
                    <circle cx="-41" cy="-12" r="7.5" fill="url(#ct-skin-warm)" />
                  </g>
                </g>

                {/* Elf Right Arm Outstretched Waving (shoulder pivot 746, 206) */}
                <g transform="translate(746, 206)">
                  <g className="ct-arm-wave-elf-right">
                    <path
                      d="M0 0 Q18 -6 32 -16"
                      fill="none"
                      stroke="#2d8e4c"
                      strokeWidth="13"
                      strokeLinecap="round"
                    />
                    <circle cx="28" cy="-13" r="7" fill="#e61c17" />
                    <circle cx="37" cy="-19" r="7.5" fill="url(#ct-skin-warm)" />
                  </g>
                </g>

                {/* Elf Head (neck pivot 721, 196) */}
                <g transform="translate(721, 196)">
                  <g className="ct-head-bob">
                    {/* Cute Pointed Elf Ears */}
                    <polygon points="-24,-30 -40,-38 -25,-18" fill="#f7b993" />
                    <polygon points="24,-30 40,-38 25,-18" fill="#f7b993" />
                    {/* Round Warm Face */}
                    <circle cx="0" cy="-26" r="26" fill="url(#ct-skin-warm)" />
                    {/* Chestnut Hair Fringe */}
                    <path
                      d="M-24 -36 Q-14 -44 -4 -36 Q6 -44 16 -36 Q22 -42 24 -34 L24 -46 L-24 -46 Z"
                      fill="#6b3e26"
                    />
                    {/* Sparkling Eyes */}
                    <g className="ct-blink-b">
                      <circle cx="-9.5" cy="-26" r="3.2" fill="#1f1b18" />
                      <circle cx="-10.5" cy="-27.2" r="1.1" fill="#ffffff" />
                      <circle cx="9.5" cy="-26" r="3.2" fill="#1f1b18" />
                      <circle cx="8.5" cy="-27.2" r="1.1" fill="#ffffff" />
                    </g>
                    {/* Rosy Cheeks & Happy Laugh */}
                    <ellipse cx="-16" cy="-19" rx="5" ry="3.2" fill="#ff8585" opacity="0.65" />
                    <ellipse cx="16" cy="-19" rx="5" ry="3.2" fill="#ff8585" opacity="0.65" />
                    <path d="M-9 -12 Q0 0 9 -12 Z" fill="#521212" />
                    <ellipse cx="0" cy="-8" rx="4.5" ry="2.2" fill="#fb7185" />
                    {/* Green & Red Elf Hat with Golden Pom-Pom */}
                    <path
                      d="M-26 -42 C-20 -72 16 -76 28 -50 C34 -46 38 -52 36 -58"
                      fill="url(#ct-train-green)"
                    />
                    <path
                      d="M-29 -40 Q0 -50 29 -40 L26 -32 Q0 -40 -26 -32 Z"
                      fill="url(#ct-train-red)"
                    />
                    <path
                      d="M-24 -35 Q0 -42 24 -35"
                      fill="none"
                      stroke="#fde047"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <circle cx="34" cy="-58" r="5.5" fill="#fde047" />
                  </g>
                </g>
              </g>

              {/* === POLAR BEAR (Right Half of Carriage 3, Tall Arm Waving Hello!) === */}
              <g>
                {/* Tall Raised Right Waving Arm (viewer's right, shoulder pivot at 846, 174) */}
                <g transform="translate(846, 174)">
                  <g className="ct-arm-wave-bear">
                    <path
                      d="M0 0 C14 -12 24 -34 32 -52"
                      fill="none"
                      stroke="#f8fbff"
                      strokeWidth="22"
                      strokeLinecap="round"
                    />
                    <path
                      d="M0 0 C14 -12 24 -34 32 -52"
                      fill="none"
                      stroke="#d7e6f5"
                      strokeWidth="22"
                      strokeLinecap="round"
                      opacity="0.22"
                    />
                    {/* Soft paw pads */}
                    <circle cx="32" cy="-53" r="6" fill="#fbcfe8" opacity="0.55" />
                  </g>
                </g>

                {/* Left Resting Paw */}
                <ellipse
                  cx="786"
                  cy="196"
                  rx="13"
                  ry="20"
                  transform="rotate(14 786 196)"
                  fill="url(#ct-snow-body)"
                />

                {/* Plump Friendly Polar Bear Torso */}
                <ellipse cx="822" cy="198" rx="40" ry="50" fill="url(#ct-snow-body)" />

                {/* Polar Bear Head (neck pivot 822, 152) */}
                <g transform="translate(822, 152)">
                  <g className="ct-head-bob-alt">
                    {/* Cute Round Bear Ears */}
                    <circle cx="-22" cy="-42" r="9.5" fill="url(#ct-snow-body)" />
                    <circle cx="-22" cy="-42" r="5" fill="#fbcfe8" />
                    <circle cx="22" cy="-42" r="9.5" fill="url(#ct-snow-body)" />
                    <circle cx="22" cy="-42" r="5" fill="#fbcfe8" />
                    {/* Round Bear Head */}
                    <ellipse cx="0" cy="-22" rx="28" ry="26" fill="url(#ct-snow-body)" />
                    {/* Snout */}
                    <ellipse cx="0" cy="-13" rx="12" ry="9.5" fill="#ffffff" />
                    {/* Sparkling Eyes */}
                    <g className="ct-blink-a">
                      <circle cx="-11" cy="-26" r="3" fill="#1e293b" />
                      <circle cx="-12" cy="-27" r="1" fill="#ffffff" />
                      <circle cx="11" cy="-26" r="3" fill="#1e293b" />
                      <circle cx="10" cy="-27" r="1" fill="#ffffff" />
                    </g>
                    {/* Rosy Cheeks, Dark Button Nose & Happy Smile */}
                    <ellipse cx="-18" cy="-18" rx="4.5" ry="2.8" fill="#fda4af" opacity="0.55" />
                    <ellipse cx="18" cy="-18" rx="4.5" ry="2.8" fill="#fda4af" opacity="0.55" />
                    <ellipse cx="0" cy="-17" rx="5.2" ry="3.8" fill="#1f2937" />
                    <path
                      d="M-6 -9 Q0 -4 6 -9"
                      fill="none"
                      stroke="#1f2937"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />

                    {/* Red-and-White Candy-Striped Conical Party/Santa Hat */}
                    <polygon points="-18,-44 18,-44 0,-84" fill="#ffffff" />
                    <path d="M-15,-51 L15,-51 L12,-58 L-12,-58 Z" fill="#e61c17" />
                    <path d="M-9,-65 L9,-65 L6,-72 L-6,-72 Z" fill="#e61c17" />
                    <circle cx="0" cy="-86" r="5.5" fill="#ffffff" />
                  </g>
                </g>

                {/* Cozy Bright Red Scarf with Two Trailing Ends */}
                <path
                  d="M788 158 Q822 174 854 158 L851 171 Q822 186 791 171 Z"
                  fill="url(#ct-train-red)"
                />
                <path d="M798 168 L784 214 L796 216 L808 174 Z" fill="#dc2626" />
                <path d="M806 172 L800 218 L812 218 L816 174 Z" fill="#b91c1c" />
              </g>

              {/* Carriage 3 Red Wagon Body & Undercarriage */}
              <polygon points="670,248 880,242 872,308 678,314" fill="url(#ct-train-red)" />
              <polygon points="678,298 873,292 872,308 678,314" fill="#990d0b" opacity="0.28" />
              <rect x="670" y="309" width="208" height="13" rx="5" fill="url(#ct-train-green)" />

              {/* Thick Dripping White Snow Frosting */}
              <path
                d="M664 246 C684 238 726 238 776 236 C828 234 866 234 886 242
                 C888 262 880 278 874 260 C868 274 858 274 852 256 C844 268 834 262 826 254
                 C818 274 806 276 800 256 C790 266 780 262 772 254 C764 276 750 278 745 258
                 C736 268 724 264 716 256 C708 282 694 284 689 262 C680 270 672 266 664 246 Z"
                fill="url(#ct-snow-frost)"
              />

              {/* Dark-Mode Fairy String Lights Draped Across Crimson Wagon Wall */}
              <FairyStringLights
                wirePath="M680 278 Q728 298 776 280 Q826 296 870 276"
                bulbs={[
                  { x: 704, y: 288, color: '#fef08a' },
                  { x: 740, y: 291, color: '#ffd166', alt: true },
                  { x: 776, y: 282, color: '#86efac' },
                  { x: 814, y: 290, color: '#ffd166', alt: true },
                  { x: 850, y: 284, color: '#93c5fd' },
                ]}
              />
            </g>

            {/* Two Synchronized Wagon Wheels */}
            <SpokedWheel cx={718} cy={336} r={31} animClass="ct-wheel-wagon" />
            <SpokedWheel cx={832} cy={328} r={31} animClass="ct-wheel-wagon" />
          </g>

          {boostedCarriage === 3 ? <SparkleBurst cx={782} cy={88} nonce={boostNonce} /> : null}
        </g>

        {/* ===================================================================
          CARRIAGE 4 — TWO SNOWMEN (RIGHTMOST)
      =================================================================== */}
        <g
          role="button"
          tabIndex={0}
          aria-label={labels.carriageSnowmenAria}
          data-carriage="4"
          onMouseEnter={() => onInteractCarriage(4)}
          onClick={() => onInteractCarriage(4)}
          onKeyDown={(e) => handleCarriageKeyDown(e, 4, onInteractCarriage)}
          className={`ct-carriage-hit${boostedCarriage === 4 ? ' ct-carriage-boosted' : ''}`}
        >
          <g className="ct-car-bounce-4">
            <ellipse cx="1029" cy="328" rx="96" ry="10" fill="rgba(15,23,42,0.15)" />
            <g transform="rotate(1.6 1028 310)">
              {/* === LEFT SNOWMAN (Black Top Hat Gentleman, facing slightly right) === */}
              <g transform="translate(982, 240)">
                <g className="ct-snowman-sway-a">
                  {/* Twig Stick Arms */}
                  <g stroke="#5c361a" strokeWidth="3.5" strokeLinecap="round">
                    <path d="M-26 -42 L-50 -20 M-42 -28 L-52 -32" />
                    <path d="M24 -44 L40 -54 M34 -50 L40 -58" />
                  </g>
                  {/* Stacked Snowballs */}
                  <ellipse cx="0" cy="-22" rx="34" ry="30" fill="url(#ct-snow-body)" />
                  <ellipse cx="0" cy="-64" rx="28" ry="26" fill="url(#ct-snow-body)" />
                  <circle cx="0" cy="-104" r="22" fill="url(#ct-snow-body)" />

                  {/* Green-and-Red Striped Tie / Scarf */}
                  <path d="M-20 -84 Q0 -74 20 -84 L18 -76 Q0 -68 -18 -76 Z" fill="#228b3e" />
                  <path d="M2 -76 L14 -36 L4 -32 L-4 -74 Z" fill="#228b3e" />
                  <line x1="0" y1="-64" x2="8" y2="-67" stroke="#e61c17" strokeWidth="4" />
                  <line x1="3" y1="-52" x2="11" y2="-55" stroke="#e61c17" strokeWidth="4" />
                  <line x1="6" y1="-41" x2="13" y2="-44" stroke="#e61c17" strokeWidth="4" />

                  {/* Coal Eyes, Rosy Cheek, Smile & Orange Carrot Nose Pointing Right */}
                  <circle cx="-6" cy="-109" r="2.6" fill="#1e293b" />
                  <circle cx="8" cy="-109" r="2.6" fill="#1e293b" />
                  <ellipse cx="-11" cy="-102" rx="3.8" ry="2.4" fill="#fca5a5" opacity="0.65" />
                  <path
                    d="M-5 -96 Q3 -91 10 -97"
                    fill="none"
                    stroke="#1e293b"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                  />
                  <polygon points="3,-105 24,-101 3,-99" fill="#f97316" />

                  {/* Glossy Black Top Hat */}
                  <g transform="translate(-2, -124) rotate(-9)">
                    <ellipse cx="0" cy="4" rx="28" ry="6.5" fill="url(#ct-tophat-black)" />
                    <path d="M-19 2 L-16 -34 Q0 -38 16 -34 L19 2 Z" fill="url(#ct-tophat-black)" />
                    <rect x="-17.5" y="-8" width="35" height="7" rx="2" fill="#334155" />
                  </g>
                </g>
              </g>

              {/* === RIGHT SNOWMAN (Red Knit Beanie Friend, facing slightly left) === */}
              <g transform="translate(1070, 242)">
                <g className="ct-snowman-sway-b">
                  {/* Twig Stick Arms */}
                  <g stroke="#5c361a" strokeWidth="3.5" strokeLinecap="round">
                    <path d="M-24 -42 L-44 -56" />
                    <path d="M26 -42 L48 -18 M40 -26 L50 -29" />
                  </g>
                  {/* Stacked Snowballs */}
                  <ellipse cx="0" cy="-22" rx="33" ry="28" fill="url(#ct-snow-body)" />
                  <ellipse cx="0" cy="-60" rx="27" ry="24" fill="url(#ct-snow-body)" />
                  <circle cx="0" cy="-96" r="21" fill="url(#ct-snow-body)" />
                  {/* Three Coal Buttons (matching reference image) */}
                  <circle cx="-2" cy="-58" r="2.7" fill="#1e293b" />
                  <circle cx="-2" cy="-46" r="2.7" fill="#1e293b" />
                  <circle cx="-2" cy="-34" r="2.7" fill="#1e293b" />

                  {/* Cozy Red-and-White Striped Scarf */}
                  <path d="M-21 -78 Q0 -68 21 -78 L19 -69 Q0 -60 -19 -69 Z" fill="#dc2626" />
                  <path d="M-16 -72 L-24 -36 L-12 -34 L-6 -70 Z" fill="#dc2626" />
                  <path d="M12 -72 L20 -34 L9 -32 L3 -70 Z" fill="#b91c1c" />
                  <g stroke="#ffffff" strokeWidth="2.8">
                    <line x1="-18" y1="-58" x2="-10" y2="-56" />
                    <line x1="-21" y1="-46" x2="-13" y2="-44" />
                    <line x1="7" y1="-56" x2="15" y2="-58" />
                    <line x1="9" y1="-44" x2="18" y2="-46" />
                  </g>

                  {/* Coal Eyes, Smile & Orange Carrot Nose Pointing Left */}
                  <circle cx="-8" cy="-100" r="2.6" fill="#1e293b" />
                  <circle cx="6" cy="-100" r="2.6" fill="#1e293b" />
                  <ellipse cx="11" cy="-94" rx="3.8" ry="2.4" fill="#fca5a5" opacity="0.65" />
                  <path
                    d="M-10 -89 Q-2 -84 6 -89"
                    fill="none"
                    stroke="#1e293b"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                  />
                  <polygon points="-3,-97 -23,-93 -3,-91" fill="#f97316" />

                  {/* Red-and-White Winter Knit Beanie */}
                  <g transform="translate(2, -112) rotate(8)">
                    <path d="M-22 2 C-20 -24 20 -24 22 2 Z" fill="url(#ct-train-red)" />
                    <path
                      d="M-19 -8 Q0 -12 19 -8"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                    />
                    <rect
                      x="-24"
                      y="-2"
                      width="48"
                      height="9.5"
                      rx="4.8"
                      fill="url(#ct-snow-body)"
                    />
                    <circle cx="0" cy="-22" r="6" fill="url(#ct-snow-body)" />
                  </g>
                </g>
              </g>

              {/* Carriage 4 Red Wagon Body & Undercarriage */}
              <polygon points="926,242 1134,248 1126,314 934,308" fill="url(#ct-train-red)" />
              <polygon points="934,292 1127,298 1126,314 934,308" fill="#990d0b" opacity="0.28" />
              <rect x="926" y="309" width="206" height="13" rx="5" fill="url(#ct-train-green)" />

              {/* Thick Dripping White Snow Frosting */}
              <path
                d="M920 240 C940 232 980 234 1030 236 C1082 238 1120 240 1140 248
                 C1142 266 1134 282 1128 264 C1122 278 1112 276 1106 260 C1098 272 1088 266 1080 258
                 C1072 276 1060 278 1054 258 C1044 268 1034 264 1026 256 C1018 278 1004 280 999 258
                 C990 268 978 264 970 256 C962 280 948 282 943 260 C934 268 926 262 920 240 Z"
                fill="url(#ct-snow-frost)"
              />

              {/* Dark-Mode Fairy String Lights Draped Across Crimson Wagon Wall */}
              <FairyStringLights
                wirePath="M936 276 Q984 296 1030 280 Q1078 298 1124 282"
                bulbs={[
                  { x: 960, y: 286, color: '#ffd166' },
                  { x: 996, y: 290, color: '#86efac', alt: true },
                  { x: 1032, y: 282, color: '#ffd166' },
                  { x: 1068, y: 291, color: '#fef08a', alt: true },
                  { x: 1104, y: 288, color: '#93c5fd' },
                ]}
              />
            </g>

            {/* Two Synchronized Wagon Wheels */}
            <SpokedWheel cx={974} cy={331} r={31} animClass="ct-wheel-wagon" />
            <SpokedWheel cx={1084} cy={338} r={31} animClass="ct-wheel-wagon" />
          </g>

          {boostedCarriage === 4 ? <SparkleBurst cx={1028} cy={88} nonce={boostNonce} /> : null}
        </g>
      </g>
    </svg>
  );
}
