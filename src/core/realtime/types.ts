import type { TokenRequest } from '@ably/pubsub-server';

export const REALTIME_PROVIDER_TYPES = ['local', 'ably'] as const;

export type RealtimeProviderType = (typeof REALTIME_PROVIDER_TYPES)[number];

/**
 * Realtime TokenRequest TTL aligned with the Access Token TTL (15 minutes = 900,000 ms)
 * to bound connection lifetimes and force renewal through an authenticated session.
 */
export const REALTIME_TOKEN_TTL_MS = 15 * 60 * 1000;

export const REALTIME_EVENT_NAMES = [
  'notification.created',
  'notification.read',
  'notification.removed',
  'notification.deleted',
  'chat.message.created',
  'chat.message.updated',
  'chat.message.recalled',
  'chat.message.deleted_for_me',
  'chat.message.reaction.updated',
  'chat.message.pin.updated',
  'chat.conversation.read',
  'chat.conversation.updated',
  'chat.conversation.preferences.updated',
  'chat.conversation.deleted',
  'call.incoming',
  'call.accepted',
  'call.declined',
  'call.ended',
  'call.signal',
  'cinema.room.updated',
  'cinema.room.ended',
  'cinema.member.changed',
  'cinema.playback.synced',
  'cinema.queue.updated',
  'cinema.chat.created',
  'cinema.reaction.burst',
  'cinema.voice.signal',
] as const;

export type RealtimeEventName = (typeof REALTIME_EVENT_NAMES)[number];

/**
 * Allowlisted DTO for Ably TokenRequest (conforms to `Ably.TokenRequest`, never contains secret keys).
 */
export interface AblyTokenRequestDto {
  readonly keyName: TokenRequest['keyName'];
  readonly ttl?: TokenRequest['ttl'];
  readonly timestamp: TokenRequest['timestamp'];
  readonly capability: TokenRequest['capability'];
  readonly clientId?: TokenRequest['clientId'];
  readonly nonce: TokenRequest['nonce'];
  readonly mac: TokenRequest['mac'];
}

export interface RealtimeSubscribeTokenDto {
  readonly provider: RealtimeProviderType;
  /** The sole private channel the client is permitted to subscribe to: `user:${actor.publicId}`. */
  readonly channel: string;
  readonly expiresAt: string;
  readonly ttlMs: number;
  readonly tokenRequest?: AblyTokenRequestDto;
  readonly streamUrl?: string;
}

export interface LocalRealtimeEventMessage {
  readonly channel: string;
  readonly event: RealtimeEventName;
  readonly data: Readonly<Record<string, unknown>>;
  readonly publishedAt: string;
}

export type LocalRealtimeListener = (message: LocalRealtimeEventMessage) => void;

export interface RealtimeProvider {
  readonly provider: RealtimeProviderType;
  /**
   * Issues a short-lived (15-minute) TokenRequest granting ONLY `subscribe` permission on `user:${actorPublicId}`.
   * Never grants `publish`, wildcard access, or read access to another user's channel.
   */
  createSubscribeToken(actorPublicId: string): Promise<RealtimeSubscribeTokenDto>;
  /**
   * Publishes a lightweight server-side event to a single user's private channel (`user:${recipientPublicId}`).
   */
  publishToUser<TPayload extends Record<string, unknown>>(
    recipientPublicId: string,
    eventName: RealtimeEventName,
    payload: TPayload,
  ): Promise<void>;
  /**
   * Subscribes to internal events for the local/SSE adapter and automated tests.
   */
  subscribeLocal?(userPublicId: string, listener: LocalRealtimeListener): () => void;
}
