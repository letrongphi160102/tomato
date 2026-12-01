import 'server-only';

import { createTransport, type Transporter } from 'nodemailer';

import { EmailDeliveryError, type EmailMessage, type EmailProvider } from '@/core/email/types';
import { logger } from '@/core/logger';

export const GMAIL_SMTP_HOST = 'smtp.gmail.com';
export const GMAIL_SMTP_PORT = 465;

const DEFAULT_CONNECTION_TIMEOUT_MS = 5_000;
const DEFAULT_GREETING_TIMEOUT_MS = 5_000;
const DEFAULT_SOCKET_TIMEOUT_MS = 10_000;

export interface GmailSmtpAdapterOptions {
  readonly user: string;
  readonly pass: string;
  readonly from: string;
  readonly host?: string;
  readonly port?: number;
  readonly secure?: boolean;
  readonly connectionTimeoutMs?: number;
  readonly greetingTimeoutMs?: number;
  readonly socketTimeoutMs?: number;
  /** Optional mock transporter injection for unit tests. */
  readonly transporter?: Transporter;
}

/**
 * Zero-cost production email adapter using Gmail SMTP + App Password (no custom domain required).
 * Enforces mandatory TLS (SMTPS port 465 `secure: true` by default, or `requireTLS: true` on port 587)
 * and never logs the App Password, OTP codes, or password reset links.
 */
export class GmailSmtpAdapter implements EmailProvider {
  public readonly provider = 'gmail' as const;

  private readonly from: string;
  private readonly transporter: Transporter;

  constructor(options: GmailSmtpAdapterOptions) {
    const trimmedFrom = options.from.trim();
    if (!trimmedFrom) {
      throw new Error('EMAIL_FROM là bắt buộc để khởi tạo GmailSmtpAdapter');
    }
    this.from = trimmedFrom;

    if (options.transporter) {
      this.transporter = options.transporter;
      return;
    }

    const trimmedUser = options.user.trim();
    const trimmedPass = options.pass.trim();
    if (!trimmedUser || !trimmedPass) {
      throw new Error(
        'SMTP_USER và SMTP_PASS (Gmail App Password) là bắt buộc cho GmailSmtpAdapter',
      );
    }

    const port = options.port ?? GMAIL_SMTP_PORT;
    const secure = options.secure ?? port === GMAIL_SMTP_PORT;

    this.transporter = createTransport({
      host: (options.host ?? GMAIL_SMTP_HOST).trim(),
      port,
      secure,
      // Prevent plaintext downgrade attacks when negotiating STARTTLS on port 587.
      requireTLS: !secure,
      auth: {
        user: trimmedUser,
        pass: trimmedPass,
      },
      connectionTimeout: options.connectionTimeoutMs ?? DEFAULT_CONNECTION_TIMEOUT_MS,
      greetingTimeout: options.greetingTimeoutMs ?? DEFAULT_GREETING_TIMEOUT_MS,
      socketTimeout: options.socketTimeoutMs ?? DEFAULT_SOCKET_TIMEOUT_MS,
    });
  }

  async send(message: EmailMessage): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: this.from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      });
    } catch (error) {
      const errObj =
        typeof error === 'object' && error !== null
          ? (error as {
              readonly code?: unknown;
              readonly responseCode?: unknown;
              readonly name?: unknown;
            })
          : null;
      // Never log `message.html`, `message.text`, `message.subject`, or Gmail App Password credentials.
      logger.error(
        {
          component: 'email',
          provider: this.provider,
          errorCode:
            typeof errObj?.code === 'string' || typeof errObj?.code === 'number'
              ? errObj.code
              : 'GMAIL_SMTP_SEND_FAILED',
          responseCode: typeof errObj?.responseCode === 'number' ? errObj.responseCode : null,
          errorName: typeof errObj?.name === 'string' ? errObj.name : 'Error',
        },
        'Gửi email qua Gmail SMTP thất bại',
      );
      throw new EmailDeliveryError(this.provider, 'Không thể gửi email qua Gmail SMTP', {
        cause: error,
      });
    }
  }

  async verify(): Promise<boolean> {
    try {
      await this.transporter.verify();
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    this.transporter.close();
  }
}
