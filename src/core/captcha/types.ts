import 'server-only';

export type CaptchaProviderType = 'turnstile' | 'stub';

export interface CaptchaVerifyInput {
  readonly token: string;
  readonly remoteIp?: string | null;
  readonly expectedAction?: string;
}

export interface CaptchaVerifyResult {
  readonly success: boolean;
  readonly errorCodes: readonly string[];
}

/**
 * Abstract bot-verification port (Section 1.1) decoupling Auth domain logic from Cloudflare Turnstile.
 */
export interface CaptchaProvider {
  readonly provider: CaptchaProviderType;
  verify(input: CaptchaVerifyInput): Promise<CaptchaVerifyResult>;
}
