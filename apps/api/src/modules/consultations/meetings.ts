import { sql } from 'kysely';
import {
  BOOKING_MINUTES,
  DEFAULT_TIMEZONE,
  MAX_BOOKING_DAYS,
  MIN_BOOKING_NOTICE_HOURS,
  type AdminMeetingsQuery,
  type Availability,
  type AvailabilityInput,
  type Counselor,
  type MeetingInput,
  type MeetingRow,
  type MeetingStatus,
  type MeetingUpdate,
  type NotificationTemplate,
  type Slot,
  type TimeOff,
  type TimeOffInput,
  overlappingRules,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { enqueueEmail, enqueueNotification } from '../notifications/outbox.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'العنصر غير موجود');
const slotTaken = () => new AppError('SLOT_TAKEN', 409, 'هذا الموعد لم يعد متاحاً، اختر وقتاً آخر');
const iso = (d: Date | string): string => new Date(d).toISOString();
const pgCode = (err: unknown): string | undefined => (err as { code?: string } | null)?.code;
const HOUR = 3_600_000;

// ───────────── القراءة ─────────────

const selectMeetings = (ctx: Ctx) =>
  ctx.trx
    .selectFrom('meetings as m')
    // تحت RLS لا يرى الطالب الاستفسارات فيبقى اسمه من صف المستخدم
    .leftJoin('users as s', 's.id', 'm.studentId')
    .leftJoin('inquiries as q', 'q.id', 'm.inquiryId')
    .select([
      'm.id',
      'm.counselorId',
      'm.counselorName',
      'm.counselorTimezone',
      'm.studentId',
      'm.inquiryId',
      sql<string>`coalesce(s.full_name, q.full_name, '—')`.as('attendeeName'),
      'm.startsAt',
      'm.endsAt',
      'm.meetingUrl',
      'm.topic',
      'm.status',
      'm.cancelReason',
      'm.bookedBy',
      'm.attendeeTimezone',
      'm.sequence',
      'm.createdAt',
    ]);

type MeetingDb = {
  id: string;
  counselorId: string;
  counselorName: string;
  counselorTimezone: string | null;
  studentId: string | null;
  inquiryId: string | null;
  attendeeName: string;
  startsAt: Date | string;
  endsAt: Date | string;
  meetingUrl: string | null;
  topic: string | null;
  status: string;
  cancelReason: string | null;
  bookedBy: 'visitor' | 'student' | 'staff';
  attendeeTimezone: string | null;
  sequence: number;
  createdAt: Date | string;
};

export const toMeetingRow = (r: MeetingDb): MeetingRow => ({
  id: r.id,
  counselorId: r.counselorId,
  counselorName: r.counselorName,
  studentId: r.studentId,
  inquiryId: r.inquiryId,
  attendeeName: r.attendeeName,
  startsAt: iso(r.startsAt),
  endsAt: iso(r.endsAt),
  meetingUrl: r.meetingUrl,
  topic: r.topic,
  status: r.status as MeetingStatus,
  cancelReason: r.cancelReason,
  bookedBy: r.bookedBy,
  createdAt: iso(r.createdAt),
});

const loadMeeting = async (ctx: Ctx, id: string): Promise<MeetingDb> => {
  const row = await selectMeetings(ctx).where('m.id', '=', id).executeTakeFirst();
  if (!row) throw notFound();
  return row as MeetingDb;
};

export const getMeeting = async (ctx: Ctx, id: string): Promise<MeetingRow> =>
  toMeetingRow(await loadMeeting(ctx, id));

export const listMeetings = async (
  ctx: Ctx,
  q: AdminMeetingsQuery & { studentId?: string; inquiryId?: string },
): Promise<{ rows: MeetingRow[]; total: number }> => {
  let base = selectMeetings(ctx);
  if (q.studentId) base = base.where('m.studentId', '=', q.studentId);
  if (q.inquiryId) base = base.where('m.inquiryId', '=', q.inquiryId);
  if (q.counselor === 'me') base = base.where('m.counselorId', '=', ctx.actor.userId ?? '');
  const upcoming = q.scope === 'upcoming';
  base = upcoming
    ? base.where('m.status', '=', 'scheduled').where('m.endsAt', '>=', sql<Date>`now()`)
    : base.where((eb) =>
        eb.or([eb('m.status', '<>', 'scheduled'), eb('m.endsAt', '<', sql<Date>`now()`)]),
      );
  const { count } = await base
    .clearSelect()
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .executeTakeFirstOrThrow();
  const rows = await base
    .orderBy('m.startsAt', upcoming ? 'asc' : 'desc')
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .execute();
  return { rows: (rows as MeetingDb[]).map(toMeetingRow), total: Number(count) };
};

/** اجتماعات الطالب الحالي (RLS يقصرها عليه) */
export const listMyMeetings = async (ctx: Ctx): Promise<MeetingRow[]> => {
  const rows = await selectMeetings(ctx).orderBy('m.startsAt', 'desc').limit(100).execute();
  // القادمة أولاً بالأقرب، ثم السابقة والملغاة بالأحدث
  const all = (rows as MeetingDb[]).map(toMeetingRow);
  const now = Date.now();
  const upcoming = (m: MeetingRow) =>
    m.status === 'scheduled' && new Date(m.endsAt).getTime() >= now;
  return [...all.filter(upcoming).reverse(), ...all.filter((m) => !upcoming(m))];
};

// ───────────── الأوقات المتاحة والحجز ─────────────

/** نافذة الحجز الذاتي: بعد المهلة الدنيا وقبل الحد الأقصى */
const bookingWindow = (from: Date | undefined, days: number) => {
  const now = Date.now();
  const min = now + MIN_BOOKING_NOTICE_HOURS * HOUR;
  const max = now + MAX_BOOKING_DAYS * 24 * HOUR;
  const start = Math.max(from?.getTime() ?? min, min);
  const end = Math.min(start + days * 24 * HOUR, max);
  return { start: new Date(start), end: new Date(end) };
};

/** الأوقات المتاحة (مجمّعة من كل المستشارين) بلا أسماء */
export const freeSlots = async (
  ctx: Ctx,
  opts: { from?: string; days: number },
): Promise<Slot[]> => {
  const { start, end } = bookingWindow(opts.from ? new Date(opts.from) : undefined, opts.days);
  if (end <= start) return [];
  const rows = await sql<{ startsAt: Date }>`
    select distinct starts_at as "startsAt"
      from meeting_free_slots(${start}, ${end}, ${BOOKING_MINUTES})
     order by 1`.execute(ctx.trx);
  return rows.rows.map((r) => ({
    startsAt: iso(r.startsAt),
    endsAt: iso(new Date(new Date(r.startsAt).getTime() + BOOKING_MINUTES * 60_000)),
  }));
};

type Booking = {
  startsAt: string;
  studentId?: string | null;
  inquiryId?: string | null;
  bookedBy: 'visitor' | 'student';
  attendeeTimezone?: string | null;
  topic?: string | null;
  /** مستشار مفضّل (مستشار طلب الطالب أو المسند للاستفسار) إن كان متاحاً */
  preferredCounselorId?: string | null;
};

/**
 * حجز ذاتي لوقت من الشبكة المتاحة: يُختار مستشار متاح (المفضّل أولاً)،
 * وقيد EXCLUDE في القاعدة يرفض الحجز المتزامن للوقت نفسه.
 */
export const bookSlot = async (ctx: Ctx, b: Booking): Promise<MeetingDb> => {
  const startsAt = new Date(b.startsAt);
  const { start, end } = bookingWindow(undefined, MAX_BOOKING_DAYS);
  if (Number.isNaN(startsAt.getTime()) || startsAt < start || startsAt >= end) throw slotTaken();
  const pick = await sql<{ counselorId: string; counselorName: string; counselorTimezone: string }>`
    select counselor_id as "counselorId", counselor_name as "counselorName",
           counselor_timezone as "counselorTimezone"
      from meeting_free_slots(${startsAt}, ${new Date(startsAt.getTime() + 60_000)}, ${BOOKING_MINUTES})
     where starts_at = ${startsAt}
     order by (counselor_id = ${b.preferredCounselorId ?? null}::uuid) desc nulls last, random()
     limit 1`.execute(ctx.trx);
  const counselor = pick.rows[0];
  if (!counselor) throw slotTaken();
  try {
    const created = await ctx.trx
      .insertInto('meetings')
      .values({
        counselorId: counselor.counselorId,
        counselorName: counselor.counselorName,
        counselorTimezone: counselor.counselorTimezone,
        studentId: b.studentId ?? null,
        inquiryId: b.inquiryId ?? null,
        startsAt,
        endsAt: new Date(startsAt.getTime() + BOOKING_MINUTES * 60_000),
        topic: b.topic ?? null,
        bookedBy: b.bookedBy,
        attendeeTimezone: b.attendeeTimezone ?? null,
        createdBy: ctx.actor.kind === 'student' ? (ctx.actor.userId ?? null) : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return await loadMeeting(ctx, created.id);
  } catch (err) {
    if (pgCode(err) === '23P01') throw slotTaken();
    throw err;
  }
};

// ───────────── الإشعارات ─────────────

/** منطقة المستشار من أوقاته (للموظفين فقط) أو اللقطة المحفوظة */
const counselorZone = async (ctx: Ctx, m: MeetingDb): Promise<string> => {
  if (m.counselorTimezone) return m.counselorTimezone;
  if (ctx.actor.kind === 'student') return DEFAULT_TIMEZONE;
  const row = await ctx.trx
    .selectFrom('counselorAvailability')
    .select('timezone')
    .where('counselorId', '=', m.counselorId)
    .executeTakeFirst();
  return row?.timezone ?? DEFAULT_TIMEZONE;
};

/**
 * يرسل إشعار الاجتماع للحاضر (طالب بحسابه أو زائر ببريده) وللمستشار.
 * notifyCounselor=false حين يكون المستشار نفسه هو الفاعل.
 */
export const notifyMeeting = async (
  ctx: Ctx,
  m: MeetingDb,
  template: Extract<NotificationTemplate, `meeting_${string}`>,
  opts: { attendee?: boolean; counselor?: boolean; reason?: string | null } = {},
): Promise<void> => {
  const base = {
    meetingId: m.id,
    sequence: m.sequence,
    startsAt: iso(m.startsAt),
    endsAt: iso(m.endsAt),
    url: m.meetingUrl,
    topic: m.topic,
    reason: opts.reason ?? null,
  };
  if (opts.attendee !== false) {
    if (m.studentId) {
      await enqueueNotification(ctx, m.studentId, template, {
        ...base,
        role: 'attendee',
        otherName: m.counselorName,
        timezone: m.attendeeTimezone ?? DEFAULT_TIMEZONE,
        path: '/portal/meetings',
      });
    } else if (m.inquiryId && ctx.actor.kind !== 'student') {
      const q = await ctx.trx
        .selectFrom('inquiries')
        .select(['email', 'locale', 'timezone'])
        .where('id', '=', m.inquiryId)
        .executeTakeFirst();
      if (q) {
        await enqueueEmail(ctx, { email: q.email, locale: q.locale }, template, {
          ...base,
          role: 'attendee',
          otherName: m.counselorName,
          timezone: m.attendeeTimezone ?? q.timezone ?? DEFAULT_TIMEZONE,
        });
      }
    }
  }
  const counselorIsActor = ctx.actor.userId === m.counselorId;
  if (opts.counselor ?? !counselorIsActor) {
    await enqueueNotification(ctx, m.counselorId, template, {
      ...base,
      role: 'counselor',
      otherName: m.attendeeName,
      timezone: await counselorZone(ctx, m),
      path: m.inquiryId && !m.studentId ? `/admin/inquiries/${m.inquiryId}` : '/admin/meetings',
    });
  }
};

// ───────────── إدارة الاجتماعات (الموظفون) ─────────────

const activeStaff = async (ctx: Ctx, id: string) => {
  const row = await ctx.trx
    .selectFrom('users')
    .select(['id', 'fullName'])
    .where('id', '=', id)
    .where('kind', '=', 'staff')
    .where('status', '=', 'active')
    .executeTakeFirst();
  if (!row) throw new AppError('INVALID_COUNSELOR', 422, 'المستشار غير موجود أو غير نشط');
  return row;
};

const zoneOf = async (ctx: Ctx, counselorId: string): Promise<string | null> =>
  (
    await ctx.trx
      .selectFrom('counselorAvailability')
      .select('timezone')
      .where('counselorId', '=', counselorId)
      .executeTakeFirst()
  )?.timezone ?? null;

const notInPast = (d: Date) => {
  if (Number.isNaN(d.getTime()) || d.getTime() < Date.now() - 5 * 60_000) {
    throw new AppError('INVALID_TIME', 422, 'الموعد يجب أن يكون في المستقبل');
  }
};

/** جدولة يدوية: خارج الأوقات المعلنة مسموحة للموظف، والتداخل مرفوض */
export const createMeeting = async (ctx: Ctx, input: MeetingInput): Promise<MeetingRow> => {
  const counselor = await activeStaff(ctx, input.counselorId);
  const startsAt = new Date(input.startsAt);
  notInPast(startsAt);
  let attendeeTimezone: string | null = null;
  if (input.studentId) {
    const s = await ctx.trx
      .selectFrom('users')
      .select('id')
      .where('id', '=', input.studentId)
      .where('kind', '=', 'student')
      .executeTakeFirst();
    if (!s) throw notFound();
  } else if (input.inquiryId) {
    const q = await ctx.trx
      .selectFrom('inquiries')
      .select(['timezone', 'studentId'])
      .where('id', '=', input.inquiryId)
      .executeTakeFirst();
    if (!q) throw notFound();
    attendeeTimezone = q.timezone;
  }
  let id: string;
  try {
    ({ id } = await ctx.trx
      .insertInto('meetings')
      .values({
        counselorId: counselor.id,
        counselorName: counselor.fullName,
        counselorTimezone: await zoneOf(ctx, counselor.id),
        studentId: input.studentId ?? null,
        inquiryId: input.inquiryId ?? null,
        startsAt,
        endsAt: new Date(startsAt.getTime() + input.durationMinutes * 60_000),
        meetingUrl: input.meetingUrl ?? null,
        topic: input.topic ?? null,
        bookedBy: 'staff',
        attendeeTimezone,
        createdBy: ctx.actor.userId ?? null,
      })
      .returning('id')
      .executeTakeFirstOrThrow());
  } catch (err) {
    if (pgCode(err) === '23P01') {
      throw new AppError('COUNSELOR_BUSY', 409, 'لدى المستشار اجتماع آخر في هذا الوقت');
    }
    throw err;
  }
  const m = await loadMeeting(ctx, id);
  await notifyMeeting(ctx, m, 'meeting_scheduled');
  return toMeetingRow(m);
};

const loadScheduled = async (ctx: Ctx, id: string) => {
  const m = await loadMeeting(ctx, id);
  if (m.status !== 'scheduled') {
    throw new AppError('MEETING_CLOSED', 409, 'الاجتماع ليس مجدولاً');
  }
  return m;
};

export const updateMeeting = async (
  ctx: Ctx,
  id: string,
  input: MeetingUpdate,
): Promise<MeetingRow> => {
  const before = await loadScheduled(ctx, id);
  const startsAt = input.startsAt ? new Date(input.startsAt) : new Date(before.startsAt);
  const duration =
    input.durationMinutes ??
    Math.round((new Date(before.endsAt).getTime() - new Date(before.startsAt).getTime()) / 60_000);
  const endsAt = new Date(startsAt.getTime() + duration * 60_000);
  const timeChanged =
    startsAt.getTime() !== new Date(before.startsAt).getTime() ||
    endsAt.getTime() !== new Date(before.endsAt).getTime();
  if (input.startsAt) notInPast(startsAt);
  const counselor =
    input.counselorId && input.counselorId !== before.counselorId
      ? await activeStaff(ctx, input.counselorId)
      : null;
  try {
    await ctx.trx
      .updateTable('meetings')
      .set({
        startsAt,
        endsAt,
        ...(counselor
          ? {
              counselorId: counselor.id,
              counselorName: counselor.fullName,
              counselorTimezone: await zoneOf(ctx, counselor.id),
            }
          : {}),
        ...(input.meetingUrl !== undefined ? { meetingUrl: input.meetingUrl } : {}),
        ...(input.topic !== undefined ? { topic: input.topic } : {}),
        ...(timeChanged || counselor ? { reminderDayAt: null, reminderHourAt: null } : {}),
        sequence: sql`sequence + 1`,
        updatedAt: sql`now()`,
      })
      .where('id', '=', id)
      .execute();
  } catch (err) {
    if (pgCode(err) === '23P01') {
      throw new AppError('COUNSELOR_BUSY', 409, 'لدى المستشار اجتماع آخر في هذا الوقت');
    }
    throw err;
  }
  const m = await loadMeeting(ctx, id);
  await notifyMeeting(ctx, m, 'meeting_updated', { counselor: false });
  if (counselor) {
    // المستشار الجديد يستلم دعوة، والسابق إلغاءً
    await notifyMeeting(ctx, m, 'meeting_scheduled', {
      attendee: false,
      counselor: ctx.actor.userId !== m.counselorId,
    });
    if (ctx.actor.userId !== before.counselorId) {
      await notifyMeeting(ctx, { ...before, sequence: m.sequence }, 'meeting_cancelled', {
        attendee: false,
        counselor: true,
      });
    }
  } else if (ctx.actor.userId !== m.counselorId) {
    await notifyMeeting(ctx, m, 'meeting_updated', { attendee: false, counselor: true });
  }
  return toMeetingRow(m);
};

export const cancelMeeting = async (ctx: Ctx, id: string, reason: string | null): Promise<void> => {
  await loadScheduled(ctx, id);
  const res = await ctx.trx
    .updateTable('meetings')
    .set({
      status: 'cancelled',
      cancelReason: reason,
      sequence: sql`sequence + 1`,
      updatedAt: sql`now()`,
    })
    .where('id', '=', id)
    .where('status', '=', 'scheduled')
    .executeTakeFirst();
  if (Number(res.numUpdatedRows) === 0) throw notFound();
  await notifyMeeting(ctx, await loadMeeting(ctx, id), 'meeting_cancelled', { reason });
};

/** الطالب يلغي اجتماعه القادم فقط (والحارس في القاعدة يمنع غير ذلك) */
export const cancelMyMeeting = async (
  ctx: Ctx,
  id: string,
  reason: string | null,
): Promise<void> => {
  const m = await loadScheduled(ctx, id);
  if (new Date(m.startsAt).getTime() <= Date.now()) {
    throw new AppError('MEETING_STARTED', 409, 'لا يمكن إلغاء اجتماع بدأ');
  }
  await cancelMeeting(ctx, id, reason);
};

export const setMeetingOutcome = async (
  ctx: Ctx,
  id: string,
  status: 'completed' | 'no_show',
): Promise<void> => {
  const m = await loadScheduled(ctx, id);
  if (new Date(m.startsAt).getTime() > Date.now()) {
    throw new AppError('MEETING_NOT_STARTED', 409, 'لم يبدأ الاجتماع بعد');
  }
  await ctx.trx
    .updateTable('meetings')
    .set({ status, updatedAt: sql`now()` })
    .where('id', '=', id)
    .execute();
};

/** بيانات ملف ics للتنزيل */
export const meetingForIcs = async (ctx: Ctx, id: string) => loadMeeting(ctx, id);

// ───────────── المستشارون وأوقاتهم ─────────────

/** الموظفون النشطون القادرون على الاجتماعات (صلاحية meetings.manage أو مدير النظام) */
export const listCounselors = async (ctx: Ctx): Promise<Counselor[]> => {
  const rows = await ctx.trx
    .selectFrom('users as u')
    .select([
      'u.id',
      'u.fullName',
      sql<boolean>`exists (select 1 from counselor_availability a where a.counselor_id = u.id)`.as(
        'hasAvailability',
      ),
    ])
    .where('u.kind', '=', 'staff')
    .where('u.status', '=', 'active')
    .where(({ exists, selectFrom }) =>
      exists(
        selectFrom('userRoles as ur')
          .innerJoin('roles as r', 'r.id', 'ur.roleId')
          .leftJoin('rolePermissions as rp', 'rp.roleId', 'r.id')
          .select('ur.userId')
          .whereRef('ur.userId', '=', 'u.id')
          .where((eb) =>
            eb.or([
              eb.and([eb('r.key', '=', 'admin'), eb('r.isSystem', '=', true)]),
              eb('rp.permission', '=', 'meetings.manage'),
            ]),
          ),
      ),
    )
    .orderBy('u.fullName')
    .execute();
  return rows;
};

export const getAvailability = async (ctx: Ctx, counselorId: string): Promise<Availability> => {
  const rows = await ctx.trx
    .selectFrom('counselorAvailability')
    .select(['weekday', 'startTime', 'endTime', 'timezone'])
    .where('counselorId', '=', counselorId)
    .orderBy('weekday')
    .orderBy('startTime')
    .execute();
  return {
    counselorId,
    timezone: rows[0]?.timezone ?? null,
    rules: rows.map((r) => ({
      weekday: r.weekday,
      startTime: r.startTime.slice(0, 5),
      endTime: r.endTime.slice(0, 5),
    })),
  };
};

/** استبدال الأوقات الأسبوعية كاملة (منطقة واحدة لكل مستشار) */
export const saveAvailability = async (
  ctx: Ctx,
  counselorId: string,
  input: AvailabilityInput,
): Promise<Availability> => {
  await activeStaff(ctx, counselorId);
  if (overlappingRules(input.rules)) {
    throw new AppError('OVERLAPPING_RULES', 422, 'فترات متداخلة في اليوم نفسه');
  }
  await ctx.trx
    .deleteFrom('counselorAvailability')
    .where('counselorId', '=', counselorId)
    .execute();
  if (input.rules.length > 0) {
    await ctx.trx
      .insertInto('counselorAvailability')
      .values(input.rules.map((r) => ({ counselorId, ...r, timezone: input.timezone })))
      .execute();
  }
  return getAvailability(ctx, counselorId);
};

export const listTimeOff = async (ctx: Ctx, counselorId: string): Promise<TimeOff[]> => {
  const rows = await ctx.trx
    .selectFrom('counselorTimeOff')
    .select(['id', 'startsAt', 'endsAt', 'note'])
    .where('counselorId', '=', counselorId)
    .where('endsAt', '>=', sql<Date>`now()`)
    .orderBy('startsAt')
    .execute();
  return rows.map((r) => ({ ...r, startsAt: iso(r.startsAt), endsAt: iso(r.endsAt) }));
};

export const addTimeOff = async (
  ctx: Ctx,
  counselorId: string,
  input: TimeOffInput,
): Promise<TimeOff> => {
  await activeStaff(ctx, counselorId);
  const row = await ctx.trx
    .insertInto('counselorTimeOff')
    .values({ counselorId, startsAt: input.startsAt, endsAt: input.endsAt, note: input.note })
    .returning(['id', 'startsAt', 'endsAt', 'note'])
    .executeTakeFirstOrThrow();
  return { ...row, startsAt: iso(row.startsAt), endsAt: iso(row.endsAt) };
};

/** يحذف إجازة؛ يعيد صاحبها للتحقق من الصلاحية */
export const timeOffOwner = async (ctx: Ctx, id: string): Promise<string> => {
  const row = await ctx.trx
    .selectFrom('counselorTimeOff')
    .select('counselorId')
    .where('id', '=', id)
    .executeTakeFirst();
  if (!row) throw notFound();
  return row.counselorId;
};

export const deleteTimeOff = async (ctx: Ctx, id: string): Promise<void> => {
  await ctx.trx.deleteFrom('counselorTimeOff').where('id', '=', id).execute();
};

// ───────────── التذكيرات ─────────────

/**
 * تذكير قبل يوم (لمن حُجز قبل أكثر من يوم) وقبل ساعة (لمن حُجز قبل أكثر من ساعتين).
 * الحجز ذرّي (UPDATE ... RETURNING) فلا يتكرر التذكير ولو تزامن عاملان.
 */
export const enqueueMeetingReminders = async (db: Db): Promise<number> =>
  withActor(db, { kind: 'system' }, async (ctx) => {
    const hour = await sql<{ id: string }>`
      update meetings set reminder_hour_at = now(), reminder_day_at = coalesce(reminder_day_at, now())
       where status = 'scheduled' and reminder_hour_at is null
         and starts_at > now() and starts_at <= now() + interval '70 minutes'
         and created_at <= starts_at - interval '2 hours'
      returning id`.execute(ctx.trx);
    const day = await sql<{ id: string }>`
      update meetings set reminder_day_at = now()
       where status = 'scheduled' and reminder_day_at is null
         and starts_at > now() + interval '2 hours' and starts_at <= now() + interval '24 hours'
         and created_at <= starts_at - interval '24 hours'
      returning id`.execute(ctx.trx);
    const ids = [...hour.rows, ...day.rows].map((r) => r.id);
    for (const id of ids) {
      await notifyMeeting(ctx, await loadMeeting(ctx, id), 'meeting_reminder', {
        counselor: true,
      });
    }
    return ids.length;
  });

/** فحص التذكيرات كل دقيقة داخل عملية الـ API */
export const startReminderWorker = (
  db: Db,
  onError: (err: unknown) => void,
  intervalMs = 60_000,
): { stop: () => void } => {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    enqueueMeetingReminders(db)
      .catch(onError)
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
};
