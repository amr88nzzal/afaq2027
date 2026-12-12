import { sql, type Transaction } from 'kysely';
import type { Database, Db } from './index.js';

export type Trx = Transaction<Database>;

/**
 * نوع الفاعل: system لمسارات الدخول والمهام الداخلية فقط،
 * وanonymous للزائر في المسارات العامة (يرى المنشور فقط عبر RLS)
 */
export type ActorKind = 'staff' | 'student' | 'system' | 'anonymous';

export type Actor = {
  kind: ActorKind;
  userId?: string | null;
  requestId?: string;
  ip?: string;
};

export type Ctx = { trx: Trx; actor: Actor };

/**
 * ينفّذ العمل داخل معاملة تضبط سياق RLS (app.user_id / app.kind / app.request_id)
 * لمدة المعاملة فقط، فلا يتسرّب بين طلبات المجمّع.
 * Runs fn in a transaction with the RLS context set for that transaction only.
 */
export const withActor = <T>(db: Db, actor: Actor, fn: (ctx: Ctx) => Promise<T>): Promise<T> =>
  db.transaction().execute(async (trx) => {
    await sql`select set_config('app.user_id', ${actor.userId ?? ''}, true),
                     set_config('app.kind', ${actor.kind}, true),
                     set_config('app.request_id', ${actor.requestId ?? ''}, true)`.execute(trx);
    return fn({ trx, actor });
  });

/** حدث تدقيق صريح (دخول، فشل، قفل...) باسم الفاعل الحالي */
export const audit = async (
  ctx: Ctx,
  event: {
    action: string;
    entity: string;
    entityId?: string | null;
    actorId?: string | null;
    after?: unknown;
  },
): Promise<void> => {
  await ctx.trx
    .insertInto('auditLogs')
    .values({
      actorId: event.actorId ?? ctx.actor.userId ?? null,
      actorKind: ctx.actor.kind,
      action: event.action,
      entity: event.entity,
      entityId: event.entityId ?? null,
      before: null,
      after: event.after === undefined ? null : JSON.stringify(event.after),
      ip: ctx.actor.ip ?? null,
      requestId: ctx.actor.requestId ?? null,
    })
    .execute();
};
