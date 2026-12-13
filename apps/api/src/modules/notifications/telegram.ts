import { randomBytes } from 'node:crypto';
import type { Logger } from 'pino';
import { BRAND_NAME, type Lang, type TelegramLink, type TelegramStatus } from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { audit, withActor, type Ctx } from '../../db/context.js';
import { sha256 } from '../identity/tokens.js';
import type { TelegramApi } from './transports.js';

export const LINK_CODE_MINUTES = 15;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** رمز ربط قصير (10 أحرف، ~49 بت) يكفي لمدة 15 دقيقة مع حد معدّل الإنشاء */
const generateLinkCode = (): string =>
  Array.from(randomBytes(10), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');

export type TelegramConfig = { api: TelegramApi; botUsername: string };

export const telegramStatus = async (
  ctx: Ctx,
  userId: string,
  available: boolean,
): Promise<TelegramStatus> => {
  const link = await ctx.trx
    .selectFrom('telegramLinks')
    .select(['username', 'linkedAt'])
    .where('userId', '=', userId)
    .executeTakeFirst();
  return {
    available,
    linked: !!link,
    username: link?.username ?? null,
    linkedAt: link ? link.linkedAt.toISOString() : null,
  };
};

/** ينشئ رمز ربط ويبطل الرموز السابقة للمستخدم */
export const createLinkCode = async (
  ctx: Ctx,
  userId: string,
  botUsername: string,
): Promise<TelegramLink> => {
  const code = generateLinkCode();
  const expiresAt = new Date(Date.now() + LINK_CODE_MINUTES * 60_000);
  await ctx.trx.deleteFrom('telegramLinkCodes').where('userId', '=', userId).execute();
  await ctx.trx
    .insertInto('telegramLinkCodes')
    .values({ codeHash: sha256(code), userId, expiresAt })
    .execute();
  return {
    code,
    url: `https://t.me/${botUsername}?start=${code}`,
    expiresAt: expiresAt.toISOString(),
  };
};

export const unlinkTelegram = async (ctx: Ctx, userId: string): Promise<void> => {
  const removed = await ctx.trx
    .deleteFrom('telegramLinks')
    .where('userId', '=', userId)
    .executeTakeFirst();
  if (Number(removed.numDeletedRows) > 0) {
    await audit(ctx, { action: 'telegram_unlinked', entity: 'users', entityId: userId });
  }
};

type Update = {
  update_id: number;
  message?: {
    text?: string;
    chat?: { id: number; type?: string };
    from?: { username?: string; language_code?: string };
  };
};

const REPLIES: Record<Lang, { linked: string; invalid: string; help: string }> = {
  ar: {
    linked: `تم ربط حسابك في ${BRAND_NAME.ar}. ستصلك الإشعارات هنا.`,
    invalid: 'رمز الربط غير صالح أو منتهٍ. أنشئ رمزاً جديداً من صفحة حسابك.',
    help: `هذا بوت إشعارات ${BRAND_NAME.ar}. للربط افتح صفحة حسابك واضغط «ربط تيليجرام».`,
  },
  en: {
    linked: `Your ${BRAND_NAME.en} account is linked. Notifications will arrive here.`,
    invalid: 'This link code is invalid or expired. Create a new one from your account page.',
    help: `This is the ${BRAND_NAME.en} notifications bot. To link, open your account page and press "Link Telegram".`,
  },
};

/**
 * يعالج تحديثاً واحداً: "/start CODE" في محادثة خاصة يربط المحادثة بصاحب الرمز.
 * Handles one update; only private chats can link.
 */
export const handleTelegramUpdate = async (
  db: Db,
  api: TelegramApi,
  update: Update,
): Promise<void> => {
  const msg = update.message;
  const chatId = msg?.chat?.id;
  if (!msg?.text || !chatId || msg.chat?.type !== 'private') return;
  // لغة تيليجرام إن كانت إنجليزية، وإلا العربية (اللغة الافتراضية)
  const fallback: Lang = msg.from?.language_code?.startsWith('en') ? 'en' : 'ar';
  const match = /^\/start(?:@\w+)?\s+([A-Z0-9]{6,20})\s*$/i.exec(msg.text.trim());
  if (!match) {
    await api.call('sendMessage', { chat_id: chatId, text: REPLIES[fallback].help });
    return;
  }
  const code = match[1]!.toUpperCase();
  const linked = await withActor(db, { kind: 'system' }, async (ctx) => {
    const row = await ctx.trx
      .deleteFrom('telegramLinkCodes')
      .where('codeHash', '=', sha256(code))
      .returning(['userId', 'expiresAt'])
      .executeTakeFirst();
    if (!row || row.expiresAt <= new Date()) return null;
    const user = await ctx.trx
      .selectFrom('users')
      .select(['id', 'locale', 'status'])
      .where('id', '=', row.userId)
      .executeTakeFirst();
    if (!user || user.status !== 'active') return null;
    const username = msg.from?.username?.slice(0, 100) ?? null;
    await ctx.trx
      .insertInto('telegramLinks')
      .values({ userId: user.id, chatId, username })
      .onConflict((oc) =>
        oc.column('userId').doUpdateSet({ chatId, username, linkedAt: new Date() }),
      )
      .execute();
    await audit(ctx, {
      action: 'telegram_linked',
      entity: 'users',
      entityId: user.id,
      actorId: user.id,
    });
    return user.locale;
  });
  await api.call('sendMessage', {
    chat_id: chatId,
    text: linked ? REPLIES[linked].linked : REPLIES[fallback].invalid,
  });
};

/**
 * استقبال التحديثات بالاستطلاع الطويل (getUpdates): لا يحتاج مساراً عاماً ولا webhook.
 * الإزاحة في الذاكرة؛ بعد إعادة التشغيل قد يُعاد تحديث، والرمز يُستهلك مرة واحدة فلا ضرر.
 */
export const startTelegramPoller = (
  db: Db,
  api: TelegramApi,
  logger: Logger,
): { stop: () => void } => {
  let stopped = false;
  let offset = 0;
  const loop = async () => {
    while (!stopped) {
      try {
        const updates = await api.call<Update[]>('getUpdates', {
          offset,
          timeout: 25,
          allowed_updates: ['message'],
        });
        for (const u of updates) {
          offset = Math.max(offset, u.update_id + 1);
          await handleTelegramUpdate(db, api, u).catch((err: unknown) =>
            logger.warn({ err }, 'telegram update failed'),
          );
        }
      } catch (err) {
        if (stopped) return;
        logger.warn({ err: err instanceof Error ? err.message : err }, 'telegram polling error');
        await new Promise((r) => setTimeout(r, 10_000).unref());
      }
    }
  };
  void loop();
  return {
    stop: () => {
      stopped = true;
    },
  };
};
