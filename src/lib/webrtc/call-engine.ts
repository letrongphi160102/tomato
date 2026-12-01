import type { IceServerConfigDto } from '@/core/webrtc/types';
import { viMessages } from '@/lib/i18n/messages/vi';
import type { I18nMessages } from '@/lib/i18n/types';

export type CallSignalPayload =
  | {
      readonly type: 'offer';
      readonly sdp: string;
    }
  | {
      readonly type: 'answer';
      readonly sdp: string;
    }
  | {
      readonly type: 'ice-candidate';
      readonly candidate: string;
      readonly sdpMid?: string | null;
      readonly sdpMLineIndex?: number | null;
      readonly usernameFragment?: string | null;
    };

export interface CallEngineCallbacks {
  readonly onSendSignal: (signal: CallSignalPayload) => Promise<void>;
  readonly onLocalStreamChanged: (stream: MediaStream | null) => void;
  readonly onRemoteStreamChanged: (stream: MediaStream | null) => void;
  readonly onConnectionStateChanged: (state: RTCPeerConnectionState) => void;
  readonly onMediaNotice?: (message: string) => void;
}

/**
 * Map microphone/camera permission or hardware errors to jargon-free localized user messages.
 */
export function mapMediaDeviceError(
  error: unknown,
  requestedVideo: boolean,
  messages: I18nMessages = viMessages,
): string {
  const errName = error instanceof Error ? error.name : '';
  if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
    return requestedVideo
      ? messages.calls.mediaErrors.permissionDeniedVideo
      : messages.calls.mediaErrors.permissionDeniedAudio;
  }
  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return requestedVideo
      ? messages.calls.mediaErrors.notFoundVideo
      : messages.calls.mediaErrors.notFoundAudio;
  }
  if (errName === 'NotReadableError' || errName === 'TrackStartError') {
    return messages.calls.mediaErrors.inUse;
  }
  if (errName === 'OverconstrainedError') {
    return messages.calls.mediaErrors.overconstrained;
  }
  if (errName === 'SecurityError') {
    return messages.calls.mediaErrors.security;
  }
  return messages.calls.mediaErrors.fallback;
}

/**
 * Map microphone/camera permission or hardware errors to jargon-free Vietnamese user messages.
 */
export function mapMediaDeviceErrorToFriendlyVi(error: unknown, requestedVideo: boolean): string {
  return mapMediaDeviceError(error, requestedVideo, viMessages);
}

/**
 * Acquire microphone (and camera for video calls) media streams. If a video call cannot find
 * or open a camera, automatically fall back to audio-only and return a gentle user notice.
 */
export async function acquireLocalCallMediaStream(
  wantVideo: boolean,
  messages: I18nMessages = viMessages,
): Promise<{
  readonly stream: MediaStream;
  readonly hasVideo: boolean;
  readonly notice?: string;
}> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error(messages.calls.notices.browserUnsupported);
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: wantVideo
        ? {
            facingMode: 'user',
            width: { ideal: 1280, max: 1920 },
            height: { ideal: 720, max: 1080 },
          }
        : false,
    });
    return {
      stream,
      hasVideo: stream.getVideoTracks().length > 0,
    };
  } catch (error) {
    const errName = error instanceof Error ? error.name : '';
    if (
      wantVideo &&
      (errName === 'NotFoundError' ||
        errName === 'DevicesNotFoundError' ||
        errName === 'OverconstrainedError' ||
        errName === 'NotReadableError')
    ) {
      // Fall back to audio-only so calls can still connect on devices without a webcam.
      try {
        const audioOnlyStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        return {
          stream: audioOnlyStream,
          hasVideo: false,
          notice: messages.calls.notices.cameraFallbackAudioOnly,
        };
      } catch (audioErr) {
        throw new Error(mapMediaDeviceError(audioErr, false, messages));
      }
    }

    throw new Error(mapMediaDeviceError(error, wantVideo, messages));
  }
}

export function stopAllMediaStreamTracks(stream: MediaStream | null | undefined): void {
  if (!stream) {
    return;
  }
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore if the track has already stopped.
    }
  }
}

/**
 * P2P call connection engine (`RTCPeerConnection` with mandatory DTLS-SRTP encryption):
 * - Buffers early `offer` and `ice-candidate` signals arriving before Answering or before `setRemoteDescription`,
 *   then flushes the queue in order.
 * - Supports collision-safe polite/impolite renegotiation when upgrading voice calls to video
 *   or toggling the camera mid-call (`connected`).
 * - Thoroughly stops all `MediaStreamTrack` instances and closes the `RTCPeerConnection` on teardown.
 */
export class PeerCallEngine {
  private readonly isPolite: boolean;
  private readonly callbacks: CallEngineCallbacks;
  private readonly peerConnectionFactory: (config: RTCConfiguration) => RTCPeerConnection;
  private readonly getMessages: () => I18nMessages;

  private pc: RTCPeerConnection | null = null;
  private videoSender: RTCRtpSender | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private pendingOffers: string[] = [];
  private pendingIceCandidates: RTCIceCandidateInit[] = [];
  private makingOffer = false;
  private ignoreOffer = false;
  private destroyed = false;

  constructor(options: {
    readonly isCaller: boolean;
    readonly callbacks: CallEngineCallbacks;
    readonly peerConnectionFactory?: (config: RTCConfiguration) => RTCPeerConnection;
    readonly getMessages?: () => I18nMessages;
  }) {
    // The callee acts as the `polite` peer to automatically yield on glare collisions during video upgrades.
    this.isPolite = !options.isCaller;
    this.callbacks = options.callbacks;
    this.peerConnectionFactory =
      options.peerConnectionFactory ?? ((config) => new RTCPeerConnection(config));
    this.getMessages = options.getMessages ?? (() => viMessages);
  }

  isInitialized(): boolean {
    return this.pc !== null && !this.destroyed;
  }

  getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  getRemoteStream(): MediaStream | null {
    return this.remoteStream;
  }

  getPendingOfferCount(): number {
    return this.pendingOffers.length;
  }

  getPendingIceCandidateCount(): number {
    return this.pendingIceCandidates.length;
  }

  setLocalStream(stream: MediaStream): void {
    if (this.destroyed) {
      stopAllMediaStreamTracks(stream);
      return;
    }
    this.localStream = stream;
    this.callbacks.onLocalStreamChanged(stream);
  }

  initializePeerConnection(iceServers: readonly IceServerConfigDto[]): void {
    if (this.destroyed || this.pc) {
      return;
    }

    const rtcIceServers: RTCIceServer[] = iceServers.map((server) => ({
      urls: typeof server.urls === 'string' ? server.urls : [...server.urls],
      ...(server.username ? { username: server.username } : {}),
      ...(server.credential ? { credential: server.credential } : {}),
    }));

    const pc = this.peerConnectionFactory({
      iceServers: rtcIceServers,
      iceCandidatePoolSize: 4,
    });
    this.pc = pc;

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        const sender = pc.addTrack(track, this.localStream);
        if (track.kind === 'video') {
          this.videoSender = sender;
        }
      }
    }

    pc.onicecandidate = (event) => {
      if (this.destroyed || !event.candidate) {
        return;
      }
      const candidateInit =
        typeof event.candidate.toJSON === 'function'
          ? event.candidate.toJSON()
          : {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
              usernameFragment: event.candidate.usernameFragment,
            };

      if (!candidateInit.candidate) {
        return;
      }

      void this.callbacks
        .onSendSignal({
          type: 'ice-candidate',
          candidate: candidateInit.candidate,
          sdpMid: candidateInit.sdpMid ?? null,
          sdpMLineIndex:
            typeof candidateInit.sdpMLineIndex === 'number' ? candidateInit.sdpMLineIndex : null,
          usernameFragment: candidateInit.usernameFragment ?? null,
        })
        .catch(() => undefined);
    };

    pc.ontrack = (event) => {
      if (this.destroyed) {
        return;
      }
      if (!this.remoteStream && typeof MediaStream !== 'undefined') {
        this.remoteStream = new MediaStream();
      }
      if (event.streams && event.streams[0]) {
        const incomingStream = event.streams[0];
        if (!this.remoteStream) {
          this.remoteStream = incomingStream;
        } else {
          for (const track of incomingStream.getTracks()) {
            const exists = this.remoteStream.getTracks().some((t) => t.id === track.id);
            if (!exists) {
              this.remoteStream.addTrack(track);
            }
          }
        }
      } else if (event.track && this.remoteStream) {
        const exists = this.remoteStream.getTracks().some((t) => t.id === event.track.id);
        if (!exists) {
          this.remoteStream.addTrack(event.track);
        }
      }

      if (this.remoteStream) {
        // Create a fresh MediaStream reference with the active tracks so React reliably re-renders the video UI.
        const snapshot =
          typeof MediaStream !== 'undefined'
            ? new MediaStream(this.remoteStream.getTracks())
            : this.remoteStream;
        this.remoteStream = snapshot;
        this.callbacks.onRemoteStreamChanged(snapshot);
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.destroyed) {
        return;
      }
      this.callbacks.onConnectionStateChanged(pc.connectionState);
    };
  }

  /**
   * Create and send an SDP Offer (used for both initial call setup and voice-to-video renegotiation).
   */
  async createAndSendOffer(options?: { readonly iceRestart?: boolean }): Promise<void> {
    if (this.destroyed || !this.pc) {
      return;
    }

    this.makingOffer = true;
    try {
      const offer = await this.pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
        ...(options?.iceRestart ? { iceRestart: true } : {}),
      });
      if (this.destroyed || !this.pc) {
        return;
      }
      await this.pc.setLocalDescription(offer);
      const localSdp = this.pc.localDescription?.sdp ?? offer.sdp;
      if (localSdp) {
        await this.callbacks.onSendSignal({
          type: 'offer',
          sdp: localSdp,
        });
      }
    } finally {
      this.makingOffer = false;
    }
  }

  /**
   * Handle an incoming peer signal:
   * - If `RTCPeerConnection` is not ready yet (e.g., arriving early while `ringing`), buffer it in the queue.
   * - Otherwise, process it immediately using polite/impolite negotiation rules and flush queued ICE candidates after `setRemoteDescription`.
   */
  async handleRemoteSignal(signal: CallSignalPayload): Promise<void> {
    if (this.destroyed) {
      return;
    }

    if (signal.type === 'ice-candidate') {
      const init: RTCIceCandidateInit = {
        candidate: signal.candidate,
        sdpMid: signal.sdpMid ?? undefined,
        sdpMLineIndex: signal.sdpMLineIndex ?? undefined,
        usernameFragment: signal.usernameFragment ?? undefined,
      };
      if (!this.pc || !this.pc.remoteDescription) {
        this.pendingIceCandidates.push(init);
        return;
      }
      await this.safeAddIceCandidate(init);
      return;
    }

    if (signal.type === 'offer') {
      if (!this.pc) {
        // Retain only the latest early offer received before Answering.
        this.pendingOffers = [signal.sdp];
        return;
      }
      await this.applyRemoteOfferAndAnswer(signal.sdp);
      return;
    }

    if (signal.type === 'answer') {
      if (!this.pc) {
        return;
      }
      await this.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
      await this.flushPendingIceCandidates();
    }
  }

  /**
   * Flush all buffered early `offer` and `ice-candidate` signals in order
   * right after `initializePeerConnection()` completes (e.g., once the callee clicks Answer).
   */
  async flushPendingSignalsAfterInit(): Promise<void> {
    if (this.destroyed || !this.pc) {
      return;
    }

    while (this.pendingOffers.length > 0 && !this.destroyed && this.pc) {
      const nextOfferSdp = this.pendingOffers.shift();
      if (nextOfferSdp) {
        await this.applyRemoteOfferAndAnswer(nextOfferSdp);
      }
    }

    if (this.pc?.remoteDescription) {
      await this.flushPendingIceCandidates();
    }
  }

  private async applyRemoteOfferAndAnswer(sdp: string): Promise<void> {
    if (this.destroyed || !this.pc) {
      return;
    }

    const offerCollision = this.makingOffer || this.pc.signalingState !== 'stable';
    this.ignoreOffer = !this.isPolite && offerCollision;
    if (this.ignoreOffer) {
      return;
    }

    if (offerCollision && this.pc.signalingState !== 'stable') {
      try {
        await this.pc.setLocalDescription({ type: 'rollback' });
      } catch {
        // Some browsers do not require an explicit rollback before accepting a new offer.
      }
    }

    await this.pc.setRemoteDescription({ type: 'offer', sdp });
    await this.flushPendingIceCandidates();

    if (this.destroyed || !this.pc) {
      return;
    }

    const answer = await this.pc.createAnswer();
    if (this.destroyed || !this.pc) {
      return;
    }
    await this.pc.setLocalDescription(answer);
    const localSdp = this.pc.localDescription?.sdp ?? answer.sdp;
    if (localSdp) {
      await this.callbacks.onSendSignal({
        type: 'answer',
        sdp: localSdp,
      });
    }
  }

  private async flushPendingIceCandidates(): Promise<void> {
    if (this.destroyed || !this.pc || !this.pc.remoteDescription) {
      return;
    }
    const queue = this.pendingIceCandidates.splice(0, this.pendingIceCandidates.length);
    for (const candidate of queue) {
      if (this.destroyed || !this.pc) {
        break;
      }
      await this.safeAddIceCandidate(candidate);
    }
  }

  private async safeAddIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.pc || this.destroyed) {
      return;
    }
    try {
      await this.pc.addIceCandidate(candidate);
    } catch {
      // Ignore stale or expired ICE candidates during network handoffs or connection teardown.
    }
  }

  setMicrophoneMuted(muted: boolean): boolean {
    if (!this.localStream) {
      return muted;
    }
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !muted;
    }
    return muted;
  }

  private findVideoSender(): RTCRtpSender | null {
    if (!this.pc) {
      return null;
    }
    if (this.videoSender && this.pc.getSenders().includes(this.videoSender)) {
      return this.videoSender;
    }
    const activeVideoSender = this.pc.getSenders().find((sender) => sender.track?.kind === 'video');
    if (activeVideoSender) {
      this.videoSender = activeVideoSender;
      return activeVideoSender;
    }
    if (typeof this.pc.getTransceivers === 'function') {
      const videoTransceiver = this.pc
        .getTransceivers()
        .find((t) => t.receiver?.track?.kind === 'video' && Boolean(t.sender));
      if (videoTransceiver?.sender) {
        this.videoSender = videoTransceiver.sender;
        return videoTransceiver.sender;
      }
    }
    return this.videoSender;
  }

  /**
   * Toggle camera mid-call:
   * - Disabling (`enable = false`): call `sender.replaceTrack(null)` + `track.stop()` to immediately turn off the hardware camera LED
   *   without touching the audio track, and renegotiate `recvonly` so the remote peer transitions cleanly to the avatar (no frozen/black frame).
   * - Enabling (`enable = true`): acquire a new video track, attach it via `replaceTrack` (or `addTrack` when upgrading from voice),
   *   and restore `sendrecv` smoothly.
   */
  async setCameraEnabled(enable: boolean): Promise<{
    readonly enabled: boolean;
    readonly errorMessage?: string;
  }> {
    if (this.destroyed) {
      return { enabled: false };
    }

    const existingVideoTracks = this.localStream?.getVideoTracks() ?? [];
    if (!enable) {
      const sender = this.findVideoSender();
      if (sender) {
        try {
          await sender.replaceTrack(null);
        } catch {
          // Ignore if the connection is closing.
        }
      }

      for (const track of existingVideoTracks) {
        track.enabled = false;
        try {
          track.stop();
        } catch {
          // Ignore if the track has already stopped.
        }
        this.localStream?.removeTrack(track);
      }

      if (this.localStream && typeof MediaStream !== 'undefined') {
        const refreshed = new MediaStream(this.localStream.getTracks());
        this.localStream = refreshed;
        this.callbacks.onLocalStreamChanged(refreshed);
      }

      if (this.pc && sender && typeof this.pc.getTransceivers === 'function') {
        const transceiver = this.pc.getTransceivers().find((t) => t.sender === sender);
        if (
          transceiver &&
          (transceiver.direction === 'sendrecv' || transceiver.direction === 'sendonly')
        ) {
          transceiver.direction = transceiver.direction === 'sendonly' ? 'inactive' : 'recvonly';
          if (this.pc.signalingState === 'stable') {
            await this.createAndSendOffer();
          }
        }
      }

      return { enabled: false };
    }

    if (
      existingVideoTracks.length > 0 &&
      existingVideoTracks.some((t) => t.readyState === 'live')
    ) {
      for (const track of existingVideoTracks) {
        track.enabled = true;
      }
      if (this.localStream && typeof MediaStream !== 'undefined') {
        const refreshed = new MediaStream(this.localStream.getTracks());
        this.localStream = refreshed;
        this.callbacks.onLocalStreamChanged(refreshed);
      }
      return { enabled: true };
    }

    // Upgrade from voice to video or re-enable the camera after stopping the hardware track.
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      return {
        enabled: false,
        errorMessage: this.getMessages().calls.notices.cameraUnsupported,
      };
    }

    try {
      const videoStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280, max: 1920 },
          height: { ideal: 720, max: 1080 },
        },
        audio: false,
      });

      const newVideoTrack = videoStream.getVideoTracks()[0];
      if (!newVideoTrack || this.destroyed) {
        stopAllMediaStreamTracks(videoStream);
        return { enabled: false };
      }

      if (!this.localStream && typeof MediaStream !== 'undefined') {
        this.localStream = new MediaStream();
      }
      if (this.localStream) {
        // Remove only ended video tracks; leave the active audio track untouched.
        for (const oldTrack of this.localStream.getVideoTracks()) {
          oldTrack.stop();
          this.localStream.removeTrack(oldTrack);
        }
        this.localStream.addTrack(newVideoTrack);
        const refreshed =
          typeof MediaStream !== 'undefined'
            ? new MediaStream(this.localStream.getTracks())
            : this.localStream;
        this.localStream = refreshed;
        this.callbacks.onLocalStreamChanged(refreshed);
      }

      if (this.pc) {
        const existingVideoSender = this.findVideoSender();
        if (existingVideoSender) {
          this.videoSender = existingVideoSender;
          await existingVideoSender.replaceTrack(newVideoTrack);
          if (typeof this.pc.getTransceivers === 'function') {
            const transceiver = this.pc
              .getTransceivers()
              .find((t) => t.sender === existingVideoSender);
            if (
              transceiver &&
              (transceiver.direction === 'recvonly' || transceiver.direction === 'inactive')
            ) {
              transceiver.direction =
                transceiver.direction === 'inactive' ? 'sendonly' : 'sendrecv';
              if (this.pc.signalingState === 'stable') {
                await this.createAndSendOffer();
              }
            }
          }
        } else if (this.localStream) {
          this.videoSender = this.pc.addTrack(newVideoTrack, this.localStream);
          await this.createAndSendOffer();
        }
      }

      return { enabled: true };
    } catch (error) {
      return {
        enabled: false,
        errorMessage: mapMediaDeviceError(error, true, this.getMessages()),
      };
    }
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.videoSender = null;
    this.pendingOffers = [];
    this.pendingIceCandidates = [];

    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.ontrack = null;
      this.pc.onconnectionstatechange = null;
      try {
        this.pc.close();
      } catch {
        // Ignore errors when closing the peer connection.
      }
      this.pc = null;
    }
    this.videoSender = null;

    stopAllMediaStreamTracks(this.localStream);
    stopAllMediaStreamTracks(this.remoteStream);
    this.localStream = null;
    this.remoteStream = null;

    this.callbacks.onLocalStreamChanged(null);
    this.callbacks.onRemoteStreamChanged(null);
  }
}
