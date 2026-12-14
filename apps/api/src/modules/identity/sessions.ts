import { sql } from 'kysely';
import type { Ctx } from '../../db/context.js';
import { invalidateAuthCache } from './auth-cache.js';

/**
 * يُبطل كل جلسات المستخدم: رموز التحديث، وتوكنات الوصول القائمة أيضاً برفع permissions_version
 * (الوسيط يرفض أي توكن برقم أقدم). يُستعمل عند تغيير كلمة المرور أو استعادتها أو تعطيل الحساب.
 * Revokes refresh tokens and invalidates live access tokens; returns the new version.
 */
export const revokeAllSessions = async (ctx: Ctx, userId: string): Promise<number> => {
  await ctx.trx
    .updateTable('refreshTokens')
    .set({ revokedAt: new Date() })
    .where('userId', '=', userId)
    .where('revokedAt', 'is', null)
    .execute();
  const row = await ctx.trx
    .updateTable('users')
    .set({ permissionsVersion: sql`permissions_version + 1` })
    .where('id', '=', userId)
    .returning('permissionsVersion')
    .executeTakeFirst();
  invalidateAuthCache(userId);
  return row?.permissionsVersion ?? 0;
};
