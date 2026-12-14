import { createHmac, timingSafeEqual } from 'node:crypto';
import { sql } from 'kysely';
import {
  conversionSettingsSchema,
  FOLLOW_UP_MAX_AGE_DAYS,
  FOLLOW_UP_MIN_GAP_HOURS,
  FOLLOW_UP_STEPS_DAYS,
  type FollowUpKind,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Ctx } from '../../db/context.js';
import { enqueueNotification } from '../notifications/outbox.js';

/**
 * المتابعة التلقائية لمن بدأ ولم يكمل (docs/security/conversion.md):
 *   - no_application: طالب أكّد بريده ودخل، ولم يبدأ أي طلب ولم يحجز استشارة.
 *   - draft_application: طلب مسودة لم يُقدَّم (من آخر تعديل عليه).
 * خطوتان لكل نوع (بعد يومين ثم بعد أسبوع)، ورسالة واحدة على الأكثر كل 48 ساعة للشخص،
 * ولا شيء لمن أوقفها أو عُطّل حسابه أو طلب حذف بياناته، ولا لحساب أو مسودة أقدم من 30 يوماً.
 */

const system = { kind: 'system' as const };
const TOKEN_CONTEXT = 'afaq:follow-ups:unsubscribe:';
/** أدنى فاصل بين خطوتين من النوع نفسه */
const STEP_GAP_DAYS = 3;

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const mac = (secret: string, userId: string) =>
  createHmac('sha256', secret)
    .update(TOKEN_CONTEXT + userId)
    .digest()
    .subarray(0, 18);

/**
 * رمز إيقاف المتابعة: معرّف المستخدم + توقيع HMAC بسر الخادم. لا ينتهي (روابط البريد القديمة
 * تبقى صالحة)، ولا يفعل شيئاً إلا الإيقاف، فلا يحتاج تخزيناً.
 */
export const makeUnsubscribeToken = (secret: string, userId: string): string =>
  `${b64(userId)}.${b64(mac(secret, userId))}`;

export const readUnsubscribeToken = (secret: string, token: string): string | null => {
  const [id, sig] = token.split('.');
  if (!id || !sig || token.split('.').length !== 2) return null;
  const userId = Buffer.from(id, 'base64url').toString('utf8');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return null;
  const given = Buffer.from(sig, 'base64url');
  const expected = mac(secret, userId);
  return given.length === expected.length && timingSafeEqual(given, expected) ? userId : null;
};

/** يوقف رسائل المتابعة لصاحب الرمز (مرة واحدة؛ التكرار لا يغيّر وقت الإيقاف) */
export const unsubscribeByToken = async (
  db: Db,
  secret: string,
  token: string,
): Promise<boolean> => {
  const userId = readUnsubscribeToken(secret, token);
  if (!userId) return false;
  await withActor(db, { kind: 'system', userId }, ({ trx }) =>
    trx
      .updateTable('users')
      .set({ followUpsOptOutAt: sql`coalesce(follow_ups_opt_out_at, now())` })
      .where('id', '=', userId)
      .where('kind', '=', 'student')
      .execute(),
  );
  return true;
};

export const followUpsEnabledFor = async (ctx: Ctx, userId: string): Promise<boolean> => {
  const row = await ctx.trx
    .selectFrom('users')
    .select('followUpsOptOutAt')
    .where('id', '=', userId)
    .executeTakeFirstOrThrow();
  return row.followUpsOptOutAt === null;
};

export const setFollowUpsEnabled = async (ctx: Ctx, userId: string, enabled: boolean) => {
  await ctx.trx
    .updateTable('users')
    .set({ followUpsOptOutAt: enabled ? null : sql`coalesce(follow_ups_opt_out_at, now())` })
    .where('id', '=', userId)
    .execute();
};

type Candidate = {
  userId: string;
  kind: FollowUpKind;
  refId: string | null;
  step: number;
  reference?: string;
  programAr?: string;
  programEn?: string;
};

/** شروط الطالب المؤهل للمتابعة (u = users) */
const eligibleStudent = sql`
  u.kind = 'student' and u.status = 'active'
  and u.erased_at is null and u.erasure_requested_at is null
  and u.follow_ups_opt_out_at is null
  and u.email_verified_at is not null and u.last_login_at is not null
  and not exists (select 1 from follow_ups r where r.user_id = u.id
                   and r.sent_at > now() - make_interval(hours => ${FOLLOW_UP_MIN_GAP_HOURS}))`;

/** موعد الخطوة التالية: الخطوة الأولى بعد يومين من البداية، والثانية بعد أسبوع */
const dueAfter = (started: ReturnType<typeof sql>, sent: ReturnType<typeof sql>) => sql`
  ${sent} < ${FOLLOW_UP_STEPS_DAYS.length}
  and ${started} + make_interval(days => (${sql.val([...FOLLOW_UP_STEPS_DAYS])}::int[])[${sent} + 1])
      <= now()`;

const findCandidates = async (ctx: Ctx): Promise<Candidate[]> => {
  const drafts = await sql<{
    userId: string;
    refId: string;
    sent: number;
    reference: string;
    programAr: string;
    programEn: string;
  }>`
    select * from (
      select a.student_id as "userId", a.id as "refId", a.reference,
             a.program_name_ar as "programAr", a.program_name_en as "programEn", a.updated_at,
             (select count(*)::int from follow_ups f
               where f.user_id = a.student_id and f.kind = 'draft_application'
                 and f.ref_id = a.id) as sent,
             (select max(f.sent_at) from follow_ups f
               where f.user_id = a.student_id and f.kind = 'draft_application'
                 and f.ref_id = a.id) as last_at
        from applications a
        join users u on u.id = a.student_id
       where a.status = 'draft'
         and a.created_at > now() - make_interval(days => ${FOLLOW_UP_MAX_AGE_DAYS})
         and ${eligibleStudent}
    ) d
    where ${dueAfter(sql.ref('d.updated_at'), sql.ref('d.sent'))}
      and (d.last_at is null or d.last_at <= now() - make_interval(days => ${STEP_GAP_DAYS}))
    order by d.updated_at`.execute(ctx.trx);

  const idle = await sql<{ userId: string; sent: number }>`
    select * from (
      select u.id as "userId", u.created_at,
             (select count(*)::int from follow_ups f
               where f.user_id = u.id and f.kind = 'no_application') as sent,
             (select max(f.sent_at) from follow_ups f
               where f.user_id = u.id and f.kind = 'no_application') as last_at
        from users u
       where u.created_at > now() - make_interval(days => ${FOLLOW_UP_MAX_AGE_DAYS})
         and ${eligibleStudent}
         and not exists (select 1 from applications a where a.student_id = u.id)
         and not exists (select 1 from meetings m where m.student_id = u.id)
    ) i
    where ${dueAfter(sql.ref('i.created_at'), sql.ref('i.sent'))}
      and (i.last_at is null or i.last_at <= now() - make_interval(days => ${STEP_GAP_DAYS}))
    order by i.created_at`.execute(ctx.trx);

  return [
    ...drafts.rows.map((r) => ({
      userId: r.userId,
      kind: 'draft_application' as const,
      refId: r.refId,
      step: r.sent + 1,
      reference: r.reference,
      programAr: r.programAr,
      programEn: r.programEn,
    })),
    ...idle.rows.map((r) => ({
      userId: r.userId,
      kind: 'no_application' as const,
      refId: null,
      step: r.sent + 1,
    })),
  ];
};

/**
 * فحص دوري (كل ساعة): يدرج رسائل المتابعة المستحقة في طابور الإشعارات (بريد + تيليجرام إن رُبط).
 * يعيد عدد ما أُدرج. آمن للتكرار: كل خطوة مسجّلة بقيد فريد.
 */
export const enqueueFollowUps = async (db: Db, secret: string): Promise<number> =>
  withActor(db, system, async (ctx) => {
    const settings = await ctx.trx
      .selectFrom('siteSettings')
      .select('value')
      .where('key', '=', 'conversion')
      .executeTakeFirst();
    const parsed = conversionSettingsSchema.safeParse(settings?.value ?? {});
    if (parsed.success && parsed.data.followUps === false) return 0;

    const seen = new Set<string>();
    let queued = 0;
    for (const c of await findCandidates(ctx)) {
      // رسالة واحدة للشخص في كل دورة (المسودة أولاً لأنها أقرب للتحويل)
      if (seen.has(c.userId)) continue;
      seen.add(c.userId);
      const inserted = await ctx.trx
        .insertInto('followUps')
        .values({ userId: c.userId, kind: c.kind, refId: c.refId, step: c.step })
        .onConflict((oc) => oc.constraint('follow_ups_once').doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!inserted) continue;
      const unsubscribeToken = makeUnsubscribeToken(secret, c.userId);
      if (c.kind === 'draft_application') {
        await enqueueNotification(ctx, c.userId, 'follow_up_draft', {
          step: c.step,
          reference: c.reference,
          programAr: c.programAr,
          programEn: c.programEn,
          path: `/portal/applications/${c.refId}`,
          unsubscribeToken,
        });
      } else {
        await enqueueNotification(ctx, c.userId, 'follow_up_no_application', {
          step: c.step,
          unsubscribeToken,
        });
      }
      queued++;
    }
    return queued;
  });
