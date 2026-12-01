export interface RedisSetOptions {
  /** Expiration time in seconds (EX). */
  ex?: number;
  /** Expiration time in milliseconds (PX). */
  px?: number;
  /** Set only if the key does not already exist (NX). */
  nx?: boolean;
}

export type RedisProviderType = 'local' | 'upstash';

/**
 * Shared abstract port across Local Redis (TCP via ioredis)
 * and Production Upstash Redis (HTTP REST via @upstash/redis).
 */
export interface RedisClient {
  readonly provider: RedisProviderType;
  ping(): Promise<string>;
  get(key: string): Promise<string | null>;
  mget(...keys: string[]): Promise<(string | null)[]>;
  set(key: string, value: string, options?: RedisSetOptions): Promise<'OK' | null>;
  del(...keys: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  pexpire(key: string, milliseconds: number): Promise<number>;
  pttl(key: string): Promise<number>;
  eval<T = unknown>(script: string, keys: string[], args: (string | number)[]): Promise<T>;
  close(): Promise<void>;
}
