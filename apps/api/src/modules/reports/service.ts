import { sql, type RawBuilder } from 'kysely';
import {
  FINAL_STATUSES,
  FUNNEL_STAGES,
  OFFER_REACHED_STATUSES,
  type ApplicationStatus,
  type InquirySource,
  type InquiryStatus,
  type ReportDashboard,
  type ReportQuery,
} from '@afaq/shared';
import type { Ctx } from '../../db/context.js';

/**
 * المؤشرات تُحسب في القاعدة بتجميعات SQL، والفترة [from, to] أيام محلية بالمنطقة tz:
 * الحد الأدنى بداية يوم from والأعلى بداية اليوم التالي لـ to. كل القيم مُمرَّرة كمعاملات.
 * Metrics are SQL aggregates over local days [from, to] in tz; all values are bound parameters.
 */
const lo = (q: ReportQuery) => sql`((${q.from}::date)::timestamp at time zone ${q.tz})`;
const hi = (q: ReportQuery) => sql`((${q.to}::date + 1)::timestamp at time zone ${q.tz})`;
const inRange = (col: RawBuilder<unknown>, q: ReportQuery) =>
  sql`(${col} >= ${lo(q)} and ${col} < ${hi(q)})`;

const OFFERS = sql`${[...OFFER_REACHED_STATUSES]}::text[]`;
const CLOSED = sql`${['draft', ...FINAL_STATUSES]}::text[]`;
/** أول مرة بلغ فيها كل طلب حالة من القائمة */
const firstReached = (statuses: RawBuilder<unknown>) => sql`(
  select application_id, min(created_at) as at from application_events
   where to_status = any(${statuses}) group by application_id)`;

const n = (v: unknown): number => Number(v ?? 0);

/** يحوّل نتيجة الاستعلام الخام إلى صفوف (المفاتيح بلا شرطات سفلية فلا يغيّرها CamelCasePlugin) */
const rows = async <T>(ctx: Ctx, q: RawBuilder<T>): Promise<T[]> => (await q.execute(ctx.trx)).rows;

/** دفعة الطلبات المقدَّمة في الفترة (أساس القمع والتوزيعات) */
const cohort = (q: ReportQuery) =>
  sql`(select * from applications a where ${inRange(sql`a.submitted_at`, q)})`;

export const buildDashboard = async (ctx: Ctx, q: ReportQuery): Promise<ReportDashboard> => {
  const [k] = await rows(
    ctx,
    sql<Record<string, string>>`select
      (select count(*) from applications a where ${inRange(sql`a.submitted_at`, q)}) as submitted,
      (select count(*) from ${firstReached(OFFERS)} f where ${inRange(sql`f.at`, q)}) as offers,
      (select count(*) from ${firstReached(sql`array['visa_granted']`)} f
        where ${inRange(sql`f.at`, q)}) as visas,
      (select count(*) from ${firstReached(sql`array['enrolled']`)} f
        where ${inRange(sql`f.at`, q)}) as enrolled,
      (select count(*) from users u
        where u.kind = 'student' and ${inRange(sql`u.created_at`, q)}) as students,
      (select count(*) from inquiries i where ${inRange(sql`i.created_at`, q)}) as inquiries,
      (select count(*) from inquiries i
        where i.status = 'converted' and ${inRange(sql`i.created_at`, q)}) as converted,
      (select count(*) from meetings m
        where m.status = 'completed' and ${inRange(sql`m.starts_at`, q)}) as completed,
      (select count(*) from meetings m
        where m.status = 'no_show' and ${inRange(sql`m.starts_at`, q)}) as noshow,
      (select count(*) from applications a where a.status <> all(${CLOSED})) as open,
      (select count(*) from applications a
        where a.status <> all(${CLOSED}) and a.counselor_id is null) as unassigned,
      (select count(*) from application_post_offer p join applications a on a.id = p.application_id
        where p.deposit_paid_on is null and a.status <> all(${CLOSED})
          and p.deposit_due_on between (now() at time zone ${q.tz})::date
                                   and (now() at time zone ${q.tz})::date + 14) as deposits`,
  );

  const funnelRow = (
    await rows(
      ctx,
      sql<Record<string, string>>`select count(*) as submitted,
        count(*) filter (where a.status = any(${OFFERS}) or exists (select 1 from application_events e
          where e.application_id = a.id and e.to_status = any(${OFFERS}))) as offer,
        count(*) filter (where a.status = 'visa_granted' or exists (select 1 from application_events e
          where e.application_id = a.id and e.to_status = 'visa_granted')) as visa,
        count(*) filter (where a.status = 'enrolled') as enrolled
      from ${cohort(q)} a`,
    )
  )[0]!;
  const funnelValues: Record<(typeof FUNNEL_STAGES)[number], number> = {
    submitted: n(funnelRow['submitted']),
    offer: n(funnelRow['offer']),
    visa_granted: n(funnelRow['visa']),
    enrolled: n(funnelRow['enrolled']),
  };

  const byStatus = await rows(
    ctx,
    sql<{ status: ApplicationStatus; count: string }>`select a.status, count(*) as count
      from ${cohort(q)} a group by a.status order by count desc, a.status`,
  );

  const monthly = await rows(
    ctx,
    sql<{ month: string; submitted: string; offers: string; inquiries: string }>`
    with months as (
      select to_char(m, 'YYYY-MM') as month from generate_series(
        date_trunc('month', ${q.from}::date), date_trunc('month', ${q.to}::date), interval '1 month') m)
    select months.month,
      (select count(*) from applications a where ${inRange(sql`a.submitted_at`, q)}
        and to_char(a.submitted_at at time zone ${q.tz}, 'YYYY-MM') = months.month) as submitted,
      (select count(*) from ${firstReached(OFFERS)} f where ${inRange(sql`f.at`, q)}
        and to_char(f.at at time zone ${q.tz}, 'YYYY-MM') = months.month) as offers,
      (select count(*) from inquiries i where ${inRange(sql`i.created_at`, q)}
        and to_char(i.created_at at time zone ${q.tz}, 'YYYY-MM') = months.month) as inquiries
    from months order by months.month`,
  );

  const byCountry = await rows(
    ctx,
    sql<{ code: string; count: string }>`select a.country_code as code, count(*) as count
      from ${cohort(q)} a group by a.country_code order by count desc, code`,
  );

  const topUniversities = await rows(
    ctx,
    sql<{ namear: string; nameen: string; count: string; offers: string }>`
    select a.university_name_ar as namear, a.university_name_en as nameen, count(*) as count,
      count(*) filter (where a.status = any(${OFFERS}) or exists (select 1 from application_events e
        where e.application_id = a.id and e.to_status = any(${OFFERS}))) as offers
    from ${cohort(q)} a group by 1, 2 order by count desc, nameen limit 10`,
  );

  const byCounselor = await rows(
    ctx,
    sql<{
      id: string | null;
      name: string | null;
      open: string;
      submitted: string;
      offers: string;
    }>`
    select a.counselor_id as id, u.full_name as name,
      count(*) filter (where a.status <> all(${CLOSED})) as open,
      count(*) filter (where ${inRange(sql`a.submitted_at`, q)}) as submitted,
      count(*) filter (where ${inRange(sql`a.submitted_at`, q)} and (a.status = any(${OFFERS})
        or exists (select 1 from application_events e
          where e.application_id = a.id and e.to_status = any(${OFFERS})))) as offers
    from applications a left join users u on u.id = a.counselor_id
    where a.status <> 'draft' and (a.status <> all(${CLOSED}) or ${inRange(sql`a.submitted_at`, q)})
    group by a.counselor_id, u.full_name
    order by open desc, submitted desc, name nulls last`,
  );

  const inquiriesBySource = await rows(
    ctx,
    sql<{ source: InquirySource; count: string }>`select i.source, count(*) as count
      from inquiries i where ${inRange(sql`i.created_at`, q)} group by i.source order by count desc`,
  );
  const inquiriesByStatus = await rows(
    ctx,
    sql<{ status: InquiryStatus; count: string }>`select i.status, count(*) as count
      from inquiries i where ${inRange(sql`i.created_at`, q)} group by i.status order by count desc`,
  );

  return {
    range: { from: q.from, to: q.to, tz: q.tz },
    kpis: {
      submitted: n(k?.['submitted']),
      offers: n(k?.['offers']),
      visaGranted: n(k?.['visas']),
      enrolled: n(k?.['enrolled']),
      newStudents: n(k?.['students']),
      newInquiries: n(k?.['inquiries']),
      convertedInquiries: n(k?.['converted']),
      meetingsCompleted: n(k?.['completed']),
      meetingsNoShow: n(k?.['noshow']),
      openApplications: n(k?.['open']),
      unassignedApplications: n(k?.['unassigned']),
      depositsDueSoon: n(k?.['deposits']),
    },
    funnel: FUNNEL_STAGES.map((stage) => ({ stage, count: funnelValues[stage] })),
    byStatus: byStatus.map((r) => ({ status: r.status, count: n(r.count) })),
    monthly: monthly.map((r) => ({
      month: r.month,
      submitted: n(r.submitted),
      offers: n(r.offers),
      inquiries: n(r.inquiries),
    })),
    byCountry: byCountry.map((r) => ({ code: r.code, count: n(r.count) })),
    topUniversities: topUniversities.map((r) => ({
      nameAr: r.namear,
      nameEn: r.nameen,
      count: n(r.count),
      offers: n(r.offers),
    })),
    byCounselor: byCounselor.map((r) => ({
      counselorId: r.id,
      name: r.name,
      open: n(r.open),
      submitted: n(r.submitted),
      offers: n(r.offers),
    })),
    inquiriesBySource: inquiriesBySource.map((r) => ({ source: r.source, count: n(r.count) })),
    inquiriesByStatus: inquiriesByStatus.map((r) => ({ status: r.status, count: n(r.count) })),
  };
};

// ───────────── صفوف التصدير ─────────────

export type ApplicationExportRow = {
  reference: string;
  status: ApplicationStatus;
  student: string;
  email: string;
  nationality: string | null;
  program: string;
  level: string;
  university: string;
  country: string;
  intake: string;
  counselor: string | null;
  submitted: string;
  offered: string | null;
  updated: string;
};

export type InquiryExportRow = {
  reference: string;
  created: string;
  status: InquiryStatus;
  source: InquirySource;
  name: string;
  email: string;
  residence: string | null;
  destination: string | null;
  level: string | null;
  assignee: string | null;
  student: boolean;
};

const localTime = (col: RawBuilder<unknown>, q: ReportQuery) =>
  sql`to_char(${col} at time zone ${q.tz}, 'YYYY-MM-DD HH24:MI')`;

export const countApplicationRows = async (ctx: Ctx, q: ReportQuery): Promise<number> =>
  n(
    (
      await rows(
        ctx,
        sql<{ count: string }>`select count(*) as count from applications a
          where ${inRange(sql`a.submitted_at`, q)}`,
      )
    )[0]?.count,
  );

export const applicationRows = (ctx: Ctx, q: ReportQuery, lang: 'ar' | 'en') =>
  rows(
    ctx,
    sql<ApplicationExportRow>`select a.reference, a.status,
      s.full_name as student, s.email::text as email, p.nationality,
      ${lang === 'ar' ? sql`a.program_name_ar` : sql`a.program_name_en`} as program,
      a.program_level as level,
      ${lang === 'ar' ? sql`a.university_name_ar` : sql`a.university_name_en`} as university,
      a.country_code as country,
      a.intake_year || '-' || lpad(a.intake_month::text, 2, '0') as intake,
      c.full_name as counselor,
      ${localTime(sql`a.submitted_at`, q)} as submitted,
      ${localTime(sql`f.at`, q)} as offered,
      ${localTime(sql`a.updated_at`, q)} as updated
    from applications a
    join users s on s.id = a.student_id
    left join student_profiles p on p.user_id = a.student_id
    left join users c on c.id = a.counselor_id
    left join ${firstReached(OFFERS)} f on f.application_id = a.id
    where ${inRange(sql`a.submitted_at`, q)}
    order by a.submitted_at, a.reference`,
  );

export const countInquiryRows = async (ctx: Ctx, q: ReportQuery): Promise<number> =>
  n(
    (
      await rows(
        ctx,
        sql<{ count: string }>`select count(*) as count from inquiries i
          where ${inRange(sql`i.created_at`, q)}`,
      )
    )[0]?.count,
  );

export const inquiryRows = (ctx: Ctx, q: ReportQuery) =>
  rows(
    ctx,
    sql<InquiryExportRow>`select i.reference, ${localTime(sql`i.created_at`, q)} as created,
      i.status, i.source, i.full_name as name, i.email::text as email,
      i.residence_country as residence, i.destination, i.study_level as level,
      u.full_name as assignee, (i.student_id is not null) as student
    from inquiries i left join users u on u.id = i.assigned_to
    where ${inRange(sql`i.created_at`, q)}
    order by i.created_at, i.reference`,
  );
