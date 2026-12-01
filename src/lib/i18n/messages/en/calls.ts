import type { viCalls } from '@/lib/i18n/messages/vi/calls';
import type { DeepMessageShape } from '@/lib/i18n/types';

export const enCalls: DeepMessageShape<typeof viCalls> = {
  buttons: {
    voiceCallAria: 'Voice call {name}',
    voiceCallTitle: 'Voice call',
    videoCallAria: 'Video call {name}',
    videoCallTitle: 'Video call',
    busyTitle: 'You are already in another call',
  },
  incoming: {
    videoAria: 'Incoming video call',
    audioAria: 'Incoming voice call',
    videoSubtitle: 'Incoming video call...',
    audioSubtitle: 'Incoming voice call...',
    declineAria: 'Decline call',
    declineLabel: 'Decline',
    acceptAria: 'Answer call',
    acceptLabel: 'Answer',
  },
  active: {
    dialogAria: 'Call with {name}',
    preparing: 'Preparing call...',
    ringing: 'Ringing...',
    connecting: 'Connecting...',
    videoCallLabel: 'Video call',
    voiceCallLabel: 'Voice call',
    switchPipAria: 'Move self-view preview',
    switchPipTitle: 'Tap to change corner',
    unmuteMic: 'Unmute microphone',
    muteMic: 'Mute microphone',
    turnOffCamera: 'Turn off camera',
    turnOnCamera: 'Turn on camera',
    endCall: 'End call',
  },
  history: {
    generic: 'Call',
    video: 'Video call',
    audio: 'Voice call',
    endedWithDuration: '{type} · {duration}',
    ended: '{type} ended',
    missed: 'Missed call',
    declined: 'Call declined',
    busy: 'Recipient busy',
  },
  notices: {
    interrupted: 'Call connection was interrupted. Please try calling again.',
    noAnswer: 'No answer.',
    declinedByPeer: 'Recipient declined the call.',
    missed: 'Missed call.',
    ended: 'Call ended.',
    startFailed: 'Unable to start the call right now. Please try again.',
    serverError: 'Unable to connect to the call service. Please try again.',
    mediaAccessFailed: 'Unable to access your microphone or camera.',
    mediaAccessAnswerFailed: 'Unable to access your microphone or camera to answer.',
    cameraFallbackAudioOnly: 'No camera found on this device — continuing with audio only.',
    cameraUnsupported: 'This device does not support enabling the camera.',
    browserUnsupported: 'This browser does not support voice or video calls.',
  },
  mediaErrors: {
    permissionDeniedVideo:
      'Microphone or camera permission was denied. Click the lock icon in your browser address bar to allow access, then try again.',
    permissionDeniedAudio:
      'Microphone permission was denied. Click the lock icon in your browser address bar to allow access, then try again.',
    notFoundVideo: 'No microphone or camera was found on this device.',
    notFoundAudio: 'No microphone was found on this device.',
    inUse:
      'Your microphone or camera is already in use by another app. Close that app and try again.',
    overconstrained: 'Unable to start the camera with default settings on this device.',
    security: 'Calls require a secure browser connection.',
    fallback: 'Unable to connect to your microphone or camera right now. Please try again.',
  },
};
