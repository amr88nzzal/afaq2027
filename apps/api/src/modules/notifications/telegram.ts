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
 * يستخرج رمز الربط من "/start CODE" أو من الرمز وحده (حين يلصقه المستخدم يدوياً).
 * Extracts the link code from "/start CODE" or a bare pasted code.
 */
export const parseLinkCode = (text: string): string | null => {
  const t = text.trim();
  const m = /^\/start(?:@\w+)?\s+([A-Z0-9]{6,20})$/i.exec(t) ?? /^([A-HJ-NP-Z2-9]{10})$/i.exec(t);
  return m ? m[1]!.toUpperCase() : null;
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
  const code = parseLinkCode(msg.text);
  if (!code) {
    await api.call('sendMessage', { chat_id: chatId, text: REPLIES[fallback].help });
    return;
  }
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

/** حالة الاستقبال لفحص الجاهزية وأمر telegram-check */
export type PollerState = {
  /** آخر استطلاع ناجح (ms) */
  lastOkAt: number | null;
  /** آخر خطأ، مثل تعارض webhook أو عملية أخرى تستطلع بالتوكن نفسه */
  lastError: string | null;
};

/**
 * شرح أسباب فشل الاستقبال الشائعة. 409 يعني أن التوكن مستعمل في مكان آخر:
 * webhook مضبوط (من مشروع سابق) أو عملية أخرى تستدعي getUpdates بالتوكن نفسه.
 */
export const explainTelegramError = (message: string, status?: number): string => {
  if (status === 409 && /webhook/i.test(message)) {
    return 'webhook is set on this bot token (another project receives the updates): run `node dist/cli.js telegram-check` and remove it, or use a new bot';
  }
  if (status === 409) {
    return 'another process is polling this bot token (getUpdates conflict): stop it, or use a new bot for this site';
  }
  if (status === 401 || status === 404) return 'TELEGRAM_BOT_TOKEN is invalid or revoked';
  return message;
};

/**
 * يتحقق عند البدء: التوكن صالح، اسم البوت يطابق TELEGRAM_BOT_USERNAME (وإلا تفتح روابط
 * الربط بوتاً آخر)، ولا webhook يسرق التحديثات. لا يحذف الـ webhook تلقائياً لأنه قد يخص مشروعاً آخر.
 */
export const checkTelegramSetup = async (
  api: TelegramApi,
  expectedUsername: string,
): Promise<{ username: string; webhookUrl: string; problems: string[] }> => {
  const me = await api.call<{ username?: string }>('getMe');
  const hook = await api.call<{ url?: string; pending_update_count?: number }>('getWebhookInfo');
  const username = me.username ?? '';
  const webhookUrl = hook.url ?? '';
  const problems: string[] = [];
  if (username.toLowerCase() !== expectedUsername.toLowerCase()) {
    problems.push(
      `TELEGRAM_BOT_USERNAME is "${expectedUsername}" but the token belongs to "@${username}": link buttons open the wrong bot`,
    );
  }
  if (webhookUrl) {
    problems.push(
      `a webhook is set (${new URL(webhookUrl).host}): updates go there, not to this site`,
    );
  }
  return { username, webhookUrl, problems };
};

/**
 * استقبال التحديثات بالاستطلاع الطويل (getUpdates): لا يحتاج مساراً عاماً ولا webhook.
 * الإزاحة في الذاكرة؛ بعد إعادة التشغيل قد يُعاد تحديث، والرمز يُستهلك مرة واحدة فلا ضرر.
 */
export const startTelegramPoller = (
  db: Db,
  api: TelegramApi,
  logger: Logger,
  opts: { botUsername?: string; retryMs?: number } = {},
): { stop: () => void; state: PollerState; done: Promise<void> } => {
  let stopped = false;
  let offset = 0;
  const state: PollerState = { lastOkAt: null, lastError: null };
  const retryMs = opts.retryMs ?? 10_000;
  const loop = async () => {
    if (opts.botUsername) {
      try {
        const setup = await checkTelegramSetup(api, opts.botUsername);
        for (const p of setup.problems) logger.error(`telegram: ${p}`);
      } catch (err) {
        const e = err as { message?: string; status?: number };
        logger.error(`telegram: ${explainTelegramError(e.message ?? String(err), e.status)}`);
      }
    }
    let lastLogged = '';
    while (!stopped) {
      try {
        const updates = await api.call<Update[]>('getUpdates', {
          offset,
          timeout: 25,
          allowed_updates: ['message'],
        });
        state.lastOkAt = Date.now();
        if (state.lastError) logger.info('telegram polling recovered');
        state.lastError = null;
        lastLogged = '';
        for (const u of updates) {
          offset = Math.max(offset, u.update_id + 1);
          await handleTelegramUpdate(db, api, u).catch((err: unknown) =>
            logger.warn({ err }, 'telegram update failed'),
          );
        }
      } catch (err) {
        if (stopped) return;
        const e = err as { message?: string; status?: number };
        state.lastError = explainTelegramError(e.message ?? String(err), e.status);
        // الخطأ نفسه يُسجَّل مرة واحدة حتى يتغير، لا كل 10 ثوانٍ
        if (state.lastError !== lastLogged) {
          logger.error(`telegram polling: ${state.lastError}`);
          lastLogged = state.lastError;
        }
        await new Promise((r) => setTimeout(r, retryMs).unref());
      }
    }
  };
  const done = loop();
  return {
    state,
    done,
    stop: () => {
      stopped = true;
    },
  };
};
