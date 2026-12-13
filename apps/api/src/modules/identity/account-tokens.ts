import type { Ctx } from '../../db/context.js';
import { generateOpaqueToken, sha256 } from './tokens.js';

export type TokenPurpose = 'password_reset' | 'email_verify' | 'invite';

/** مدد الصلاحية */
export const TOKEN_TTL_MS: Record<TokenPurpose, number> = {
  password_reset: 60 * 60_000,
  email_verify: 48 * 3_600_000,
  invite: 7 * 86_400_000,
};

/** مسار الصفحة في الواجهة؛ التوكن في الجزء # فلا يصل إلى سجلات الخادم ولا ترويسة Referer */
export const TOKEN_PATHS: Record<TokenPurpose, string> = {
  password_reset: '/reset-password',
  email_verify: '/verify-email',
  invite: '/invite',
};

/**
 * يصدر توكناً جديداً لمرة واحدة ويبطل غير المستعمل من الغرض نفسه (رابط واحد صالح في كل وقت).
 * Issues a one-time token; older unused tokens of the same purpose are invalidated.
 */
export const issueAccountToken = async (
  ctx: Ctx,
  userId: string,
  purpose: TokenPurpose,
  createdBy: string | null = null,
): Promise<{ token: string; path: string }> => {
  await ctx.trx
    .updateTable('accountTokens')
    .set({ expiresAt: new Date() })
    .where('userId', '=', userId)
    .where('purpose', '=', purpose)
    .where('usedAt', 'is', null)
    .where('expiresAt', '>', new Date())
    .execute();
  const { token, hash } = generateOpaqueToken();
  await ctx.trx
    .insertInto('accountTokens')
    .values({
      userId,
      purpose,
      tokenHash: hash,
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS[purpose]),
      createdBy,
    })
    .execute();
  return { token, path: `${TOKEN_PATHS[purpose]}#token=${token}` };
};

/** يستهلك التوكن إن كان صالحاً (غير مستعمل ولا منتهٍ ومن الغرض نفسه) ويعيد صاحبه */
export const consumeAccountToken = async (
  ctx: Ctx,
  token: string,
  purpose: TokenPurpose,
): Promise<{ userId: string } | null> => {
  const row = await ctx.trx
    .selectFrom('accountTokens')
    .select(['id', 'userId', 'purpose', 'expiresAt', 'usedAt'])
    .where('tokenHash', '=', sha256(token))
    .forUpdate()
    .executeTakeFirst();
  if (!row || row.purpose !== purpose || row.usedAt || row.expiresAt <= new Date()) return null;
  await ctx.trx
    .updateTable('accountTokens')
    .set({ usedAt: new Date() })
    .where('id', '=', row.id)
    .execute();
  return { userId: row.userId };
};

/** آخر توكن صدر للغرض (لفترة التهدئة بين الطلبات) */
export const lastTokenAt = async (
  ctx: Ctx,
  userId: string,
  purpose: TokenPurpose,
): Promise<Date | null> => {
  const row = await ctx.trx
    .selectFrom('accountTokens')
    .select('createdAt')
    .where('userId', '=', userId)
    .where('purpose', '=', purpose)
    .orderBy('createdAt', 'desc')
    .executeTakeFirst();
  return row?.createdAt ?? null;
};
