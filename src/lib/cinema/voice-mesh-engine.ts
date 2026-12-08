import type { IceServerConfigDto } from '@/core/webrtc/types';
import { getBrowserAudioContextConstructor } from '@/lib/audio-context';
import type { CallSignalPayload } from '@/lib/webrtc/call-engine';

export interface VoiceMeshPeerState {
  readonly peerPublicId: string;
  readonly connectionState: RTCPeerConnectionState;
  readonly speaking: boolean;
  readonly volume: number; // 0..1
  readonly locallyMuted: boolean;
}

export interface CinemaVoiceMeshCallbacks {
  readonly onSendSignal: (targetPublicId: string, signal: CallSignalPayload) => Promise<void>;
  readonly onSpeakingMapChanged: (
    speakingPeerIds: ReadonlySet<string>,
    isLocalSpeaking: boolean,
  ) => void;
  readonly onPeerConnectionChanged?: (peerPublicId: string, state: RTCPeerConnectionState) => void;
  readonly onAnyRemoteSpeakingChanged?: (anyRemoteSpeaking: boolean) => void;
}

interface ManagedPeer {
  readonly peerPublicId: string;
  readonly isOfferer: boolean;
  readonly pc: RTCPeerConnection;
  readonly pendingRemoteCandidates: RTCIceCandidateInit[];
  remoteDescriptionSet: boolean;
  audioElement: HTMLAudioElement | null;
  analyser: AnalyserNode | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  analyserBuffer: Uint8Array<ArrayBuffer> | null;
  volume: number;
  locallyMuted: boolean;
}

const SPEAKING_RMS_THRESHOLD = 0.028;
const SPEAKING_SAMPLE_INTERVAL_MS = 80;
const DUCK_RELEASE_DELAY_MS = 700;

/**
 * Deterministic glare-free peer role assignment:
 * Lexicographically smaller `public_id` creates the WebRTC offer (`impolite`), larger answers (`polite`).
 */
export function shouldInitiateVoiceOffer(selfPublicId: string, peerPublicId: string): boolean {
  return selfPublicId.trim().toLowerCase() < peerPublicId.trim().toLowerCase();
}

function computeNormalizedRms(bytes: Uint8Array): number {
  let sumSq = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    const centered = (bytes[i]! - 128) / 128;
    sumSq += centered * centered;
  }
  return Math.sqrt(sumSq / Math.max(1, bytes.length));
}

export class CinemaVoiceMeshEngine {
  private readonly selfPublicId: string;
  private readonly iceServers: readonly IceServerConfigDto[];
  private readonly callbacks: CinemaVoiceMeshCallbacks;

  private localStream: MediaStream | null = null;
  private localMuted = false;
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localBuffer: Uint8Array<ArrayBuffer> | null = null;

  private readonly peers = new Map<string, ManagedPeer>();
  private readonly earlySignalsByPeer = new Map<string, CallSignalPayload[]>();
  private meterIntervalId: number | null = null;
  private duckReleaseTimerId: number | null = null;
  private lastRemoteSpeaking = false;
  private lastSpeakingKey = '';
  private destroyed = false;

  constructor(params: {
    readonly selfPublicId: string;
    readonly iceServers: readonly IceServerConfigDto[];
    readonly callbacks: CinemaVoiceMeshCallbacks;
  }) {
    this.selfPublicId = params.selfPublicId.trim().toLowerCase();
    this.iceServers = params.iceServers;
    this.callbacks = params.callbacks;
  }

  async start(initialMuted: boolean = false): Promise<void> {
    if (this.destroyed) {
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      throw new Error('Trình duyệt hiện tại chưa hỗ trợ micro để trò chuyện giọng nói.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });

    if (this.destroyed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    this.localStream = stream;
    this.setLocalMuted(initialMuted);
    this.initAudioAnalysis();
    this.startSpeakingMeter();
  }

  private initAudioAnalysis(): void {
    const AudioCtxCtor = getBrowserAudioContextConstructor();
    if (!AudioCtxCtor || !this.localStream) {
      return;
    }
    try {
      const ctx = new AudioCtxCtor();
      const source = ctx.createMediaStreamSource(this.localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      this.audioCtx = ctx;
      this.localSource = source;
      this.localAnalyser = analyser;
      this.localBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      // Speaking-ring indicator gracefully degrades if AudioContext is restricted.
    }
  }

  private startSpeakingMeter(): void {
    if (this.meterIntervalId !== null) {
      return;
    }
    this.meterIntervalId = window.setInterval(() => {
      if (this.destroyed) {
        return;
      }
      const speakingPeers = new Set<string>();
      let localSpeaking = false;

      if (!this.localMuted && this.localAnalyser && this.localBuffer) {
        this.localAnalyser.getByteTimeDomainData(this.localBuffer);
        localSpeaking = computeNormalizedRms(this.localBuffer) >= SPEAKING_RMS_THRESHOLD;
      }

      for (const peer of this.peers.values()) {
        if (!peer.locallyMuted && peer.analyser && peer.analyserBuffer) {
          peer.analyser.getByteTimeDomainData(peer.analyserBuffer);
          if (computeNormalizedRms(peer.analyserBuffer) >= SPEAKING_RMS_THRESHOLD) {
            speakingPeers.add(peer.peerPublicId);
          }
        }
      }

      const nextKey = `${localSpeaking ? '1' : '0'}:${Array.from(speakingPeers).sort().join(',')}`;
      if (nextKey !== this.lastSpeakingKey) {
        this.lastSpeakingKey = nextKey;
        this.callbacks.onSpeakingMapChanged(speakingPeers, localSpeaking);
      }

      const anyRemoteNow = speakingPeers.size > 0;
      if (anyRemoteNow) {
        if (this.duckReleaseTimerId !== null) {
          window.clearTimeout(this.duckReleaseTimerId);
          this.duckReleaseTimerId = null;
        }
        if (!this.lastRemoteSpeaking) {
          this.lastRemoteSpeaking = true;
          this.callbacks.onAnyRemoteSpeakingChanged?.(true);
        }
      } else if (this.lastRemoteSpeaking && this.duckReleaseTimerId === null) {
        this.duckReleaseTimerId = window.setTimeout(() => {
          this.duckReleaseTimerId = null;
          if (!this.destroyed && this.lastRemoteSpeaking) {
            this.lastRemoteSpeaking = false;
            this.callbacks.onAnyRemoteSpeakingChanged?.(false);
          }
        }, DUCK_RELEASE_DELAY_MS);
      }
    }, SPEAKING_SAMPLE_INTERVAL_MS);
  }

  setLocalMuted(muted: boolean): void {
    this.localMuted = muted;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  setPeerVolume(peerPublicId: string, volume0To1: number): void {
    const peer = this.peers.get(peerPublicId.toLowerCase());
    if (!peer) {
      return;
    }
    peer.volume = Math.max(0, Math.min(1, volume0To1));
    if (peer.audioElement) {
      peer.audioElement.volume = peer.locallyMuted ? 0 : peer.volume;
    }
  }

  setPeerLocallyMuted(peerPublicId: string, muted: boolean): void {
    const peer = this.peers.get(peerPublicId.toLowerCase());
    if (!peer) {
      return;
    }
    peer.locallyMuted = muted;
    if (peer.audioElement) {
      peer.audioElement.muted = muted;
      peer.audioElement.volume = muted ? 0 : peer.volume;
    }
  }

  /**
   * Synchronizes the mesh against the authoritative set of currently joined remote voice peer IDs.
   */
  async syncPeers(activeVoicePeerPublicIds: readonly string[]): Promise<void> {
    if (this.destroyed || !this.localStream) {
      return;
    }
    const desired = new Set(
      activeVoicePeerPublicIds
        .map((id) => id.trim().toLowerCase())
        .filter((id) => id && id !== this.selfPublicId),
    );

    // Close peers that left voice
    for (const existingId of Array.from(this.peers.keys())) {
      if (!desired.has(existingId)) {
        this.removePeer(existingId);
      }
    }

    // Create connections for newly joined peers
    for (const peerId of desired) {
      if (!this.peers.has(peerId)) {
        await this.ensurePeer(peerId);
      }
    }
  }

  private async ensurePeer(peerPublicId: string): Promise<ManagedPeer> {
    const normalized = peerPublicId.trim().toLowerCase();
    const existing = this.peers.get(normalized);
    if (existing) {
      return existing;
    }

    const isOfferer = shouldInitiateVoiceOffer(this.selfPublicId, normalized);
    const pc = new RTCPeerConnection({
      iceServers: this.iceServers.map((s): RTCIceServer => ({
        urls: Array.isArray(s.urls) ? [...s.urls] : (s.urls as string),
        ...(s.username ? { username: s.username } : {}),
        ...(s.credential ? { credential: s.credential } : {}),
      })),
    });

    const managed: ManagedPeer = {
      peerPublicId: normalized,
      isOfferer,
      pc,
      pendingRemoteCandidates: [],
      remoteDescriptionSet: false,
      audioElement: null,
      analyser: null,
      sourceNode: null,
      analyserBuffer: null,
      volume: 1,
      locallyMuted: false,
    };

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (this.destroyed || !event.candidate) {
        return;
      }
      void this.callbacks
        .onSendSignal(normalized, {
          type: 'ice-candidate',
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
          usernameFragment: event.candidate.usernameFragment ?? null,
        })
        .catch(() => undefined);
    };

    pc.onconnectionstatechange = () => {
      if (this.destroyed) {
        return;
      }
      this.callbacks.onPeerConnectionChanged?.(normalized, pc.connectionState);
    };

    pc.ontrack = (event) => {
      if (this.destroyed) {
        return;
      }
      const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
      this.attachRemoteAudio(managed, remoteStream);
    };

    this.peers.set(normalized, managed);

    // Flush any early signals that arrived before this peer was created
    const early = this.earlySignalsByPeer.get(normalized);
    if (early && early.length > 0) {
      this.earlySignalsByPeer.delete(normalized);
      for (const sig of early) {
        await this.applySignalToPeer(managed, sig);
      }
    }

    if (isOfferer && !managed.remoteDescriptionSet && pc.signalingState === 'stable') {
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: false,
        });
        if (this.destroyed) {
          return managed;
        }
        await pc.setLocalDescription(offer);
        if (offer.sdp) {
          await this.callbacks.onSendSignal(normalized, { type: 'offer', sdp: offer.sdp });
        }
      } catch {
        // Peer negotiation errors are recoverable when peer rejoins.
      }
    }

    return managed;
  }

  private attachRemoteAudio(peer: ManagedPeer, stream: MediaStream): void {
    if (typeof document === 'undefined') {
      return;
    }
    if (!peer.audioElement) {
      const audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      peer.audioElement = audio;
    }
    peer.audioElement.srcObject = stream;
    peer.audioElement.muted = peer.locallyMuted;
    peer.audioElement.volume = peer.locallyMuted ? 0 : peer.volume;
    void peer.audioElement.play().catch(() => undefined);

    if (this.audioCtx) {
      try {
        peer.sourceNode?.disconnect();
        const source = this.audioCtx.createMediaStreamSource(stream);
        const analyser = this.audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        peer.sourceNode = source;
        peer.analyser = analyser;
        peer.analyserBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        // Ignore AudioContext analyser errors for remote stream.
      }
    }
  }

  async handleRemoteSignal(fromPublicId: string, signal: CallSignalPayload): Promise<void> {
    if (this.destroyed) {
      return;
    }
    const normalized = fromPublicId.trim().toLowerCase();
    if (!normalized || normalized === this.selfPublicId) {
      return;
    }
    if (!this.localStream) {
      const bucket = this.earlySignalsByPeer.get(normalized) ?? [];
      if (bucket.length < 32) {
        bucket.push(signal);
        this.earlySignalsByPeer.set(normalized, bucket);
      }
      return;
    }
    const peer = await this.ensurePeer(normalized);
    await this.applySignalToPeer(peer, signal);
  }

  private async applySignalToPeer(peer: ManagedPeer, signal: CallSignalPayload): Promise<void> {
    if (this.destroyed) {
      return;
    }
    try {
      if (signal.type === 'offer') {
        await peer.pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
        peer.remoteDescriptionSet = true;
        await this.flushPendingCandidates(peer);
        const answer = await peer.pc.createAnswer();
        if (this.destroyed) {
          return;
        }
        await peer.pc.setLocalDescription(answer);
        if (answer.sdp) {
          await this.callbacks.onSendSignal(peer.peerPublicId, { type: 'answer', sdp: answer.sdp });
        }
      } else if (signal.type === 'answer') {
        if (peer.pc.signalingState === 'have-local-offer') {
          await peer.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
          peer.remoteDescriptionSet = true;
          await this.flushPendingCandidates(peer);
        }
      } else if (signal.type === 'ice-candidate') {
        const candidateInit: RTCIceCandidateInit = {
          candidate: signal.candidate,
          sdpMid: signal.sdpMid ?? undefined,
          sdpMLineIndex: signal.sdpMLineIndex ?? undefined,
          usernameFragment: signal.usernameFragment ?? undefined,
        };
        if (!peer.remoteDescriptionSet) {
          if (peer.pendingRemoteCandidates.length < 64) {
            peer.pendingRemoteCandidates.push(candidateInit);
          }
        } else {
          await peer.pc.addIceCandidate(candidateInit);
        }
      }
    } catch {
      // Ignore transient signaling race conditions.
    }
  }

  private async flushPendingCandidates(peer: ManagedPeer): Promise<void> {
    const queued = peer.pendingRemoteCandidates.splice(0, peer.pendingRemoteCandidates.length);
    for (const candidate of queued) {
      try {
        await peer.pc.addIceCandidate(candidate);
      } catch {
        // Ignore stale ICE candidates.
      }
    }
  }

  removePeer(peerPublicId: string): void {
    const normalized = peerPublicId.trim().toLowerCase();
    const peer = this.peers.get(normalized);
    if (!peer) {
      return;
    }
    this.peers.delete(normalized);
    this.earlySignalsByPeer.delete(normalized);
    try {
      peer.sourceNode?.disconnect();
    } catch {
      // Ignore audio disconnect errors.
    }
    if (peer.audioElement) {
      peer.audioElement.pause();
      peer.audioElement.srcObject = null;
      peer.audioElement = null;
    }
    try {
      peer.pc.close();
    } catch {
      // Ignore close errors.
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.meterIntervalId !== null) {
      window.clearInterval(this.meterIntervalId);
      this.meterIntervalId = null;
    }
    if (this.duckReleaseTimerId !== null) {
      window.clearTimeout(this.duckReleaseTimerId);
      this.duckReleaseTimerId = null;
    }
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
    this.earlySignalsByPeer.clear();

    try {
      this.localSource?.disconnect();
    } catch {
      // Ignore audio disconnect errors.
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors.
        }
      }
      this.localStream = null;
    }
    if (this.lastRemoteSpeaking) {
      this.lastRemoteSpeaking = false;
      this.callbacks.onAnyRemoteSpeakingChanged?.(false);
    }
  }
}
