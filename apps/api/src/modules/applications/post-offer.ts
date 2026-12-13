import { sql } from 'kysely';
import {
  DEPOSIT_REMINDER_DAYS,
  isPostOfferStatus,
  type ApplicationStatus,
  type DepositCurrency,
  type PostOffer,
  type PostOfferInput,
} from '@afaq/shared';
import { withActor, type Ctx } from '../../db/context.js';
import type { Db } from '../../db/index.js';
import { AppError } from '../../shared/errors.js';
import { enqueueNotification } from '../notifications/outbox.js';

/**
 * ما بعد القبول (المرحلة 5ج): تفاصيل العربون وCAS/CoE والتأشيرة لكل طلب،
 * وختم التواريخ تلقائياً عند تغيّر الحالة، وتذكير موعد العربون.
 * Post-offer details per application, automatic date stamps on status change,
 * and the deposit-due reminder.
 */

const iso = (d: Date | string) => new Date(d).toISOString();

export const getPostOffer = async (ctx: Ctx, applicationId: string): Promise<PostOffer | null> => {
  // RLS يحصر الطالب في تفاصيل طلباته
  const r = await ctx.trx
    .selectFrom('applicationPostOffer')
    .selectAll()
    .where('applicationId', '=', applicationId)
    .executeTakeFirst();
  if (!r) return null;
  return {
    depositAmount: r.depositAmount == null ? null : Number(r.depositAmount),
    depositCurrency: r.depositCurrency as DepositCurrency | null,
    depositDueOn: r.depositDueOn,
    depositPaidOn: r.depositPaidOn,
    casNumber: r.casNumber,
    casIssuedOn: r.casIssuedOn,
    visaReference: r.visaReference,
    visaAppliedOn: r.visaAppliedOn,
    visaBiometricsOn: r.visaBiometricsOn,
    visaDecisionOn: r.visaDecisionOn,
    updatedAt: iso(r.updatedAt),
  };
};

/** حفظ التفاصيل كاملة (PUT) بيد الموظف، في مراحل العرض فما بعد فقط */
export const savePostOffer = async (
  ctx: Ctx,
  applicationId: string,
  input: PostOfferInput,
): Promise<PostOffer> => {
  const app = await ctx.trx
    .selectFrom('applications')
    .select(['id', 'status'])
    .where('id', '=', applicationId)
    .forUpdate()
    .executeTakeFirst();
  if (!app) throw new AppError('NOT_FOUND', 404, 'العنصر غير موجود');
  if (!isPostOfferStatus(app.status as ApplicationStatus)) {
    throw new AppError('NOT_POST_OFFER', 409, 'تفاصيل ما بعد القبول متاحة بعد عرض الجامعة فقط');
  }
  const values = {
    depositAmount: input.depositAmount ?? null,
    depositCurrency: input.depositCurrency ?? null,
    depositDueOn: input.depositDueOn ?? null,
    depositPaidOn: input.depositPaidOn ?? null,
    casNumber: input.casNumber ?? null,
    casIssuedOn: input.casIssuedOn ?? null,
    visaReference: input.visaReference ?? null,
    visaAppliedOn: input.visaAppliedOn ?? null,
    visaBiometricsOn: input.visaBiometricsOn ?? null,
    visaDecisionOn: input.visaDecisionOn ?? null,
    updatedBy: ctx.actor.userId ?? null,
  };
  await ctx.trx
    .insertInto('applicationPostOffer')
    .values({ applicationId, ...values })
    .onConflict((oc) =>
      oc.column('applicationId').doUpdateSet({
        ...values,
        // موعد جديد = تذكير جديد
        depositReminderAt: sql`case when application_post_offer.deposit_due_on
          is distinct from excluded.deposit_due_on then null
          else application_post_offer.deposit_reminder_at end`,
        updatedAt: sql`now()`,
      }),
    )
    .execute();
  await ctx.trx
    .updateTable('applications')
    .set({ updatedAt: sql`now()` })
    .where('id', '=', applicationId)
    .execute();
  return (await getPostOffer(ctx, applicationId))!;
};

/**
 * يختم تاريخ اليوم في الحقل المقابل للحالة الجديدة إن كان فارغاً
 * (العربون مدفوع ← تاريخ الدفع، CAS/CoE ← تاريخ الإصدار، ...). إعادة تقديم التأشيرة
 * بعد رفضها تبدأ بتاريخ تقديم جديد وتمسح تاريخ القرار السابق.
 */
export const stampPostOffer = async (
  ctx: Ctx,
  applicationId: string,
  from: ApplicationStatus,
  to: ApplicationStatus,
): Promise<void> => {
  const today = sql<string>`current_date`;
  const keep = (col: string) =>
    sql<string>`coalesce(application_post_offer.${sql.ref(col)}, current_date)`;
  let insert: Record<string, unknown>;
  let update: Record<string, unknown>;
  switch (to) {
    case 'deposit_paid':
      insert = { depositPaidOn: today };
      update = { depositPaidOn: keep('deposit_paid_on') };
      break;
    case 'cas_issued':
      // CAS/CoE جديد بعد رفض التأشيرة يأخذ تاريخ اليوم
      insert = { casIssuedOn: today };
      update = { casIssuedOn: from === 'visa_refused' ? today : keep('cas_issued_on') };
      break;
    case 'visa_in_progress':
      insert = { visaAppliedOn: today };
      update =
        from === 'visa_refused'
          ? { visaAppliedOn: today, visaDecisionOn: null, visaBiometricsOn: null }
          : { visaAppliedOn: keep('visa_applied_on') };
      break;
    case 'visa_granted':
    case 'visa_refused':
      insert = { visaDecisionOn: today };
      update = { visaDecisionOn: keep('visa_decision_on') };
      break;
    default:
      return;
  }
  await ctx.trx
    .insertInto('applicationPostOffer')
    .values({ applicationId, updatedBy: ctx.actor.userId ?? null, ...insert })
    .onConflict((oc) =>
      oc.column('applicationId').doUpdateSet({
        ...update,
        updatedBy: ctx.actor.userId ?? null,
        updatedAt: sql`now()`,
      }),
    )
    .execute();
};

/**
 * تذكير موعد العربون قبل DEPOSIT_REMINDER_DAYS أيام (وفي يوم الموعد إن حُدد متأخراً)،
 * للطالب والمستشار المسند، ما دام العربون غير مدفوع والطلب في مرحلة العرض.
 * الحجز ذرّي (UPDATE ... RETURNING) فلا يتكرر التذكير.
 */
export const enqueueDepositReminders = async (db: Db): Promise<number> =>
  withActor(db, { kind: 'system' }, async (ctx) => {
    const due = await sql<{
      applicationId: string;
      depositDueOn: string;
      depositAmount: string | null;
      depositCurrency: string | null;
      reference: string;
      studentId: string;
      counselorId: string | null;
      studentName: string;
    }>`
      update application_post_offer p set deposit_reminder_at = now()
        from applications a join users s on s.id = a.student_id
       where a.id = p.application_id
         and a.status in ('conditional_offer', 'unconditional_offer')
         and p.deposit_paid_on is null and p.deposit_reminder_at is null
         and p.deposit_due_on between current_date
                              and current_date + ${DEPOSIT_REMINDER_DAYS}::int
      returning p.application_id as "applicationId", p.deposit_due_on::text as "depositDueOn",
                p.deposit_amount::text as "depositAmount", p.deposit_currency as "depositCurrency",
                a.reference, a.student_id as "studentId", a.counselor_id as "counselorId",
                s.full_name as "studentName"`.execute(ctx.trx);
    for (const r of due.rows) {
      const payload = {
        reference: r.reference,
        dueOn: r.depositDueOn,
        amount: r.depositAmount,
        currency: r.depositCurrency?.trim() ?? null,
      };
      await enqueueNotification(ctx, r.studentId, 'deposit_reminder', {
        ...payload,
        path: `/portal/applications/${r.applicationId}`,
      });
      if (r.counselorId) {
        await enqueueNotification(ctx, r.counselorId, 'deposit_reminder_staff', {
          ...payload,
          studentName: r.studentName,
          path: `/admin/applications/${r.applicationId}`,
        });
      }
    }
    return due.rows.length;
  });
