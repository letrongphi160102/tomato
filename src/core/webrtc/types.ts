export interface IceServerConfigDto {
  readonly urls: string | readonly string[];
  readonly username?: string;
  readonly credential?: string;
}

/**
 * Allowlisted DTO returned by `POST /api/v1/calls/ice-servers`.
 * Strictly contains only sanitized `iceServers` (`urls`, `username`, `credential`) and `ttlSeconds`;
 * never exposes `apiKey`, `secretKey`, or internal configuration details.
 */
export interface IceServersResponseDto {
  readonly iceServers: readonly IceServerConfigDto[];
  readonly ttlSeconds: number;
}

export type TurnCredentialSource = 'metered_ephemeral' | 'metered_api_key' | 'stun_fallback';

export interface TurnCredentialFetchResult {
  readonly iceServers: readonly IceServerConfigDto[];
  readonly ttlSeconds: number;
  readonly source: TurnCredentialSource;
}

export interface TurnCredentialProvider {
  readonly name: 'metered' | 'stun_fallback';
  getIceServers(): Promise<TurnCredentialFetchResult>;
}

/** Maximum TTL for ephemeral TURN credentials issued to browsers: 900 seconds (15 minutes). */
export const EPHEMERAL_TURN_TTL_SECONDS = 900;

/**
 * Short server-side cache window (up to 5 minutes out of the 15-minute total TTL)
 * to reuse credentials already propagated across Metered edge nodes for both caller and callee,
 * while guaranteeing credentials returned to browsers always expire in <= 15 minutes.
 */
export const EPHEMERAL_TURN_SERVER_CACHE_SECONDS = 300;

export const PUBLIC_STUN_ICE_SERVERS: readonly IceServerConfigDto[] = Object.freeze([
  Object.freeze({ urls: 'stun:stun.l.google.com:19302' }),
  Object.freeze({ urls: 'stun:stun1.l.google.com:19302' }),
  Object.freeze({ urls: 'stun:stun.cloudflare.com:3478' }),
]);
