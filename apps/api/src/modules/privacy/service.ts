import { sql } from 'kysely';
import type { StudentDataExport } from '@afaq/shared';
import { audit, type Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { enqueueNotification } from '../notifications/outbox.js';
import { verifyPassword } from '../identity/password.js';

const iso = (d: Date | string | null | undefined): string | null =>
  d ? new Date(d).toISOString() : null;

/** يحوّل التواريخ في صف إلى نص ISO (JSON ثابت الشكل) */
const plain = <T extends Record<string, unknown>>(row: T): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v]),
  );

const notFound = () => new AppError('NOT_FOUND', 404, 'العنصر غير موجود');

/**
 * نسخة بيانات الطالب. تعمل بسياق الفاعل (RLS): الطالب يرى ما يخصّه فقط،
 * والموظف يرى الكل فتُستثنى الملاحظات الداخلية صراحة.
 * الاستفسارات لا يقرؤها الطالب عبر RLS، فتُمرَّر قراءتها من سياق النظام (loadInquiries).
 */
export const exportStudentData = async (
  ctx: Ctx,
  studentId: string,
  loadInquiries: (email: string) => Promise<Record<string, unknown>[]>,
): Promise<StudentDataExport> => {
  const user = await ctx.trx
    .selectFrom('users')
    .select([
      'id',
      'email',
      'fullName',
      'phone',
      'locale',
      'createdAt',
      'emailVerifiedAt',
      'privacyAcceptedAt',
      'privacyVersion',
      'lastLoginAt',
      'totpEnabledAt',
      'erasedAt',
    ])
    .where('id', '=', studentId)
    .where('kind', '=', 'student')
    .executeTakeFirst();
  if (!user || user.erasedAt) throw notFound();

  const profile = await ctx.trx
    .selectFrom('studentProfiles')
    .selectAll()
    .where('userId', '=', studentId)
    .executeTakeFirst();
  const apps = await ctx.trx
    .selectFrom('applications')
    .select([
      'id',
      'reference',
      'programNameAr',
      'programNameEn',
      'programLevel',
      'universityNameAr',
      'universityNameEn',
      'countryCode',
      'intakeYear',
      'intakeMonth',
      'statement',
      'status',
      'submittedAt',
      'createdAt',
      'updatedAt',
    ])
    .where('studentId', '=', studentId)
    .orderBy('createdAt')
    .execute();
  const appIds = apps.map((a) => a.id);
  const [events, messages, postOffer] = appIds.length
    ? await Promise.all([
        ctx.trx
          .selectFrom('applicationEvents')
          .select([
            'applicationId',
            'actorKind',
            'actorName',
            'fromStatus',
            'toStatus',
            'note',
            'createdAt',
          ])
          .where('applicationId', 'in', appIds)
          .orderBy('id')
          .execute(),
        ctx.trx
          .selectFrom('applicationMessages')
          .select(['applicationId', 'authorKind', 'authorName', 'body', 'createdAt'])
          .where('applicationId', 'in', appIds)
          .where('isInternal', '=', false)
          .orderBy('createdAt')
          .execute(),
        ctx.trx
          .selectFrom('applicationPostOffer')
          .select([
            'applicationId',
            'depositAmount',
            'depositCurrency',
            'depositDueOn',
            'depositPaidOn',
            'casNumber',
            'casIssuedOn',
            'visaReference',
            'visaAppliedOn',
            'visaBiometricsOn',
            'visaDecisionOn',
          ])
          .where('applicationId', 'in', appIds)
          .execute(),
      ])
    : [[], [], []];
  const documents = await ctx.trx
    .selectFrom('documents')
    .select([
      'id',
      'applicationId',
      'category',
      'originalName',
      'mimeType',
      'sizeBytes',
      'sha256',
      'uploadedByKind',
      'createdAt',
    ])
    .where('studentId', '=', studentId)
    .orderBy('createdAt')
    .execute();
  const meetings = await ctx.trx
    .selectFrom('meetings')
    .select([
      'id',
      'counselorName',
      'startsAt',
      'endsAt',
      'meetingUrl',
      'topic',
      'status',
      'cancelReason',
      'bookedBy',
      'attendeeTimezone',
      'createdAt',
    ])
    .where('studentId', '=', studentId)
    .orderBy('startsAt')
    .execute();
  const telegram = await ctx.trx
    .selectFrom('telegramLinks')
    .select('userId')
    .where('userId', '=', studentId)
    .executeTakeFirst()
    .catch(() => undefined);

  const { totpEnabledAt, ...account } = user;
  delete (account as Partial<typeof user>).erasedAt;
  return {
    format: 'afaq-student-export',
    version: 1,
    generatedAt: new Date().toISOString(),
    account: {
      ...(plain(account) as Omit<
        StudentDataExport['account'],
        'telegramLinked' | 'twoFactorEnabled'
      >),
      telegramLinked: !!telegram,
      twoFactorEnabled: !!totpEnabledAt,
    },
    profile: profile ? plain(profile) : null,
    applications: apps.map((a) => ({
      ...plain(a),
      events: events
        .filter((e) => e.applicationId === a.id)
        .map(({ applicationId: _a, ...e }) => plain(e)),
      messages: messages
        .filter((m) => m.applicationId === a.id)
        .map(({ applicationId: _a, ...m }) => plain(m)),
      postOffer: (() => {
        const p = postOffer.find((x) => x.applicationId === a.id);
        if (!p) return null;
        return plain({ ...p, applicationId: undefined });
      })(),
    })),
    documents: documents.map(plain),
    meetings: meetings.map(plain),
    inquiries: await loadInquiries(user.email),
  };
};

/** استفسارات الطالب (بحسابه أو ببريده) مع رسائله هو فقط، بلا ملاحظات الموظفين */
export const loadStudentInquiries = async (
  ctx: Ctx,
  studentId: string,
  email: string,
): Promise<Record<string, unknown>[]> => {
  const rows = await ctx.trx
    .selectFrom('inquiries')
    .select([
      'id',
      'reference',
      'fullName',
      'email',
      'phone',
      'residenceCountry',
      'destination',
      'studyLevel',
      'message',
      'source',
      'status',
      'createdAt',
    ])
    .where((eb) => eb.or([eb('studentId', '=', studentId), eb('email', '=', email)]))
    .orderBy('createdAt')
    .execute();
  const ids = rows.map((r) => r.id);
  const notes = ids.length
    ? await ctx.trx
        .selectFrom('inquiryNotes')
        .select(['inquiryId', 'body', 'createdAt'])
        .where('inquiryId', 'in', ids)
        .where('authorId', 'is', null)
        .orderBy('createdAt')
        .execute()
    : [];
  return rows.map(({ id, ...r }) => ({
    ...plain(r),
    followUps: notes.filter((n) => n.inquiryId === id).map(({ inquiryId: _i, ...n }) => plain(n)),
  }));
};

/** حالة الخصوصية للطالب نفسه */
export const getPrivacyStatus = async (ctx: Ctx, studentId: string) => {
  const u = await ctx.trx
    .selectFrom('users')
    .select('erasureRequestedAt')
    .where('id', '=', studentId)
    .executeTakeFirst();
  return { erasureRequestedAt: iso(u?.erasureRequestedAt) };
};

/** الطالب يطلب حذف بياناته بعد تأكيد كلمة المرور؛ يعيد true إن كان طلباً جديداً */
export const requestErasure = async (
  ctx: Ctx,
  studentId: string,
  password: string,
): Promise<boolean> => {
  const u = await ctx.trx
    .selectFrom('users')
    .select(['passwordHash', 'erasureRequestedAt'])
    .where('id', '=', studentId)
    .executeTakeFirst();
  if (!u) throw notFound();
  if (!(await verifyPassword(u.passwordHash, password))) {
    throw new AppError('INVALID_PASSWORD', 400, 'كلمة المرور غير صحيحة');
  }
  if (u.erasureRequestedAt) return false;
  await ctx.trx
    .updateTable('users')
    .set({ erasureRequestedAt: sql`now()` })
    .where('id', '=', studentId)
    .execute();
  return true;
};

export const cancelErasureRequest = async (ctx: Ctx, studentId: string): Promise<void> => {
  await ctx.trx
    .updateTable('users')
    .set({ erasureRequestedAt: null })
    .where('id', '=', studentId)
    .execute();
};

/** ينبّه من يملك students.erase (ومدير النظام) بطلب حذف جديد. يعمل بفاعل system */
export const notifyErasureRequest = async (ctx: Ctx, studentId: string): Promise<void> => {
  const student = await ctx.trx
    .selectFrom('users')
    .select('fullName')
    .where('id', '=', studentId)
    .executeTakeFirstOrThrow();
  const recipients = await ctx.trx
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
        eb('rp.permission', '=', 'students.erase'),
      ]),
    )
    .execute();
  for (const r of recipients) {
    await enqueueNotification(ctx, r.id, 'erasure_requested_staff', {
      studentName: student.fullName,
      path: `/admin/students/${studentId}`,
    });
  }
};

/**
 * مسح البيانات الشخصية نهائياً (دالة erase_student في القاعدة)، بعد تأكيد الموظف ببريد الطالب.
 * يعيد مفاتيح الملفات لتُحذف من القرص بعد التزام المعاملة.
 */
export const eraseStudent = async (
  ctx: Ctx,
  studentId: string,
  confirmEmail: string,
): Promise<{ storageKey: string; keyId: string }[]> => {
  const u = await ctx.trx
    .selectFrom('users')
    .select(['email', 'erasedAt'])
    .where('id', '=', studentId)
    .where('kind', '=', 'student')
    .executeTakeFirst();
  if (!u || u.erasedAt) throw notFound();
  if (u.email.toLowerCase() !== confirmEmail.toLowerCase()) {
    throw new AppError('CONFIRMATION_MISMATCH', 400, 'البريد المكتوب لا يطابق بريد الطالب');
  }
  const { rows } = await sql<{ k: string; i: string }>`
    select e.storage_key as k, e.key_id as i from erase_student(${studentId}::uuid) e`.execute(
    ctx.trx,
  );
  return rows.map((r) => ({ storageKey: r.k, keyId: r.i }));
};

/** تسجيل تنزيل نسخة البيانات في التدقيق */
export const auditExport = (ctx: Ctx, studentId: string) =>
  audit(ctx, { action: 'export', entity: 'student_data', entityId: studentId });
