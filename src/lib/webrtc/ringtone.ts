import { getBrowserAudioContextConstructor } from '@/lib/audio-context';

/**
 * Gentle Web Audio API synthesizer for incoming call ringtones and outgoing ringback tones.
 * Zero external audio asset dependencies and respects browser autoplay policies.
 */
export interface RingtoneController {
  start(mode: 'incoming' | 'outgoing'): void;
  stop(): void;
}

export function createCallRingtoneController(): RingtoneController {
  let audioCtx: AudioContext | null = null;
  let intervalId: ReturnType<typeof setInterval> | null = null;

  const playBurst = (mode: 'incoming' | 'outgoing') => {
    const AudioContextCtor = getBrowserAudioContextConstructor();
    if (!AudioContextCtor) {
      return;
    }

    try {
      if (!audioCtx) {
        audioCtx = new AudioContextCtor();
      }
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => undefined);
      }

      const now = audioCtx.currentTime;
      const gain = audioCtx.createGain();
      gain.connect(audioCtx.destination);

      const osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.connect(gain);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore if the AudioContext is already closed.
        }
      };

      if (mode === 'incoming') {
        // Two soft chime notes spaced briefly apart
        osc.frequency.setValueAtTime(523.25, now); // C5
        osc.frequency.setValueAtTime(659.25, now + 0.16); // E5
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.045, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
        osc.start(now);
        osc.stop(now + 0.48);
      } else {
        // Soft outgoing ringback tone for the caller
        osc.frequency.setValueAtTime(440, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.025, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
        osc.start(now);
        osc.stop(now + 0.38);
      }
    } catch {
      // Ignore if browser autoplay policy blocks audio playback prior to user interaction.
    }
  };

  const stop = () => {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (audioCtx) {
      try {
        void audioCtx.close().catch(() => undefined);
      } catch {
        // Ignore errors when closing the AudioContext.
      }
      audioCtx = null;
    }
  };

  const start = (mode: 'incoming' | 'outgoing') => {
    stop();
    playBurst(mode);
    intervalId = setInterval(() => playBurst(mode), mode === 'incoming' ? 2_200 : 2_800);
  };

  return { start, stop };
}
