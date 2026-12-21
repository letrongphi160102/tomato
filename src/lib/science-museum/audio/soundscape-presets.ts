import type { AudioPresetId } from '@/lib/science-museum/types';

export type NoiseColor = 'pink' | 'brown';

export type NoiseBedFilterType = 'lowpass' | 'bandpass' | 'highpass';

export interface NoiseBedLayerConfig {
  readonly noise: NoiseColor;
  readonly filterType: NoiseBedFilterType;
  /** Center or cutoff frequency in Hz. */
  readonly frequencyHz: number;
  /** Filter resonance Q. */
  readonly q: number;
  /** Steady base gain before master balance and compressor. */
  readonly gain: number;
  /** Slow organic LFO rate in Hz modulating filter cutoff (and optionally gain). */
  readonly lfoRateHz: number;
  /** Filter cutoff LFO modulation depth in Hz. */
  readonly lfoFilterDepthHz: number;
  /** Optional amplitude swell modulation depth (must remain < gain to prevent inversion). */
  readonly lfoGainDepth?: number;
  /** Optional stereo panning bias (-1..1). */
  readonly pan?: number;
  /** When true, shapes the LFO with a triangle waveform for steady rhythmic steam pulses. */
  readonly rhythmicPulse?: boolean;
}

export interface HarmonicVoiceConfig {
  readonly frequencyHz: number;
  readonly waveform: 'sine' | 'triangle' | 'sawtooth';
  /** Fine pitch detune in cents for organic chorus warmth. */
  readonly detuneCents: number;
  readonly gain: number;
  readonly pan?: number;
}

export interface HarmonicPadConfig {
  readonly lowpassHz: number;
  readonly lowpassQ: number;
  readonly lfoRateHz: number;
  readonly lfoFilterDepthHz: number;
  readonly gain: number;
  readonly voices: readonly HarmonicVoiceConfig[];
}

export type MicroEventKind =
  | 'cosmic-shimmer'
  | 'bubble-pop'
  | 'swamp-plink'
  | 'branch-creak'
  | 'savanna-gust'
  | 'campfire-crackle'
  | 'blizzard-howl'
  | 'cave-drip'
  | 'river-shimmer'
  | 'steam-puff'
  | 'city-pulse';

export interface FeedbackDelayConfig {
  readonly delaySeconds: number;
  readonly feedbackGain: number;
  readonly dampingHz: number;
  readonly wetGain: number;
}

export interface MicroEventConfig {
  readonly kind: MicroEventKind;
  readonly minIntervalMs: number;
  readonly maxIntervalMs: number;
  readonly gain: number;
  readonly maxConcurrent: number;
  readonly stereoSpread: number;
  /** Optional dedicated feedback delay line inside the biome sub-graph (used for cave stone echo). */
  readonly delay?: FeedbackDelayConfig;
}

export interface SoundscapePreset {
  readonly id: AudioPresetId;
  /** Overall trim multiplier balancing perceived loudness across all 11 biomes. */
  readonly masterBalance: number;
  readonly beds: readonly NoiseBedLayerConfig[];
  readonly harmonicPad?: HarmonicPadConfig;
  readonly microEvent: MicroEventConfig;
}

export interface StrataWakeCueVoiceConfig {
  readonly frequencyHz: number;
  readonly waveform: 'sine' | 'triangle';
  readonly detuneCents: number;
  readonly gain: number;
  readonly delaySeconds: number;
  readonly attackSeconds: number;
  readonly releaseSeconds: number;
  readonly pan: number;
}

export interface StrataWakeCueConfig {
  readonly lowpassHz: number;
  readonly lowpassQ: number;
  readonly totalDurationSeconds: number;
  readonly voices: readonly StrataWakeCueVoiceConfig[];
}

/**
 * Pure procedural Web Audio recipe for the delicate crystalline / bowed-string harmonic chord
 * played in sync with Act 3 of Strata-Weave (~1.25s) as the radial ground ripple awakens the era.
 */
export const STRATA_WAKE_HARMONIC_CUE: StrataWakeCueConfig = {
  lowpassHz: 2600,
  lowpassQ: 0.72,
  totalDurationSeconds: 1.85,
  voices: [
    {
      frequencyHz: 587.33,
      waveform: 'triangle',
      detuneCents: -4,
      gain: 0.032,
      delaySeconds: 0,
      attackSeconds: 0.22,
      releaseSeconds: 1.38,
      pan: -0.28,
    },
    {
      frequencyHz: 880,
      waveform: 'sine',
      detuneCents: 3,
      gain: 0.028,
      delaySeconds: 0.08,
      attackSeconds: 0.2,
      releaseSeconds: 1.42,
      pan: 0.26,
    },
    {
      frequencyHz: 1318.51,
      waveform: 'sine',
      detuneCents: -5,
      gain: 0.02,
      delaySeconds: 0.16,
      attackSeconds: 0.12,
      releaseSeconds: 1.28,
      pan: -0.42,
    },
    {
      frequencyHz: 1760,
      waveform: 'sine',
      detuneCents: 6,
      gain: 0.014,
      delaySeconds: 0.24,
      attackSeconds: 0.1,
      releaseSeconds: 1.12,
      pan: 0.44,
    },
  ],
};

export const ALL_AUDIO_PRESET_IDS: readonly AudioPresetId[] = [
  'cosmic',
  'ocean-shallow',
  'swamp',
  'forest-recovery',
  'savanna-wind',
  'campfire-night',
  'blizzard',
  'cave-echo',
  'river-village',
  'industrial-hum',
  'city-night',
];

/**
 * Pure procedural acoustic recipe table for all 11 museum soundscapes.
 * Tuned for Rich Cinematic Presence: warm harmonic foundations, stereo-spacious
 * filtered noise beds, and organic nature micro-events kept safe under mastering compression.
 */
export const SOUNDSCAPE_PRESETS: Readonly<Record<AudioPresetId, SoundscapePreset>> = {
  cosmic: {
    id: 'cosmic',
    masterBalance: 0.98,
    beds: [
      {
        noise: 'brown',
        filterType: 'lowpass',
        frequencyHz: 118,
        q: 0.78,
        gain: 0.16,
        lfoRateHz: 0.04,
        lfoFilterDepthHz: 42,
        lfoGainDepth: 0.036,
        pan: -0.1,
      },
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 1180,
        q: 0.92,
        gain: 0.052,
        lfoRateHz: 0.04,
        lfoFilterDepthHz: 340,
        lfoGainDepth: 0.015,
        pan: 0.1,
      },
    ],
    harmonicPad: {
      lowpassHz: 460,
      lowpassQ: 0.8,
      lfoRateHz: 0.04,
      lfoFilterDepthHz: 185,
      gain: 0.3,
      voices: [
        { frequencyHz: 65.41, waveform: 'sine', detuneCents: -4, gain: 0.42, pan: -0.18 },
        { frequencyHz: 98.0, waveform: 'triangle', detuneCents: 5, gain: 0.24, pan: 0.2 },
        { frequencyHz: 130.81, waveform: 'sine', detuneCents: 6, gain: 0.27, pan: -0.26 },
        { frequencyHz: 146.83, waveform: 'sine', detuneCents: -5, gain: 0.16, pan: 0.16 },
        { frequencyHz: 196.0, waveform: 'sine', detuneCents: -6, gain: 0.17, pan: 0.28 },
      ],
    },
    microEvent: {
      kind: 'cosmic-shimmer',
      minIntervalMs: 2100,
      maxIntervalMs: 4200,
      gain: 0.078,
      maxConcurrent: 3,
      stereoSpread: 0.78,
    },
  },

  'ocean-shallow': {
    id: 'ocean-shallow',
    masterBalance: 0.95,
    beds: [
      {
        noise: 'brown',
        filterType: 'lowpass',
        frequencyHz: 280,
        q: 0.85,
        gain: 0.35,
        lfoRateHz: 0.11,
        lfoFilterDepthHz: 95,
        lfoGainDepth: 0.07,
        pan: -0.1,
      },
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 540,
        q: 1.15,
        gain: 0.085,
        lfoRateHz: 0.08,
        lfoFilterDepthHz: 145,
        lfoGainDepth: 0.02,
        pan: 0.14,
      },
    ],
    harmonicPad: {
      lowpassHz: 240,
      lowpassQ: 0.7,
      lfoRateHz: 0.07,
      lfoFilterDepthHz: 50,
      gain: 0.1,
      voices: [
        { frequencyHz: 73.42, waveform: 'sine', detuneCents: -3, gain: 0.6, pan: -0.15 },
        { frequencyHz: 110.0, waveform: 'sine', detuneCents: 4, gain: 0.35, pan: 0.15 },
      ],
    },
    microEvent: {
      kind: 'bubble-pop',
      minIntervalMs: 850,
      maxIntervalMs: 2250,
      gain: 0.16,
      maxConcurrent: 4,
      stereoSpread: 0.72,
    },
  },

  swamp: {
    id: 'swamp',
    masterBalance: 0.92,
    beds: [
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 420,
        q: 1.25,
        gain: 0.24,
        lfoRateHz: 0.12,
        lfoFilterDepthHz: 125,
        lfoGainDepth: 0.05,
        pan: -0.12,
      },
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 1180,
        q: 1.75,
        gain: 0.07,
        lfoRateHz: 0.16,
        lfoFilterDepthHz: 240,
        lfoGainDepth: 0.018,
        pan: 0.16,
      },
    ],
    harmonicPad: {
      lowpassHz: 270,
      lowpassQ: 0.8,
      lfoRateHz: 0.065,
      lfoFilterDepthHz: 55,
      gain: 0.105,
      voices: [
        { frequencyHz: 82.41, waveform: 'triangle', detuneCents: -4, gain: 0.45, pan: -0.15 },
        { frequencyHz: 123.47, waveform: 'sine', detuneCents: 5, gain: 0.38, pan: 0.18 },
      ],
    },
    microEvent: {
      kind: 'swamp-plink',
      minIntervalMs: 1300,
      maxIntervalMs: 3200,
      gain: 0.13,
      maxConcurrent: 3,
      stereoSpread: 0.68,
    },
  },

  'forest-recovery': {
    id: 'forest-recovery',
    masterBalance: 0.92,
    beds: [
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 900,
        q: 0.95,
        gain: 0.24,
        lfoRateHz: 0.09,
        lfoFilterDepthHz: 280,
        lfoGainDepth: 0.065,
        pan: -0.18,
      },
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 1920,
        q: 1.3,
        gain: 0.078,
        lfoRateHz: 0.135,
        lfoFilterDepthHz: 410,
        lfoGainDepth: 0.02,
        pan: 0.22,
      },
    ],
    harmonicPad: {
      lowpassHz: 350,
      lowpassQ: 0.75,
      lfoRateHz: 0.06,
      lfoFilterDepthHz: 80,
      gain: 0.11,
      voices: [
        { frequencyHz: 98.0, waveform: 'sine', detuneCents: -3, gain: 0.52, pan: -0.2 },
        { frequencyHz: 146.83, waveform: 'sine', detuneCents: 5, gain: 0.38, pan: 0.22 },
      ],
    },
    microEvent: {
      kind: 'branch-creak',
      minIntervalMs: 2200,
      maxIntervalMs: 4900,
      gain: 0.13,
      maxConcurrent: 2,
      stereoSpread: 0.75,
    },
  },

  'savanna-wind': {
    id: 'savanna-wind',
    masterBalance: 0.92,
    beds: [
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 470,
        q: 1.45,
        gain: 0.22,
        lfoRateHz: 0.075,
        lfoFilterDepthHz: 160,
        lfoGainDepth: 0.05,
        pan: -0.26,
      },
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 610,
        q: 1.65,
        gain: 0.16,
        lfoRateHz: 0.115,
        lfoFilterDepthHz: 185,
        lfoGainDepth: 0.04,
        pan: 0.26,
      },
    ],
    harmonicPad: {
      lowpassHz: 330,
      lowpassQ: 0.75,
      lfoRateHz: 0.055,
      lfoFilterDepthHz: 75,
      gain: 0.135,
      voices: [
        { frequencyHz: 87.31, waveform: 'sine', detuneCents: -4, gain: 0.48, pan: -0.18 },
        { frequencyHz: 87.31, waveform: 'triangle', detuneCents: 5, gain: 0.22, pan: 0.12 },
        { frequencyHz: 130.81, waveform: 'sine', detuneCents: 4, gain: 0.32, pan: 0.2 },
      ],
    },
    microEvent: {
      kind: 'savanna-gust',
      minIntervalMs: 2400,
      maxIntervalMs: 5100,
      gain: 0.15,
      maxConcurrent: 2,
      stereoSpread: 0.8,
    },
  },

  'campfire-night': {
    id: 'campfire-night',
    masterBalance: 0.96,
    beds: [
      {
        noise: 'brown',
        filterType: 'lowpass',
        frequencyHz: 180,
        q: 0.9,
        gain: 0.36,
        lfoRateHz: 0.42,
        lfoFilterDepthHz: 55,
        lfoGainDepth: 0.065,
        pan: 0,
      },
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 640,
        q: 1.1,
        gain: 0.095,
        lfoRateHz: 0.085,
        lfoFilterDepthHz: 150,
        lfoGainDepth: 0.02,
        pan: 0.15,
      },
    ],
    harmonicPad: {
      lowpassHz: 310,
      lowpassQ: 0.75,
      lfoRateHz: 0.07,
      lfoFilterDepthHz: 60,
      gain: 0.115,
      voices: [
        { frequencyHz: 110.0, waveform: 'sine', detuneCents: -3, gain: 0.55, pan: -0.14 },
        { frequencyHz: 164.81, waveform: 'sine', detuneCents: 4, gain: 0.36, pan: 0.14 },
      ],
    },
    microEvent: {
      kind: 'campfire-crackle',
      minIntervalMs: 170,
      maxIntervalMs: 760,
      gain: 0.24,
      maxConcurrent: 4,
      stereoSpread: 0.58,
    },
  },

  blizzard: {
    id: 'blizzard',
    masterBalance: 0.9,
    beds: [
      {
        noise: 'brown',
        filterType: 'lowpass',
        frequencyHz: 390,
        q: 0.85,
        gain: 0.31,
        lfoRateHz: 0.17,
        lfoFilterDepthHz: 140,
        lfoGainDepth: 0.08,
        pan: -0.16,
      },
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 990,
        q: 3.3,
        gain: 0.175,
        lfoRateHz: 0.13,
        lfoFilterDepthHz: 390,
        lfoGainDepth: 0.055,
        pan: 0.2,
      },
    ],
    harmonicPad: {
      lowpassHz: 360,
      lowpassQ: 0.85,
      lfoRateHz: 0.08,
      lfoFilterDepthHz: 95,
      gain: 0.125,
      voices: [
        { frequencyHz: 73.42, waveform: 'triangle', detuneCents: -5, gain: 0.44, pan: -0.22 },
        { frequencyHz: 110.0, waveform: 'sine', detuneCents: 4, gain: 0.36, pan: 0.18 },
        { frequencyHz: 174.61, waveform: 'sine', detuneCents: -4, gain: 0.2, pan: 0.24 },
      ],
    },
    microEvent: {
      kind: 'blizzard-howl',
      minIntervalMs: 1850,
      maxIntervalMs: 4100,
      gain: 0.18,
      maxConcurrent: 3,
      stereoSpread: 0.82,
    },
  },

  'cave-echo': {
    id: 'cave-echo',
    masterBalance: 0.95,
    beds: [
      {
        noise: 'brown',
        filterType: 'lowpass',
        frequencyHz: 210,
        q: 0.85,
        gain: 0.25,
        lfoRateHz: 0.05,
        lfoFilterDepthHz: 45,
        lfoGainDepth: 0.04,
        pan: 0,
      },
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 320,
        q: 2.2,
        gain: 0.075,
        lfoRateHz: 0.07,
        lfoFilterDepthHz: 55,
        pan: 0.1,
      },
    ],
    harmonicPad: {
      lowpassHz: 270,
      lowpassQ: 0.8,
      lfoRateHz: 0.045,
      lfoFilterDepthHz: 50,
      gain: 0.13,
      voices: [
        { frequencyHz: 65.41, waveform: 'sine', detuneCents: -3, gain: 0.55, pan: -0.15 },
        { frequencyHz: 98.0, waveform: 'sine', detuneCents: 4, gain: 0.38, pan: 0.15 },
      ],
    },
    microEvent: {
      kind: 'cave-drip',
      minIntervalMs: 1650,
      maxIntervalMs: 3900,
      gain: 0.19,
      maxConcurrent: 3,
      stereoSpread: 0.62,
      delay: {
        delaySeconds: 0.26,
        feedbackGain: 0.44,
        dampingHz: 1450,
        wetGain: 0.58,
      },
    },
  },

  'river-village': {
    id: 'river-village',
    masterBalance: 0.92,
    beds: [
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 1120,
        q: 1.15,
        gain: 0.23,
        lfoRateHz: 0.29,
        lfoFilterDepthHz: 310,
        lfoGainDepth: 0.05,
        pan: -0.22,
      },
      {
        noise: 'brown',
        filterType: 'bandpass',
        frequencyHz: 460,
        q: 0.9,
        gain: 0.18,
        lfoRateHz: 0.09,
        lfoFilterDepthHz: 120,
        lfoGainDepth: 0.04,
        pan: 0.22,
      },
    ],
    harmonicPad: {
      lowpassHz: 420,
      lowpassQ: 0.75,
      lfoRateHz: 0.065,
      lfoFilterDepthHz: 95,
      gain: 0.125,
      voices: [
        { frequencyHz: 110.0, waveform: 'sine', detuneCents: -3, gain: 0.45, pan: -0.2 },
        { frequencyHz: 164.81, waveform: 'sine', detuneCents: 4, gain: 0.34, pan: 0.18 },
        { frequencyHz: 246.94, waveform: 'sine', detuneCents: -4, gain: 0.18, pan: 0.25 },
      ],
    },
    microEvent: {
      kind: 'river-shimmer',
      minIntervalMs: 950,
      maxIntervalMs: 2300,
      gain: 0.135,
      maxConcurrent: 3,
      stereoSpread: 0.72,
    },
  },

  'industrial-hum': {
    id: 'industrial-hum',
    masterBalance: 0.9,
    beds: [
      {
        noise: 'pink',
        filterType: 'lowpass',
        frequencyHz: 430,
        q: 1.2,
        gain: 0.23,
        lfoRateHz: 1.2,
        lfoFilterDepthHz: 200,
        lfoGainDepth: 0.1,
        pan: -0.1,
        rhythmicPulse: true,
      },
      {
        noise: 'brown',
        filterType: 'lowpass',
        frequencyHz: 165,
        q: 0.85,
        gain: 0.26,
        lfoRateHz: 0.24,
        lfoFilterDepthHz: 35,
        pan: 0.1,
      },
    ],
    harmonicPad: {
      lowpassHz: 390,
      lowpassQ: 0.85,
      lfoRateHz: 0.12,
      lfoFilterDepthHz: 85,
      gain: 0.16,
      voices: [
        { frequencyHz: 55.0, waveform: 'triangle', detuneCents: -3, gain: 0.42, pan: -0.16 },
        { frequencyHz: 110.0, waveform: 'sawtooth', detuneCents: 4, gain: 0.2, pan: 0.16 },
        { frequencyHz: 164.81, waveform: 'triangle', detuneCents: -5, gain: 0.26, pan: 0.22 },
      ],
    },
    microEvent: {
      kind: 'steam-puff',
      minIntervalMs: 2000,
      maxIntervalMs: 4200,
      gain: 0.14,
      maxConcurrent: 2,
      stereoSpread: 0.6,
    },
  },

  'city-night': {
    id: 'city-night',
    masterBalance: 0.94,
    beds: [
      {
        noise: 'pink',
        filterType: 'bandpass',
        frequencyHz: 840,
        q: 1.0,
        gain: 0.088,
        lfoRateHz: 0.15,
        lfoFilterDepthHz: 220,
        lfoGainDepth: 0.025,
        pan: 0,
      },
    ],
    harmonicPad: {
      lowpassHz: 920,
      lowpassQ: 0.72,
      lfoRateHz: 0.07,
      lfoFilterDepthHz: 240,
      gain: 0.27,
      voices: [
        { frequencyHz: 130.81, waveform: 'sine', detuneCents: -4, gain: 0.34, pan: -0.24 },
        { frequencyHz: 164.81, waveform: 'triangle', detuneCents: 5, gain: 0.22, pan: 0.18 },
        { frequencyHz: 196.0, waveform: 'sine', detuneCents: -3, gain: 0.24, pan: -0.14 },
        { frequencyHz: 246.94, waveform: 'sine', detuneCents: 6, gain: 0.18, pan: 0.26 },
        { frequencyHz: 293.66, waveform: 'sine', detuneCents: -5, gain: 0.14, pan: -0.28 },
      ],
    },
    microEvent: {
      kind: 'city-pulse',
      minIntervalMs: 1800,
      maxIntervalMs: 4000,
      gain: 0.08,
      maxConcurrent: 3,
      stereoSpread: 0.74,
    },
  },
};
