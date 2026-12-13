import { createHmac, timingSafeEqual } from 'node:crypto';
import { sql } from 'kysely';
import {
  OPEN_INQUIRY_STATUSES,
  type AdminInquiriesQuery,
  type InquiryCloseReason,
  type InquiryDetail,
  type InquiryRow,
  type InquirySource,
  type InquiryStatus,
  type InquiryUpdate,
  type ProgramLevel,
  type PublicInquiryInput,
  type PublicInquiryResult,
  type StaffInquiryInput,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { inviteStudent } from '../identity/accounts.service.js';
import { enqueueEmail, enqueueNotification } from '../notifications/outbox.js';
import { bookSlot, listMeetings, notifyMeeting } from './meetings.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'العنصر غير موجود');
const iso = (d: Date | string | null): string | null => (d ? new Date(d).toISOString() : null);
const escapeLike = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// ───────────── رمز النموذج (ضد الروبوتات) ─────────────

/** أقل زمن بين فتح النموذج وإرساله، وأطول عمر للرمز */
export const FORM_MIN_MS = 3_000;
export const FORM_MAX_MS = 2 * 3_600_000;
/** حد الاستفسارات للبريد الواحد في 24 ساعة (يمنع إغراق بريد شخص آخر) */
export const MAX_INQUIRIES_PER_EMAIL_DAY = 3;

const sign = (secret: string, ts: string) =>
  createHmac('sha256', secret).update(`inquiry-form:${ts}`).digest('base64url');

export const issueFormToken = (secret: string, now = Date.now()): string =>
  `${now}.${sign(secret, String(now))}`;

export const checkFormToken = (secret: string, token: string, now = Date.now()): boolean => {
  const [ts, sig] = token.split('.');
  if (!ts || !sig || !/^\d{10,16}$/.test(ts)) return false;
  const expected = Buffer.from(sign(secret, ts));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  const age = now - Number(ts);
  return age >= FORM_MIN_MS && age <= FORM_MAX_MS;
};

// ───────────── القراءة ─────────────

const selectInquiries = (ctx: Ctx) =>
  ctx.trx
    .selectFrom('inquiries as i')
    .leftJoin('users as a', 'a.id', 'i.assignedTo')
    .select([
      'i.id',
      'i.reference',
      'i.fullName',
      'i.email',
      'i.phone',
      'i.residenceCountry',
      'i.destination',
      'i.studyLevel',
      'i.source',
      'i.status',
      'i.closeReason',
      'i.assignedTo',
      'a.fullName as assignedName',
      'i.studentId',
      sql<Date | null>`(select min(m.starts_at) from meetings m
                         where m.inquiry_id = i.id and m.status = 'scheduled'
                           and m.ends_at >= now())`.as('nextMeetingAt'),
      'i.createdAt',
      'i.updatedAt',
    ]);

type InquiryDb = {
  id: string;
  reference: string;
  fullName: string;
  email: string;
  phone: string | null;
  residenceCountry: string | null;
  destination: string | null;
  studyLevel: string | null;
  source: InquirySource;
  status: string;
  closeReason: string | null;
  assignedTo: string | null;
  assignedName: string | null;
  studentId: string | null;
  nextMeetingAt: Date | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

const toRow = (r: InquiryDb): InquiryRow => ({
  id: r.id,
  reference: r.reference,
  fullName: r.fullName,
  email: r.email,
  phone: r.phone,
  residenceCountry: r.residenceCountry,
  destination: r.destination,
  studyLevel: r.studyLevel as ProgramLevel | null,
  source: r.source,
  status: r.status as InquiryStatus,
  closeReason: r.closeReason as InquiryCloseReason | null,
  assignedTo: r.assignedTo,
  assignedName: r.assignedName,
  studentId: r.studentId,
  nextMeetingAt: iso(r.nextMeetingAt),
  createdAt: iso(r.createdAt)!,
  updatedAt: iso(r.updatedAt)!,
});

export const listInquiries = async (
  ctx: Ctx,
  q: AdminInquiriesQuery,
): Promise<{
  rows: InquiryRow[];
  total: number;
  counts: Partial<Record<InquiryStatus, number>>;
}> => {
  let base = selectInquiries(ctx);
  if (q.search) {
    const like = escapeLike(q.search);
    base = base.where((eb) =>
      eb.or([
        eb('i.fullName', 'ilike', like),
        eb('i.email', 'ilike', like),
        eb('i.phone', 'ilike', like),
        eb('i.reference', 'ilike', like),
      ]),
    );
  }
  if (q.assigned === 'me') base = base.where('i.assignedTo', '=', ctx.actor.userId ?? '');
  if (q.assigned === 'none') base = base.where('i.assignedTo', 'is', null);
  // الأعداد لكل حالة بعد البحث والإسناد وقبل تبويب الحالة
  const countRows = await base
    .clearSelect()
    .select(['i.status', (eb) => eb.fn.countAll<string>().as('n')])
    .groupBy('i.status')
    .execute();
  const counts = Object.fromEntries(countRows.map((r) => [r.status, Number(r.n)]));
  if (q.status) base = base.where('i.status', '=', q.status);
  const total = q.status
    ? (counts[q.status] ?? 0)
    : Object.values(counts).reduce((s, n) => s + n, 0);
  const rows = await base
    .orderBy('i.updatedAt', 'desc')
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .execute();
  return { rows: (rows as InquiryDb[]).map(toRow), total, counts };
};

export const getInquiry = async (ctx: Ctx, id: string): Promise<InquiryDetail> => {
  const row = await selectInquiries(ctx)
    .select(['i.message', 'i.locale', 'i.timezone'])
    .where('i.id', '=', id)
    .executeTakeFirst();
  if (!row) throw notFound();
  const notes = await ctx.trx
    .selectFrom('inquiryNotes')
    .select(['id', 'authorId', 'authorName', 'body', 'createdAt'])
    .where('inquiryId', '=', id)
    .orderBy('createdAt')
    .execute();
  const meetings = await listMeetings(ctx, {
    inquiryId: id,
    scope: 'upcoming',
    counselor: 'all',
    page: 1,
    pageSize: 50,
  });
  const past = await listMeetings(ctx, {
    inquiryId: id,
    scope: 'past',
    counselor: 'all',
    page: 1,
    pageSize: 50,
  });
  const existing = row.studentId
    ? null
    : await ctx.trx
        .selectFrom('users')
        .select('id')
        .where('email', '=', row.email)
        .where('kind', '=', 'student')
        .executeTakeFirst();
  return {
    ...toRow(row as InquiryDb),
    message: row.message,
    locale: row.locale,
    timezone: row.timezone,
    notes: notes.map((n) => ({ ...n, createdAt: iso(n.createdAt)! })),
    meetings: [...meetings.rows, ...past.rows],
    existingStudentId: existing?.id ?? null,
  };
};

// ───────────── الإشعارات ─────────────

/** الموظفون النشطون الذين يديرون الاستفسارات (صلاحية inquiries.manage أو مدير النظام) */
const inquiryManagers = async (ctx: Ctx): Promise<string[]> => {
  const rows = await ctx.trx
    .selectFrom('users as u')
    .select('u.id')
    .distinct()
    .innerJoin('userRoles as ur', 'ur.userId', 'u.id')
    .innerJoin('roles as r', 'r.id', 'ur.roleId')
    .leftJoin('rolePermissions as rp', 'rp.roleId', 'r.id')
    .where('u.kind', '=', 'staff')
    .where('u.status', '=', 'active')
    .where((eb) =>
      eb.or([
        eb.and([eb('r.key', '=', 'admin'), eb('r.isSystem', '=', true)]),
        eb('rp.permission', '=', 'inquiries.manage'),
      ]),
    )
    .execute();
  return rows.map((r) => r.id);
};

const notifyStaffOfInquiry = async (
  ctx: Ctx,
  inq: { id: string; reference: string; fullName: string; assignedTo: string | null },
): Promise<void> => {
  const recipients = inq.assignedTo ? [inq.assignedTo] : await inquiryManagers(ctx);
  for (const userId of recipients) {
    if (userId === ctx.actor.userId) continue;
    await enqueueNotification(ctx, userId, 'inquiry_new_staff', {
      reference: inq.reference,
      visitorName: inq.fullName,
      path: `/admin/inquiries/${inq.id}`,
    });
  }
};

// ───────────── النموذج العام ─────────────

/**
 * استفسار من زائر بلا حساب، مع حجز اختياري. يعمل بفاعل system بعد التحقق.
 * بريد مكرر له استفسار مفتوح: تُلحق رسالته ملاحظةً بدل استفسار جديد.
 */
export const submitPublicInquiry = async (
  db: Db,
  input: PublicInquiryInput,
  actor: { requestId?: string; ip?: string },
): Promise<PublicInquiryResult> =>
  withActor(db, { kind: 'system', ...actor }, async (ctx) => {
    const recent = await ctx.trx
      .selectFrom('inquiries')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('email', '=', input.email)
      .where('createdAt', '>', sql<Date>`now() - interval '24 hours'`)
      .executeTakeFirstOrThrow();
    const recentNotes = await ctx.trx
      .selectFrom('inquiryNotes as n')
      .innerJoin('inquiries as i', 'i.id', 'n.inquiryId')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('i.email', '=', input.email)
      .where('n.authorId', 'is', null)
      .where('n.createdAt', '>', sql<Date>`now() - interval '24 hours'`)
      .executeTakeFirstOrThrow();
    if (Number(recent.n) + Number(recentNotes.n) >= MAX_INQUIRIES_PER_EMAIL_DAY) {
      throw new AppError('RATE_LIMITED', 429, 'محاولات كثيرة، حاول بعد قليل');
    }

    const open = await ctx.trx
      .selectFrom('inquiries')
      .select(['id', 'reference', 'fullName', 'assignedTo', 'studentId'])
      .where('email', '=', input.email)
      .where('status', 'in', OPEN_INQUIRY_STATUSES)
      .where('createdAt', '>', sql<Date>`now() - interval '60 days'`)
      .orderBy('createdAt', 'desc')
      .executeTakeFirst();

    let inquiry: {
      id: string;
      reference: string;
      fullName: string;
      assignedTo: string | null;
      studentId: string | null;
    };
    const isNew = !open;
    if (open) {
      inquiry = open;
      if (input.message) {
        await ctx.trx
          .insertInto('inquiryNotes')
          .values({
            inquiryId: open.id,
            authorId: null,
            authorName: input.fullName,
            body: input.message,
          })
          .execute();
      }
      await ctx.trx
        .updateTable('inquiries')
        .set({ updatedAt: sql`now()`, timezone: input.timezone ?? null })
        .where('id', '=', open.id)
        .execute();
    } else {
      inquiry = await ctx.trx
        .insertInto('inquiries')
        .values({
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          residenceCountry: input.residenceCountry ?? null,
          destination: input.destination ?? null,
          studyLevel: input.studyLevel ?? null,
          message: input.message,
          source: input.slot ? 'booking' : 'contact_form',
          locale: input.locale,
          timezone: input.timezone ?? null,
          privacyAcceptedAt: new Date(),
        })
        .returning(['id', 'reference', 'fullName', 'assignedTo', 'studentId'])
        .executeTakeFirstOrThrow();
    }

    if (input.slot) {
      const m = await bookSlot(ctx, {
        startsAt: input.slot,
        inquiryId: inquiry.id,
        studentId: inquiry.studentId,
        bookedBy: 'visitor',
        attendeeTimezone: input.timezone,
        topic: null,
        preferredCounselorId: inquiry.assignedTo,
      });
      if (!inquiry.assignedTo) {
        await ctx.trx
          .updateTable('inquiries')
          .set({ assignedTo: m.counselorId })
          .where('id', '=', inquiry.id)
          .execute();
      }
      // الحاضر يستلم تأكيداً بملف ics، والمستشار إشعار الحجز
      await notifyMeeting(ctx, m, 'meeting_scheduled', { counselor: true });
      return {
        received: true,
        meeting: { startsAt: iso(m.startsAt)!, endsAt: iso(m.endsAt)! },
      };
    }

    if (isNew) {
      await enqueueEmail(ctx, { email: input.email, locale: input.locale }, 'inquiry_received', {
        reference: inquiry.reference,
      });
    }
    await notifyStaffOfInquiry(ctx, inquiry);
    return { received: true, meeting: null };
  });

// ───────────── إدارة الاستفسارات ─────────────

const staffName = async (ctx: Ctx): Promise<string> =>
  (
    await ctx.trx
      .selectFrom('users')
      .select('fullName')
      .where('id', '=', ctx.actor.userId ?? '')
      .executeTakeFirst()
  )?.fullName ?? '—';

/** استفسار يسجّله الموظف (مكالمة أو زيارة) ويُسند إليه */
export const createStaffInquiry = async (
  ctx: Ctx,
  input: StaffInquiryInput,
): Promise<{ id: string }> =>
  ctx.trx
    .insertInto('inquiries')
    .values({
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      residenceCountry: input.residenceCountry ?? null,
      destination: input.destination ?? null,
      studyLevel: input.studyLevel ?? null,
      message: input.message,
      source: 'staff',
      locale: input.locale,
      assignedTo: ctx.actor.userId ?? null,
      createdBy: ctx.actor.userId ?? null,
    })
    .returning('id')
    .executeTakeFirstOrThrow();

export const updateInquiry = async (ctx: Ctx, id: string, input: InquiryUpdate): Promise<void> => {
  const current = await ctx.trx
    .selectFrom('inquiries')
    .select(['id', 'reference', 'fullName', 'status', 'assignedTo'])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!current) throw notFound();
  if (current.status === 'converted' && input.status) {
    throw new AppError('INQUIRY_CONVERTED', 409, 'تحوّل الاستفسار إلى طالب ولا تتغير حالته');
  }
  if (input.assignedTo) {
    const staff = await ctx.trx
      .selectFrom('users')
      .select('id')
      .where('id', '=', input.assignedTo)
      .where('kind', '=', 'staff')
      .where('status', '=', 'active')
      .executeTakeFirst();
    if (!staff) throw new AppError('INVALID_ASSIGNEE', 422, 'الموظف غير موجود أو غير نشط');
  }
  await ctx.trx
    .updateTable('inquiries')
    .set({
      ...(input.status
        ? {
            status: input.status,
            closeReason: input.status === 'closed' ? (input.closeReason ?? null) : null,
          }
        : {}),
      ...(input.assignedTo !== undefined ? { assignedTo: input.assignedTo } : {}),
      updatedAt: sql`now()`,
    })
    .where('id', '=', id)
    .execute();
  if (input.assignedTo && input.assignedTo !== current.assignedTo) {
    await notifyStaffOfInquiry(ctx, { ...current, assignedTo: input.assignedTo });
  }
};

export const addInquiryNote = async (ctx: Ctx, id: string, body: string): Promise<void> => {
  const exists = await ctx.trx
    .selectFrom('inquiries')
    .select('id')
    .where('id', '=', id)
    .executeTakeFirst();
  if (!exists) throw notFound();
  await ctx.trx
    .insertInto('inquiryNotes')
    .values({
      inquiryId: id,
      authorId: ctx.actor.userId ?? null,
      authorName: await staffName(ctx),
      body,
    })
    .execute();
  await ctx.trx
    .updateTable('inquiries')
    .set({ updatedAt: sql`now()` })
    .where('id', '=', id)
    .execute();
};

/**
 * تحويل الاستفسار إلى طالب: يربط حساباً قائماً بالبريد نفسه، أو ينشئ حساباً بدعوة بالبريد.
 * اجتماعات الاستفسار تنتقل إلى الطالب فتظهر في بوابته.
 */
export const convertInquiry = async (
  ctx: Ctx,
  id: string,
): Promise<{ studentId: string; invited: boolean }> => {
  const q = await ctx.trx
    .selectFrom('inquiries')
    .select(['id', 'fullName', 'email', 'phone', 'locale', 'status', 'studentId'])
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!q) throw notFound();
  if (q.status === 'converted' || q.studentId) {
    throw new AppError('INQUIRY_CONVERTED', 409, 'تحوّل الاستفسار إلى طالب مسبقاً');
  }
  const existing = await ctx.trx
    .selectFrom('users')
    .select(['id', 'kind'])
    .where('email', '=', q.email)
    .executeTakeFirst();
  if (existing && existing.kind !== 'student') {
    throw new AppError('EMAIL_TAKEN', 409, 'هذا البريد مسجّل مسبقاً');
  }
  const studentId =
    existing?.id ??
    (
      await inviteStudent(ctx, {
        fullName: q.fullName,
        email: q.email,
        phone: q.phone ?? undefined,
        locale: q.locale,
      })
    ).id;
  await ctx.trx
    .updateTable('inquiries')
    .set({ status: 'converted', closeReason: null, studentId, updatedAt: sql`now()` })
    .where('id', '=', id)
    .execute();
  await ctx.trx
    .updateTable('meetings')
    .set({ studentId, updatedAt: sql`now()` })
    .where('inquiryId', '=', id)
    .where('studentId', 'is', null)
    .execute();
  return { studentId, invited: !existing };
};
