import type { InboundMessage, PubSubClient, TokenRequest } from '@ably/pubsub-device';

import { authFetch } from '@/lib/auth-client';
import {
  REALTIME_EVENT_NAMES,
  type RealtimeEventName,
  type RealtimeSubscribeTokenDto,
} from '@/core/realtime/types';

export interface RealtimeClientEvent {
  readonly event: RealtimeEventName;
  readonly data: Record<string, unknown>;
}

export interface RealtimeClientConnection {
  disconnect: () => void;
}

const SUPPORTED_EVENT_NAMES: ReadonlySet<string> = new Set<RealtimeEventName>(REALTIME_EVENT_NAMES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function requestRealtimeToken(): Promise<RealtimeSubscribeTokenDto | null> {
  try {
    const response = await authFetch('/api/v1/realtime/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as Partial<RealtimeSubscribeTokenDto>;
    if (
      (payload.provider !== 'ably' && payload.provider !== 'local') ||
      typeof payload.channel !== 'string' ||
      !payload.channel.startsWith('user:')
    ) {
      return null;
    }
    return payload as RealtimeSubscribeTokenDto;
  } catch {
    return null;
  }
}

const activeConnections = new Set<() => void>();

/**
 * Grace period to keep the Realtime connection alive across internal route transitions (`/` <-> `/messages`)
 * so in-flight Ably/SSE events are not dropped during navigation.
 */
export const REALTIME_MULTIPLEX_GRACE_MS = 1500;

interface SharedRealtimeMultiplexer {
  readonly userPublicId: string;
  readonly subscribers: Set<(event: RealtimeClientEvent) => void>;
  graceCloseTimer: ReturnType<typeof setTimeout> | null;
  disposed: boolean;
  closePhysicalConnection: () => void;
}

let activeSharedMultiplexer: SharedRealtimeMultiplexer | null = null;

function destroySharedMultiplexerImmediate(mux: SharedRealtimeMultiplexer | null): void {
  if (!mux) {
    return;
  }
  if (mux.graceCloseTimer !== null) {
    clearTimeout(mux.graceCloseTimer);
    mux.graceCloseTimer = null;
  }
  mux.subscribers.clear();
  mux.closePhysicalConnection();
  if (activeSharedMultiplexer === mux) {
    activeSharedMultiplexer = null;
  }
}

/**
 * Immediately close all active Realtime connections (Ably WSS / SSE) on sign-out
 * or account switch, bypassing the 1500ms grace timeout.
 */
export function disconnectAllRealtimeConnections(): void {
  destroySharedMultiplexerImmediate(activeSharedMultiplexer);
  activeSharedMultiplexer = null;

  for (const disconnect of Array.from(activeConnections)) {
    try {
      disconnect();
    } catch {
      // Ignore connection teardown errors during sign-out.
    }
  }
  activeConnections.clear();
}

export interface ConnectRealtimeOptions {
  readonly userPublicId?: string;
  readonly onEvent: (event: RealtimeClientEvent) => void;
  /** Optional token fetcher override for unit tests. */
  readonly requestTokenFn?: () => Promise<RealtimeSubscribeTokenDto | null>;
}

function openPhysicalRealtimeConnection(
  dispatchEvent: (event: RealtimeClientEvent) => void,
  requestTokenFn: () => Promise<RealtimeSubscribeTokenDto | null> = requestRealtimeToken,
): () => void {
  let disposed = false;
  let ablyClient: PubSubClient | null = null;
  let eventSource: EventSource | null = null;
  let channelUnsubscribe: (() => void) | null = null;

  const closePhysical = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    activeConnections.delete(closePhysical);

    if (channelUnsubscribe) {
      try {
        channelUnsubscribe();
      } catch {
        // Suppress errors when unsubscribing from the channel.
      }
      channelUnsubscribe = null;
    }

    if (ablyClient) {
      try {
        ablyClient.close();
      } catch {
        // Suppress errors when closing the Ably client.
      }
      ablyClient = null;
    }

    if (eventSource) {
      try {
        eventSource.close();
      } catch {
        // Suppress errors when closing EventSource.
      }
      eventSource = null;
    }
  };

  activeConnections.add(closePhysical);

  void (async () => {
    const initialToken = await requestTokenFn();
    if (disposed || !initialToken) {
      return;
    }

    if (initialToken.provider === 'local' && initialToken.streamUrl) {
      if (typeof EventSource === 'undefined') {
        return;
      }

      const source = new EventSource(initialToken.streamUrl, { withCredentials: true });
      eventSource = source;

      const eventNames: readonly RealtimeEventName[] = REALTIME_EVENT_NAMES;

      for (const eventName of eventNames) {
        source.addEventListener(eventName, (rawEvent) => {
          if (disposed) {
            return;
          }
          const messageEvent = rawEvent as MessageEvent<string>;
          try {
            const parsed: unknown = JSON.parse(messageEvent.data);
            if (isRecord(parsed)) {
              dispatchEvent({ event: eventName, data: parsed });
            }
          } catch {
            // Ignore malformed frames.
          }
        });
      }
      return;
    }

    if (initialToken.provider === 'ably' && initialToken.tokenRequest) {
      const { createClient } = await import('@ably/pubsub-device');
      if (disposed || typeof createClient !== 'function') {
        return;
      }

      let cachedInitialTokenRequest: TokenRequest | null =
        initialToken.tokenRequest as TokenRequest;

      const client = createClient({
        autoConnect: true,
        ...(initialToken.tokenRequest.clientId
          ? { clientId: initialToken.tokenRequest.clientId }
          : {}),
        authCallback: (_tokenParams, callback) => {
          if (disposed) {
            callback('Kết nối đã đóng.', null);
            return;
          }
          if (cachedInitialTokenRequest) {
            const firstToken = cachedInitialTokenRequest;
            cachedInitialTokenRequest = null;
            callback(null, firstToken);
            return;
          }
          void requestTokenFn().then((fresh) => {
            if (disposed || !fresh?.tokenRequest) {
              callback('Không thể gia hạn kết nối.', null);
              return;
            }
            callback(null, fresh.tokenRequest as TokenRequest);
          });
        },
      });

      if (disposed) {
        client.close();
        return;
      }

      ablyClient = client;
      const channel = client.channels.get(initialToken.channel);

      const handleInbound = (message: InboundMessage) => {
        if (disposed || !message.name || !SUPPORTED_EVENT_NAMES.has(message.name)) {
          return;
        }
        if (isRecord(message.data)) {
          dispatchEvent({
            event: message.name as RealtimeEventName,
            data: message.data,
          });
        }
      };

      // Explicitly catch `channel.subscribe` promise rejections (e.g., `Connection closed` when
      // navigating away or signing out while the channel is attaching) to prevent unhandled rejections.
      void Promise.resolve(channel.subscribe(handleInbound)).catch(() => undefined);
      channelUnsubscribe = () => {
        channel.unsubscribe(handleInbound);
      };
    }
  })().catch(() => undefined);

  return closePhysical;
}

/**
 * Establish a subscribe-only Realtime connection to the personal channel `user:{publicId}`:
 * - Multiplexes per `userPublicId` to keep the underlying connection alive across internal route transitions (`/` <-> `/messages`).
 * - Immediately closes the underlying transport and clears `subscribers` on `userPublicId` change or sign-out.
 */
export function connectUserRealtime(options: ConnectRealtimeOptions): RealtimeClientConnection {
  const normalizedUserId = (options.userPublicId ?? '').trim().toLowerCase();

  // Without `userPublicId`, create an isolated non-multiplexed connection.
  if (!normalizedUserId) {
    const closePhysical = openPhysicalRealtimeConnection(options.onEvent, options.requestTokenFn);
    return { disconnect: closePhysical };
  }

  // If a shared connection belongs to a DIFFERENT account, close it immediately (bypass the 1500ms grace period).
  if (
    activeSharedMultiplexer &&
    (activeSharedMultiplexer.userPublicId !== normalizedUserId || activeSharedMultiplexer.disposed)
  ) {
    destroySharedMultiplexerImmediate(activeSharedMultiplexer);
  }

  let mux = activeSharedMultiplexer;
  if (!mux) {
    const subscribers = new Set<(event: RealtimeClientEvent) => void>();
    const dispatchToSubscribers = (event: RealtimeClientEvent) => {
      for (const sub of Array.from(subscribers)) {
        try {
          sub(event);
        } catch {
          // Isolate errors per listener so one failing callback cannot disrupt others.
        }
      }
    };

    const closePhysical = openPhysicalRealtimeConnection(
      dispatchToSubscribers,
      options.requestTokenFn,
    );

    mux = {
      userPublicId: normalizedUserId,
      subscribers,
      graceCloseTimer: null,
      disposed: false,
      closePhysicalConnection: () => {
        mux!.disposed = true;
        closePhysical();
      },
    };
    activeSharedMultiplexer = mux;
  }

  if (mux.graceCloseTimer !== null) {
    clearTimeout(mux.graceCloseTimer);
    mux.graceCloseTimer = null;
  }

  mux.subscribers.add(options.onEvent);

  let subscriberRemoved = false;
  const targetMux = mux;

  const disconnect = () => {
    if (subscriberRemoved) {
      return;
    }
    subscriberRemoved = true;
    targetMux.subscribers.delete(options.onEvent);

    if (targetMux.disposed) {
      return;
    }

    if (targetMux.subscribers.size === 0) {
      if (targetMux.graceCloseTimer !== null) {
        clearTimeout(targetMux.graceCloseTimer);
      }
      targetMux.graceCloseTimer = setTimeout(() => {
        targetMux.graceCloseTimer = null;
        if (targetMux.subscribers.size === 0 && !targetMux.disposed) {
          destroySharedMultiplexerImmediate(targetMux);
        }
      }, REALTIME_MULTIPLEX_GRACE_MS);
    }
  };

  return { disconnect };
}
