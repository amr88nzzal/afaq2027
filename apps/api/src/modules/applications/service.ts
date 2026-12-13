import { sql } from 'kysely';
import {
  canStaffMove,
  MAX_OPEN_APPLICATIONS,
  missingProfileFields,
  studentCanSubmit,
  studentCanWithdraw,
  type AdminApplicationsQuery,
  type AdminStudentsQuery,
  type ApplicationDetail,
  type ApplicationEvent,
  type ApplicationInput,
  type ApplicationMessage,
  type ApplicationRow,
  type ApplicationStatus,
  type ApplicationUpdate,
  type Assignee,
  type EducationLevel,
  type EnglishTest,
  type Gender,
  type MessageInput,
  type ProgramLevel,
  type StatusChangeInput,
  type StudentDetail,
  type StudentProfile,
  type StudentProfileInput,
  type StudentRow,
} from '@afaq/shared';
import type { Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { isInvitePending } from '../identity/accounts.service.js';
import { loadPermissions } from '../identity/service.js';
import { enqueueNotification } from '../notifications/outbox.js';
import { listDocuments } from './documents.js';
import { getPostOffer, stampPostOffer } from './post-offer.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'العنصر غير موجود');
const iso = (d: Date | string | null): string | null => (d ? new Date(d).toISOString() : null);
const pgCode = (err: unknown): string | undefined => (err as { code?: string } | null)?.code;
const escapeLike = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const blank = <T>(v: T | '' | null | undefined): T | null => (v === '' || v == null ? null : v);

/** اسم الفاعل الحالي (يُحفظ لقطةً في السجل والرسائل) */
const actorName = async (ctx: Ctx): Promise<string> => {
  const row = await ctx.trx
    .selectFrom('users')
    .select('fullName')
    .where('id', '=', ctx.actor.userId ?? '')
    .executeTakeFirst();
  return row?.fullName ?? '—';
};

const actorKind = (ctx: Ctx): 'staff' | 'student' => {
  if (ctx.actor.kind !== 'staff' && ctx.actor.kind !== 'student') {
    throw new AppError('FORBIDDEN', 403, 'لا تملك صلاحية تنفيذ هذا الإجراء');
  }
  return ctx.actor.kind;
};

// ───────────── ملف الطالب ─────────────

export const getProfile = async (ctx: Ctx, userId: string): Promise<StudentProfile> => {
  const row = await ctx.trx
    .selectFrom('users as u')
    .leftJoin('studentProfiles as p', 'p.userId', 'u.id')
    .select([
      'u.id',
      'u.email',
      'u.fullName',
      'u.phone',
      'u.createdAt',
      'p.dateOfBirth',
      'p.gender',
      'p.nationality',
      'p.residenceCountry',
      'p.city',
      'p.educationLevel',
      'p.institution',
      'p.gpa',
      'p.graduationYear',
      'p.englishTest',
      'p.englishScore',
      'p.preferredLevel',
      'p.about',
    ])
    .where('u.id', '=', userId)
    .where('u.kind', '=', 'student')
    .executeTakeFirst();
  if (!row) throw notFound();
  return {
    userId: row.id,
    email: row.email,
    fullName: row.fullName,
    phone: row.phone,
    dateOfBirth: row.dateOfBirth,
    gender: row.gender as Gender | null,
    nationality: row.nationality,
    residenceCountry: row.residenceCountry,
    city: row.city,
    educationLevel: row.educationLevel as EducationLevel | null,
    institution: row.institution,
    gpa: row.gpa,
    graduationYear: row.graduationYear,
    englishTest: row.englishTest as EnglishTest | null,
    englishScore: row.englishScore == null ? null : Number(row.englishScore),
    preferredLevel: row.preferredLevel as ProgramLevel | null,
    about: row.about,
    createdAt: iso(row.createdAt)!,
  };
};

export const saveProfile = async (
  ctx: Ctx,
  userId: string,
  input: StudentProfileInput,
): Promise<StudentProfile> => {
  const { fullName, phone, ...rest } = input;
  const res = await ctx.trx
    .updateTable('users')
    .set({ fullName, phone: blank(phone), updatedAt: sql`now()` })
    .where('id', '=', userId)
    .where('kind', '=', 'student')
    .executeTakeFirst();
  if (Number(res.numUpdatedRows) === 0) throw notFound();
  const values = {
    dateOfBirth: blank(rest.dateOfBirth),
    gender: blank(rest.gender),
    nationality: blank(rest.nationality),
    residenceCountry: blank(rest.residenceCountry),
    city: blank(rest.city),
    educationLevel: blank(rest.educationLevel),
    institution: blank(rest.institution),
    gpa: blank(rest.gpa),
    graduationYear: rest.graduationYear ?? null,
    englishTest: blank(rest.englishTest),
    englishScore: rest.englishScore ?? null,
    preferredLevel: blank(rest.preferredLevel),
    about: blank(rest.about),
  };
  await ctx.trx
    .insertInto('studentProfiles')
    .values({ userId, ...values })
    .onConflict((oc) => oc.column('userId').doUpdateSet({ ...values, updatedAt: sql`now()` }))
    .execute();
  return getProfile(ctx, userId);
};

// ───────────── الطلبات ─────────────

const selectApplications = (ctx: Ctx) =>
  ctx.trx
    .selectFrom('applications as a')
    .innerJoin('users as s', 's.id', 'a.studentId')
    // تحت RLS لا يرى الطالب صف المستشار فيبقى الاسم فارغاً له
    .leftJoin('users as c', 'c.id', 'a.counselorId');

const APP_COLUMNS = [
  'a.id',
  'a.reference',
  'a.studentId',
  's.fullName as studentName',
  's.email as studentEmail',
  'a.programId',
  'a.programNameAr',
  'a.programNameEn',
  'a.programLevel',
  'a.universityNameAr',
  'a.universityNameEn',
  'a.countryCode',
  'a.status',
  'a.intakeYear',
  'a.intakeMonth',
  'a.counselorId',
  'c.fullName as counselorName',
  'a.submittedAt',
  'a.createdAt',
  'a.updatedAt',
] as const;

type AppDb = {
  id: string;
  reference: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  programId: string | null;
  programNameAr: string;
  programNameEn: string;
  programLevel: string;
  universityNameAr: string;
  universityNameEn: string;
  countryCode: string;
  status: string;
  intakeYear: number;
  intakeMonth: number;
  counselorId: string | null;
  counselorName: string | null;
  submittedAt: Date | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

const toRow = (a: AppDb): ApplicationRow => ({
  ...a,
  countryCode: a.countryCode.trim(),
  programLevel: a.programLevel as ProgramLevel,
  status: a.status as ApplicationStatus,
  submittedAt: iso(a.submittedAt),
  createdAt: iso(a.createdAt)!,
  updatedAt: iso(a.updatedAt)!,
});

export const listApplications = async (
  ctx: Ctx,
  q: AdminApplicationsQuery,
): Promise<{
  rows: ApplicationRow[];
  total: number;
  counts: Partial<Record<ApplicationStatus, number>>;
}> => {
  let base = selectApplications(ctx);
  if (q.studentId) base = base.where('a.studentId', '=', q.studentId);
  if (q.counselor === 'me') base = base.where('a.counselorId', '=', ctx.actor.userId ?? '');
  else if (q.counselor === 'none') base = base.where('a.counselorId', 'is', null);
  else if (q.counselor) base = base.where('a.counselorId', '=', q.counselor);
  if (q.search) {
    const term = escapeLike(q.search);
    base = base.where((eb) =>
      eb.or([
        eb('a.reference', 'ilike', term),
        eb('s.fullName', 'ilike', term),
        eb('s.email', 'ilike', term),
        eb('a.programNameAr', 'ilike', term),
        eb('a.programNameEn', 'ilike', term),
        eb('a.universityNameAr', 'ilike', term),
        eb('a.universityNameEn', 'ilike', term),
      ]),
    );
  }
  // العدّ لكل حالة يتجاهل فلتر الحالة نفسه (لتبويبات الحالات)
  const countRows = await base
    .select(['a.status', (eb) => eb.fn.countAll<string>().as('n')])
    .groupBy('a.status')
    .execute();
  const counts = Object.fromEntries(countRows.map((r) => [r.status, Number(r.n)]));
  const filtered = q.status ? base.where('a.status', '=', q.status) : base;
  const total = q.status
    ? (counts[q.status] ?? 0)
    : countRows.reduce((sum, r) => sum + Number(r.n), 0);
  const rows = await filtered
    .select(APP_COLUMNS)
    .orderBy('a.updatedAt', 'desc')
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .execute();
  return { rows: rows.map(toRow), total, counts };
};

/** طلبات الطالب الحالي (RLS يحصرها فيه) */
export const listMyApplications = async (ctx: Ctx): Promise<ApplicationRow[]> => {
  const rows = await selectApplications(ctx)
    .select(APP_COLUMNS)
    .where('a.studentId', '=', ctx.actor.userId ?? '')
    .orderBy('a.createdAt', 'desc')
    .execute();
  return rows.map(toRow);
};

/** صف الطلب مع قفله للتعديل؛ غير المرئي عبر RLS = 404 */
const lockApplication = async (ctx: Ctx, id: string) => {
  const row = await ctx.trx
    .selectFrom('applications')
    .select(['id', 'reference', 'status', 'studentId', 'counselorId'])
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw notFound();
  return { ...row, status: row.status as ApplicationStatus };
};

const addEvent = async (
  ctx: Ctx,
  applicationId: string,
  from: ApplicationStatus | null,
  to: ApplicationStatus,
  note?: string | null,
) => {
  await ctx.trx
    .insertInto('applicationEvents')
    .values({
      applicationId,
      actorId: ctx.actor.userId ?? null,
      actorKind: actorKind(ctx),
      actorName: await actorName(ctx),
      fromStatus: from,
      toStatus: to,
      note: blank(note),
    })
    .execute();
};

export const getApplication = async (ctx: Ctx, id: string): Promise<ApplicationDetail> => {
  const row = await selectApplications(ctx)
    .select([...APP_COLUMNS, 'a.statement'])
    .where('a.id', '=', id)
    .executeTakeFirst();
  if (!row) throw notFound();
  const [events, messages, documents, postOffer] = await Promise.all([
    ctx.trx
      .selectFrom('applicationEvents')
      .selectAll()
      .where('applicationId', '=', id)
      .orderBy('id')
      .execute(),
    // RLS يخفي الملاحظات الداخلية عن الطالب
    ctx.trx
      .selectFrom('applicationMessages')
      .selectAll()
      .where('applicationId', '=', id)
      .orderBy('createdAt')
      .execute(),
    listDocuments(ctx, { applicationId: id }),
    getPostOffer(ctx, id),
  ]);
  return {
    ...toRow(row),
    statement: row.statement,
    postOffer,
    events: events.map((e): ApplicationEvent => ({
      id: String(e.id),
      actorName: e.actorName,
      actorKind: e.actorKind,
      fromStatus: e.fromStatus as ApplicationStatus | null,
      toStatus: e.toStatus as ApplicationStatus,
      note: e.note,
      createdAt: iso(e.createdAt)!,
    })),
    messages: messages.map((m): ApplicationMessage => ({
      id: m.id,
      authorId: m.authorId,
      authorName: m.authorName,
      authorKind: m.authorKind,
      body: m.body,
      internal: m.isInternal,
      createdAt: iso(m.createdAt)!,
    })),
    documents,
  };
};

/**
 * ينشئ طلباً بلقطة من التخصص. الطالب لا يرى (فلا يقدّم على) إلا المنشور عبر RLS؛
 * طلب الطالب يبدأ مسودة، وطلب الموظف نيابةً عنه يبدأ مقدَّماً.
 */
export const createApplication = async (
  ctx: Ctx,
  studentId: string,
  input: ApplicationInput,
): Promise<{ id: string; reference: string }> => {
  const kind = actorKind(ctx);
  const student = await ctx.trx
    .selectFrom('users')
    .select(['id', 'status'])
    .where('id', '=', studentId)
    .where('kind', '=', 'student')
    .executeTakeFirst();
  if (!student) throw notFound();

  const program = await ctx.trx
    .selectFrom('programs as p')
    .innerJoin('universities as u', 'u.id', 'p.universityId')
    .select([
      'p.id',
      'p.nameAr',
      'p.nameEn',
      'p.level',
      'u.nameAr as uniAr',
      'u.nameEn as uniEn',
      'u.countryCode',
    ])
    .where('p.id', '=', input.programId)
    .executeTakeFirst();
  if (!program) throw new AppError('PROGRAM_NOT_FOUND', 404, 'التخصص غير متاح');

  const open = await ctx.trx
    .selectFrom('applications')
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .where('studentId', '=', studentId)
    .where('status', 'not in', ['rejected', 'withdrawn', 'enrolled'])
    .executeTakeFirstOrThrow();
  if (Number(open.n) >= MAX_OPEN_APPLICATIONS) {
    throw new AppError('TOO_MANY_APPLICATIONS', 409, 'بلغت الحد الأقصى للطلبات المفتوحة', {
      max: MAX_OPEN_APPLICATIONS,
    });
  }

  const status: ApplicationStatus = kind === 'staff' ? 'submitted' : 'draft';
  const row = await ctx.trx
    .insertInto('applications')
    .values({
      studentId,
      programId: program.id,
      programNameAr: program.nameAr,
      programNameEn: program.nameEn,
      programLevel: program.level,
      universityNameAr: program.uniAr,
      universityNameEn: program.uniEn,
      countryCode: program.countryCode.trim(),
      intakeYear: input.intakeYear,
      intakeMonth: input.intakeMonth,
      statement: blank(input.statement),
      status,
      submittedAt: status === 'submitted' ? new Date() : null,
    })
    .returning(['id', 'reference'])
    .executeTakeFirstOrThrow()
    .catch((err: unknown) => {
      if (pgCode(err) === '23505') {
        throw new AppError('DUPLICATE_APPLICATION', 409, 'يوجد طلب مفتوح للتخصص والموعد نفسيهما');
      }
      throw err;
    });
  await addEvent(ctx, row.id, null, status);
  return row;
};

/** تعديل المسودة فقط (الموعد والرسالة الشخصية) */
export const updateDraft = async (ctx: Ctx, id: string, input: ApplicationUpdate) => {
  const app = await lockApplication(ctx, id);
  if (app.status !== 'draft') throw new AppError('NOT_EDITABLE', 409, 'لا تُعدَّل إلا المسودة');
  await ctx.trx
    .updateTable('applications')
    .set({
      ...(input.intakeYear !== undefined && { intakeYear: input.intakeYear }),
      ...(input.intakeMonth !== undefined && { intakeMonth: input.intakeMonth }),
      ...(input.statement !== undefined && { statement: blank(input.statement) }),
      updatedAt: sql`now()`,
    })
    .where('id', '=', id)
    .execute()
    .catch((err: unknown) => {
      if (pgCode(err) === '23505') {
        throw new AppError('DUPLICATE_APPLICATION', 409, 'يوجد طلب مفتوح للتخصص والموعد نفسيهما');
      }
      throw err;
    });
};

export const deleteDraft = async (ctx: Ctx, id: string) => {
  const app = await lockApplication(ctx, id);
  if (app.status !== 'draft') throw new AppError('NOT_EDITABLE', 409, 'لا تُحذف إلا المسودة');
  // مستندات المسودة تبقى في ملف الطالب (application_id يصبح null)
  await ctx.trx.deleteFrom('applications').where('id', '=', id).execute();
};

export type SubmittedInfo = {
  id: string;
  reference: string;
  counselorId: string | null;
  studentName: string;
  resubmitted: boolean;
};

/** تقديم الطالب لمسودته، أو إعادة التقديم بعد طلب الاستكمال */
export const submitApplication = async (ctx: Ctx, id: string): Promise<SubmittedInfo> => {
  const app = await lockApplication(ctx, id);
  if (!studentCanSubmit(app.status)) {
    throw new AppError('INVALID_TRANSITION', 409, 'لا يمكن تقديم الطلب في حالته الحالية');
  }
  const owner = await ctx.trx
    .selectFrom('users')
    .select('emailVerifiedAt')
    .where('id', '=', app.studentId)
    .executeTakeFirst();
  if (!owner?.emailVerifiedAt) {
    throw new AppError('EMAIL_NOT_VERIFIED', 422, 'أكّد بريدك الإلكتروني قبل التقديم');
  }
  const missing = missingProfileFields(await getProfile(ctx, app.studentId));
  if (missing.length > 0) {
    throw new AppError('PROFILE_INCOMPLETE', 422, 'أكمل ملفك الشخصي قبل التقديم', { missing });
  }
  await ctx.trx
    .updateTable('applications')
    .set({
      status: 'submitted',
      submittedAt: sql`coalesce(submitted_at, now())`,
      updatedAt: sql`now()`,
    })
    .where('id', '=', id)
    .execute();
  await addEvent(ctx, id, app.status, 'submitted');
  return {
    id,
    reference: app.reference,
    counselorId: app.counselorId,
    studentName: await actorName(ctx),
    resubmitted: app.status !== 'draft',
  };
};

/**
 * إشعار الموظفين بطلب مقدَّم أو معاد تقديمه: المستشار المسند، وإلا كل من يدير الطلبات.
 * يعمل بفاعل system بعد معاملة الطالب، لأن الطالب لا يرى حسابات الموظفين (RLS).
 */
export const notifyStaffOfSubmission = async (ctx: Ctx, info: SubmittedInfo): Promise<void> => {
  const recipients = info.counselorId
    ? [info.counselorId]
    : (await listAssignees(ctx)).map((a) => a.id);
  for (const userId of recipients) {
    await enqueueNotification(ctx, userId, 'application_submitted_staff', {
      reference: info.reference,
      studentName: info.studentName,
      resubmitted: info.resubmitted,
      path: `/admin/applications/${info.id}`,
    });
  }
};

export const withdrawApplication = async (ctx: Ctx, id: string, note?: string | null) => {
  const app = await lockApplication(ctx, id);
  if (!studentCanWithdraw(app.status)) {
    throw new AppError('INVALID_TRANSITION', 409, 'لا يمكن سحب الطلب في حالته الحالية');
  }
  await ctx.trx
    .updateTable('applications')
    .set({ status: 'withdrawn', updatedAt: sql`now()` })
    .where('id', '=', id)
    .execute();
  await addEvent(ctx, id, app.status, 'withdrawn', note);
};

/** تغيير الحالة بيد الموظف وفق STAFF_TRANSITIONS */
export const changeStatus = async (ctx: Ctx, id: string, input: StatusChangeInput) => {
  const app = await lockApplication(ctx, id);
  if (!canStaffMove(app.status, input.status)) {
    throw new AppError('INVALID_TRANSITION', 409, 'انتقال الحالة غير مسموح', {
      from: app.status,
      to: input.status,
    });
  }
  await ctx.trx
    .updateTable('applications')
    .set({ status: input.status, updatedAt: sql`now()` })
    .where('id', '=', id)
    .execute()
    .catch((err: unknown) => {
      // إعادة فتح مرفوض قد تصطدم بطلب مفتوح مماثل
      if (pgCode(err) === '23505') {
        throw new AppError('DUPLICATE_APPLICATION', 409, 'يوجد طلب مفتوح للتخصص والموعد نفسيهما');
      }
      throw err;
    });
  await addEvent(ctx, id, app.status, input.status, input.note);
  // ما بعد القبول: ختم تاريخ الدفع/الإصدار/التقديم/القرار إن كان فارغاً
  await stampPostOffer(ctx, id, app.status, input.status);
  // إشعار الطالب (بريد + تيليجرام) داخل المعاملة نفسها
  await enqueueNotification(ctx, app.studentId, 'application_status', {
    reference: app.reference,
    status: input.status,
    path: `/portal/applications/${id}`,
  });
};

/** موظفون نشطون يملكون applications.manage (يُسند إليهم الطلب) */
export const listAssignees = async (ctx: Ctx): Promise<Assignee[]> =>
  ctx.trx
    .selectFrom('users as u')
    .select(['u.id', 'u.fullName'])
    .where('u.kind', '=', 'staff')
    .where('u.status', '=', 'active')
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom('userRoles as ur')
          .innerJoin('roles as r', 'r.id', 'ur.roleId')
          .select('ur.userId')
          .whereRef('ur.userId', '=', 'u.id')
          .where((w) =>
            w.or([
              w.and([w('r.isSystem', '=', true), w('r.key', '=', 'admin')]),
              w.exists(
                w
                  .selectFrom('rolePermissions as rp')
                  .select('rp.roleId')
                  .whereRef('rp.roleId', '=', 'r.id')
                  .where('rp.permission', '=', 'applications.manage'),
              ),
            ]),
          ),
      ),
    )
    .orderBy('u.fullName')
    .execute();

export const assignApplication = async (ctx: Ctx, id: string, counselorId: string | null) => {
  await lockApplication(ctx, id);
  if (counselorId) {
    const user = await ctx.trx
      .selectFrom('users')
      .select(['kind', 'status'])
      .where('id', '=', counselorId)
      .executeTakeFirst();
    const perms = user ? await loadPermissions(ctx, counselorId) : [];
    if (
      !user ||
      user.kind !== 'staff' ||
      user.status !== 'active' ||
      !perms.includes('applications.manage')
    ) {
      throw new AppError('INVALID_ASSIGNEE', 400, 'لا يمكن إسناد الطلب لهذا المستخدم');
    }
  }
  await ctx.trx
    .updateTable('applications')
    .set({ counselorId, updatedAt: sql`now()` })
    .where('id', '=', id)
    .execute();
};

export const addMessage = async (
  ctx: Ctx,
  applicationId: string,
  input: MessageInput,
): Promise<ApplicationMessage> => {
  const kind = actorKind(ctx);
  const app = await ctx.trx
    .selectFrom('applications')
    .select(['id', 'reference', 'studentId', 'counselorId', 'status'])
    .where('id', '=', applicationId)
    .executeTakeFirst();
  if (!app) throw notFound();
  const internal = kind === 'staff' && input.internal;
  const m = await ctx.trx
    .insertInto('applicationMessages')
    .values({
      applicationId,
      authorId: ctx.actor.userId ?? null,
      authorKind: kind,
      authorName: await actorName(ctx),
      body: input.body,
      isInternal: internal,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  // رسالة الطالب تحرّك الطلب إلى أعلى قائمة الموظفين
  await ctx.trx
    .updateTable('applications')
    .set({ updatedAt: sql`now()` })
    .where('id', '=', applicationId)
    .execute();
  // الملاحظة الداخلية لا تُشعر أحداً؛ رسالة الموظف تُشعر الطالب، ورسالة الطالب تُشعر المستشار المسند
  if (kind === 'staff' && !internal && app.status !== 'draft') {
    await enqueueNotification(ctx, app.studentId, 'application_message', {
      reference: app.reference,
      path: `/portal/applications/${applicationId}`,
    });
  } else if (kind === 'student' && app.counselorId) {
    await enqueueNotification(ctx, app.counselorId, 'application_message_staff', {
      reference: app.reference,
      studentName: m.authorName,
      path: `/admin/applications/${applicationId}`,
    });
  }
  return {
    id: m.id,
    authorId: m.authorId,
    authorName: m.authorName,
    authorKind: m.authorKind,
    body: m.body,
    internal: m.isInternal,
    createdAt: iso(m.createdAt)!,
  };
};

// ───────────── الطلاب (للموظفين) ─────────────

export const listStudents = async (
  ctx: Ctx,
  q: AdminStudentsQuery,
): Promise<{ rows: StudentRow[]; total: number }> => {
  let base = ctx.trx
    .selectFrom('users as u')
    .leftJoin('studentProfiles as p', 'p.userId', 'u.id')
    .where('u.kind', '=', 'student');
  if (q.erasure === 'requested') {
    base = base.where('u.erasureRequestedAt', 'is not', null).where('u.erasedAt', 'is', null);
  }
  if (q.search) {
    const term = escapeLike(q.search);
    base = base.where((eb) =>
      eb.or([
        eb('u.fullName', 'ilike', term),
        eb('u.email', 'ilike', term),
        eb('u.phone', 'ilike', term),
      ]),
    );
  }
  const total = await base
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .executeTakeFirstOrThrow();
  const rows = await base
    .select([
      'u.id',
      'u.email',
      'u.fullName',
      'u.phone',
      'u.status',
      'u.createdAt',
      'u.erasureRequestedAt',
      'u.erasedAt',
      'p.nationality',
      sql<string>`(select count(*) from applications a where a.student_id = u.id)`.as(
        'applicationCount',
      ),
    ])
    .orderBy('u.createdAt', 'desc')
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .execute();
  return {
    rows: rows.map((r) => ({
      ...r,
      applicationCount: Number(r.applicationCount),
      createdAt: iso(r.createdAt)!,
      erasureRequestedAt: iso(r.erasureRequestedAt),
      erasedAt: iso(r.erasedAt),
    })),
    total: Number(total.n),
  };
};

export const getStudent = async (ctx: Ctx, id: string): Promise<StudentDetail> => {
  const profile = await getProfile(ctx, id);
  const [{ rows: applications }, documents] = await Promise.all([
    listApplications(ctx, { studentId: id, page: 1, pageSize: 100 }),
    listDocuments(ctx, { studentId: id }),
  ]);
  const user = await ctx.trx
    .selectFrom('users')
    .select(['emailVerifiedAt', 'status', 'erasureRequestedAt', 'erasedAt'])
    .where('id', '=', id)
    .executeTakeFirst();
  const account = {
    status: user?.status ?? 'disabled',
    emailVerified: !!user?.emailVerifiedAt,
    invitePending: await isInvitePending(ctx, id),
    erasureRequestedAt: iso(user?.erasureRequestedAt ?? null),
    erasedAt: iso(user?.erasedAt ?? null),
  };
  return { account, profile, applications, documents };
};
