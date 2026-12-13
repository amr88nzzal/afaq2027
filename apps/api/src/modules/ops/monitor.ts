import { BRAND_NAME } from '@afaq/shared';
import type { Logger } from 'pino';
import type { MailTransport, TelegramApi } from '../notifications/transports.js';
import { startPeriodic } from '../../shared/periodic.js';
import type { CheckState, HealthReport } from './health.js';

/**
 * التنبيه التشغيلي: يفحص كل بضع دقائق ويرسل إلى قناة المسؤول (تيليجرام و/أو بريد) عند ظهور عطل،
 * وتذكيراً كل 6 ساعات ما دام قائماً، ورسالة عند التعافي. يرسل مباشرة لا عبر الطابور
 * (فالطابور نفسه قد يكون العطل، أو القاعدة متوقفة).
 * Ops alerting: direct (not via the outbox), on change, every 6 h while failing, and on recovery.
 */
export type AlertChannels = {
  telegram?: { api: TelegramApi; chatId: string };
  mail?: { transport: MailTransport; to: string };
};

const REMIND_MS = 6 * 3_600_000;

const LABELS: Record<string, string> = {
  db: 'قاعدة البيانات',
  files: 'مجلد المستندات',
  notifications: 'طابور الإشعارات (بريد/تيليجرام)',
  backup: 'النسخ الاحتياطي',
};
const STATE: Partial<Record<CheckState, string>> = { down: 'متوقف', degraded: 'متأخر أو فاشل' };

export const failing = (r: HealthReport): string[] =>
  Object.entries(r.checks)
    .filter(([, s]) => s === 'down' || s === 'degraded')
    .map(([k]) => k)
    .sort();

export const alertText = (
  kind: 'alert' | 'reminder' | 'recovered',
  r: HealthReport,
  host: string,
) => {
  const brand = BRAND_NAME.ar;
  if (kind === 'recovered') return `✅ ${brand} (${host}): عادت كل الفحوص سليمة.`;
  const lines = failing(r).map((k) => `• ${LABELS[k] ?? k}: ${STATE[r.checks[k]!] ?? r.checks[k]}`);
  const head = kind === 'reminder' ? '⏰ ما زال العطل قائماً' : '🚨 تنبيه تشغيلي';
  return `${head} — ${brand} (${host})\n${lines.join('\n')}\nالتفاصيل: ${host}/health/ready`;
};

export type Monitor = { stop: () => void; tick: () => Promise<void> };

export const createMonitor = (opts: {
  check: () => Promise<HealthReport>;
  channels: AlertChannels;
  logger: Logger;
  /** للنص فقط: PUBLIC_URL */
  host: string;
  now?: () => number;
}): Monitor => {
  const now = opts.now ?? Date.now;
  let last: string[] = [];
  let lastSentAt = 0;

  const send = async (text: string) => {
    const jobs: Promise<unknown>[] = [];
    if (opts.channels.telegram) {
      jobs.push(
        opts.channels.telegram.api.call('sendMessage', {
          chat_id: opts.channels.telegram.chatId,
          text,
          disable_web_page_preview: true,
        }),
      );
    }
    if (opts.channels.mail) {
      const subject = text.split('\n')[0]!.slice(0, 150);
      jobs.push(
        opts.channels.mail.transport.send({
          to: opts.channels.mail.to,
          subject,
          text,
          html: `<pre style="font-family:inherit;white-space:pre-wrap">${text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')}</pre>`,
        }),
      );
    }
    const results = await Promise.allSettled(jobs);
    for (const r of results) {
      if (r.status === 'rejected') opts.logger.error({ err: r.reason }, 'ops alert not delivered');
    }
  };

  const tick = async () => {
    const report = await opts.check();
    const bad = failing(report);
    const changed = bad.join(',') !== last.join(',');
    if (bad.length && (changed || now() - lastSentAt >= REMIND_MS)) {
      // تغيّر قائمة الأعطال = تنبيه؛ بقاؤها كما هي = تذكير دوري
      opts.logger.warn({ checks: report.checks }, 'health degraded');
      await send(alertText(changed ? 'alert' : 'reminder', report, opts.host));
      lastSentAt = now();
    } else if (!bad.length && last.length) {
      opts.logger.info('health recovered');
      await send(alertText('recovered', report, opts.host));
      lastSentAt = 0;
    }
    last = bad;
  };

  return { tick, stop: () => undefined };
};

/** يشغّل المراقب دورياً داخل عملية الـ API (مثيل واحد، كعامل الطابور) */
export const startMonitor = (
  monitor: Monitor,
  intervalMs: number,
  logger: Logger,
): { stop: () => void } => {
  // الجولة الأولى بعد دقيقة: تمهل الحاويات الأخرى عند الإقلاع
  const first = setTimeout(
    () => void monitor.tick().catch((err) => logger.error({ err }, 'monitor failed')),
    60_000,
  );
  first.unref();
  const periodic = startPeriodic(
    () => monitor.tick(),
    (err) => logger.error({ err }, 'monitor failed'),
    intervalMs,
  );
  return {
    stop: () => {
      clearTimeout(first);
      periodic.stop();
    },
  };
};
