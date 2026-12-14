import nodemailer from 'nodemailer';
import type { Logger } from 'pino';

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: string; contentType: string }[];
  headers?: Record<string, string>;
};

/** وسيط إرسال البريد: SMTP في الإنتاج، وذاكرة في الاختبارات */
export type MailTransport = { send: (msg: MailMessage) => Promise<void> };

/**
 * SMTP عام عبر nodemailer، مثلاً Resend:
 *   SMTP_URL=smtps://resend:API_KEY@smtp.resend.com:465
 */
export const createSmtpTransport = (smtpUrl: string, from: string): MailTransport => {
  const transporter = nodemailer.createTransport(smtpUrl);
  return {
    send: async (msg) => {
      await transporter.sendMail({ from, ...msg });
    },
  };
};

/**
 * بلا SMTP: في التطوير يُكتب الموضوع والرابط في السجل لتجربة التدفقات محلياً،
 * وفي الإنتاج يفشل الإرسال فيبقى في الطابور ويُعاد لاحقاً (لا روابط حساسة في السجلات).
 */
export const createFallbackTransport = (logger: Logger, production: boolean): MailTransport => ({
  send: async (msg) => {
    if (production) throw new Error('SMTP_URL is not configured');
    logger.info({ to: msg.to, subject: msg.subject, text: msg.text }, 'mail (dev, not sent)');
  },
});

export const createMemoryTransport = (): MailTransport & { sent: MailMessage[] } => {
  const sent: MailMessage[] = [];
  return {
    sent,
    send: async (msg) => {
      sent.push(msg);
    },
  };
};

export type TelegramApi = {
  call: <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>;
};

export class TelegramError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

/** عميل Bot API بسيط عبر fetch؛ base قابل للاستبدال في الاختبار */
export const createTelegramApi = (
  token: string,
  base = 'https://api.telegram.org',
  timeoutMs = 35_000,
): TelegramApi => ({
  call: async <T>(method: string, params: Record<string, unknown> = {}) => {
    const res = await fetch(`${base}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: T;
      description?: string;
    } | null;
    if (!res.ok || !body?.ok) {
      throw new TelegramError(
        `Telegram ${method}: ${body?.description ?? `HTTP ${res.status}`}`,
        res.status,
      );
    }
    return body.result as T;
  },
});
