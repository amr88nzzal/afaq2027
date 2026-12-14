import { sql } from 'kysely';
import type { Logger } from 'pino';
import type { NotificationTemplate } from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Ctx } from '../../db/context.js';
import { render, toHtml, toText } from './templates.js';
import { TelegramError, type MailTransport, type TelegramApi } from './transports.js';

export type Channel = 'email' | 'telegram';

/** قوالب المصادقة تُرسل بالبريد فقط (روابطها سرية) */
const EMAIL_ONLY: ReadonlySet<NotificationTemplate> = new Set([
  'password_reset',
  'email_verify',
  'student_invite',
  'inquiry_received',
]);

/**
 * يُدرج إشعاراً داخل معاملة العمل نفسها (ctx.trx): إن تراجع العمل تراجع الإشعار.
 * العنوان ولغة المستخدم تُقرأ وقت الإرسال، فلا يحتاج الفاعل لرؤية بريد المستلم (RLS).
 * Enqueue inside the business transaction (outbox pattern).
 */
export const enqueueNotification = async (
  ctx: Ctx,
  userId: string,
  template: NotificationTemplate,
  payload: Record<string, unknown> = {},
): Promise<void> => {
  const channels: Channel[] = EMAIL_ONLY.has(template) ? ['email'] : ['email', 'telegram'];
  await ctx.trx
    .insertInto('notificationOutbox')
    .values(
      channels.map((channel) => ({
        userId,
        channel,
        template,
        payload: JSON.stringify(payload),
      })),
    )
    .execute();
};

/**
 * بريد لزائر بلا حساب (استفسار أو حجز من النموذج العام): العنوان واللغة في الصف نفسه،
 * والتحية بلا اسم لأن الاسم مدخل عام.
 */
export const enqueueEmail = async (
  ctx: Ctx,
  to: { email: string; locale: 'ar' | 'en' },
  template: NotificationTemplate,
  payload: Record<string, unknown> = {},
): Promise<void> => {
  await ctx.trx
    .insertInto('notificationOutbox')
    .values({
      userId: null,
      toEmail: to.email,
      toLocale: to.locale,
      channel: 'email',
      template,
      payload: JSON.stringify(payload),
    })
    .execute();
};

export const MAX_ATTEMPTS = 6;
/** انتظار ما بعد المحاولة n: دقيقة، 5، 15، ساعة، 3 ساعات */
const BACKOFF_MINUTES = [1, 5, 15, 60, 180];
export const backoffMinutes = (attempts: number): number =>
  BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)] ?? 180;

export type DeliveryDeps = {
  db: Db;
  logger: Logger;
  mail: MailTransport;
  /** بلا بوت مضبوط تُتخطى إشعارات تيليجرام */
  telegram?: TelegramApi;
  publicUrl: string;
};

type Outcome = { status: 'sent' | 'skipped' } | { status: 'retry' | 'failed'; error: string };

const system = { kind: 'system' as const };

/**
 * دفعة واحدة من الطابور: يحجز المستحق (SKIP LOCKED مع مهلة 10 دقائق ضد التعطل)،
 * يرسل خارج المعاملة، ثم يسجّل النتيجة. يعيد عدد ما عالجه.
 */
export const processOutboxBatch = async (deps: DeliveryDeps, limit = 20): Promise<number> => {
  const { db } = deps;
  const claimed = await withActor(db, system, async ({ trx }) => {
    const rows = await sql<{
      id: string;
      userId: string | null;
      toEmail: string | null;
      toLocale: 'ar' | 'en' | null;
      channel: Channel;
      template: string;
      payload: Record<string, unknown>;
      attempts: number;
    }>`
      update notification_outbox
         set attempts = attempts + 1, next_attempt_at = now() + interval '10 minutes'
       where id in (select id from notification_outbox
                     where status = 'pending' and next_attempt_at <= now()
                     order by next_attempt_at
                     limit ${limit}
                     for update skip locked)
      returning id, user_id as "userId", to_email as "toEmail", to_locale as "toLocale", channel, template, payload, attempts`.execute(
      trx,
    );
    return rows.rows;
  });

  for (const row of claimed) {
    let outcome: Outcome;
    try {
      outcome = await deliver(deps, row);
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      // حظر البوت أو محادثة محذوفة: لا فائدة من الإعادة
      const permanent = err instanceof TelegramError && (err.status === 403 || err.status === 400);
      outcome = {
        status: permanent || row.attempts >= MAX_ATTEMPTS ? 'failed' : 'retry',
        error: error.slice(0, 500),
      };
      deps.logger.warn(
        { outboxId: row.id, channel: row.channel, template: row.template, err: error },
        'notification delivery failed',
      );
    }
    await withActor(db, system, async ({ trx }) => {
      const base = trx.updateTable('notificationOutbox').where('id', '=', row.id);
      if (outcome.status === 'retry') {
        await base
          .set({
            lastError: outcome.error,
            nextAttemptAt: sql`now() + make_interval(mins => ${backoffMinutes(row.attempts)})`,
          })
          .execute();
      } else {
        // الروابط (path) قد تحمل توكناً سرياً: تُحذف بعد انتهاء المحاولات
        await base
          .set({
            status: outcome.status,
            sentAt: outcome.status === 'sent' ? new Date() : null,
            lastError: outcome.status === 'failed' ? outcome.error : null,
            payload: sql`payload - 'path' - 'unsubscribeToken'`,
          })
          .execute();
      }
    });
  }
  return claimed.length;
};

const deliver = async (
  deps: DeliveryDeps,
  row: {
    userId: string | null;
    toEmail: string | null;
    toLocale: 'ar' | 'en' | null;
    channel: Channel;
    template: string;
    payload: Record<string, unknown>;
  },
): Promise<Outcome> => {
  if (!row.userId) {
    if (!row.toEmail || row.channel !== 'email') return { status: 'skipped' };
    const locale = row.toLocale ?? 'ar';
    const rendered = render({
      template: row.template,
      locale,
      name: '',
      payload: row.payload,
      publicUrl: deps.publicUrl,
    });
    await deps.mail.send({
      to: row.toEmail,
      subject: rendered.subject,
      text: toText(rendered),
      html: toHtml(rendered, locale),
      attachments: rendered.attachment ? [rendered.attachment] : undefined,
    });
    return { status: 'sent' };
  }
  const userId = row.userId;
  const user = await withActor(deps.db, system, ({ trx }) =>
    trx
      .selectFrom('users')
      .leftJoin('telegramLinks', 'telegramLinks.userId', 'users.id')
      .select([
        'users.email',
        'users.fullName',
        'users.locale',
        'users.status',
        'users.followUpsOptOutAt',
        'telegramLinks.chatId',
      ])
      .where('users.id', '=', userId)
      .executeTakeFirst(),
  );
  if (!user || user.status !== 'active') return { status: 'skipped' };
  // أوقف المتابعة بعد إدراج الرسالة وقبل إرسالها: لا تُرسل
  if (row.template.startsWith('follow_up_') && user.followUpsOptOutAt) return { status: 'skipped' };
  const rendered = render({
    template: row.template,
    locale: user.locale,
    name: user.fullName,
    payload: row.payload,
    publicUrl: deps.publicUrl,
  });
  if (row.channel === 'email') {
    await deps.mail.send({
      to: user.email,
      subject: rendered.subject,
      text: toText(rendered),
      html: toHtml(rendered, user.locale),
      attachments: rendered.attachment ? [rendered.attachment] : undefined,
      // إلغاء الاشتراك بنقرة واحدة (RFC 8058) لرسائل المتابعة الاختيارية
      headers: rendered.unsubscribe
        ? {
            'List-Unsubscribe': `<${rendered.unsubscribe.oneClickUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          }
        : undefined,
    });
    return { status: 'sent' };
  }
  if (!deps.telegram || !user.chatId || !rendered.telegram) return { status: 'skipped' };
  await deps.telegram.call('sendMessage', {
    chat_id: user.chatId,
    text: rendered.unsubscribe
      ? `${rendered.telegram}\n\n${rendered.unsubscribe.label}: ${rendered.unsubscribe.pageUrl}`
      : rendered.telegram,
    link_preview_options: { is_disabled: true },
  });
  return { status: 'sent' };
};

/** حذف القديم: المُرسل والمتخطّى بعد 30 يوماً، والفاشل بعد 90 */
export const purgeOutbox = async (db: Db): Promise<void> => {
  await withActor(db, system, async ({ trx }) => {
    await trx
      .deleteFrom('notificationOutbox')
      .where((eb) =>
        eb.or([
          eb.and([
            eb('status', 'in', ['sent', 'skipped']),
            eb('createdAt', '<', sql<Date>`now() - interval '30 days'`),
          ]),
          eb.and([
            eb('status', '=', 'failed'),
            eb('createdAt', '<', sql<Date>`now() - interval '90 days'`),
          ]),
        ]),
      )
      .execute();
    await trx.deleteFrom('telegramLinkCodes').where('expiresAt', '<', new Date()).execute();
    await trx
      .deleteFrom('accountTokens')
      .where('expiresAt', '<', sql<Date>`now() - interval '30 days'`)
      .execute();
  });
};

/**
 * العامل داخل عملية الـ API (مثيل واحد): يفحص الطابور كل intervalMs ويصفّي القديم كل ساعة.
 * In-process worker loop; returns a stop function.
 */
export const startOutboxWorker = (
  deps: DeliveryDeps,
  intervalMs = 5_000,
): { stop: () => Promise<void> } => {
  let stopped = false;
  let lastPurge = 0;
  let running: Promise<void> | null = null;
  const tick = async () => {
    try {
      while (!stopped && (await processOutboxBatch(deps)) > 0) {
        /* يكمل حتى يفرغ المستحق */
      }
      if (Date.now() - lastPurge > 3_600_000) {
        lastPurge = Date.now();
        await purgeOutbox(deps.db);
      }
    } catch (err) {
      deps.logger.error({ err }, 'outbox worker error');
    }
  };
  // لا تتداخل الدورات: دورة طويلة تؤجّل التالية
  const timer = setInterval(() => {
    if (stopped || running) return;
    running = tick().finally(() => {
      running = null;
    });
  }, intervalMs);
  timer.unref();
  return {
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      await running;
    },
  };
};
