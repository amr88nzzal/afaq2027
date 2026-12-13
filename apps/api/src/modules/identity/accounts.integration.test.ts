import { pino } from 'pino';
import request from 'supertest';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { createDb, type Db } from '../../db/index.js';
import { withActor } from '../../db/context.js';
import { startTestPg, type TestPg } from '../../test/pg.js';
import { createSecretBox } from '../../shared/secrets.js';
import { processOutboxBatch } from '../notifications/outbox.js';
import { handleTelegramUpdate } from '../notifications/telegram.js';
import { createMemoryTransport, type TelegramApi } from '../notifications/transports.js';
import { hashPassword } from './password.js';
import { currentStep, hotp } from './totp.js';

const PASSWORD = 'Strong-Pass-2027!';
const NEW_PASSWORD = 'Another-Pass-2028!';
const KEYS = `k1:${Buffer.alloc(32, 7).toString('base64')}`;
const PUBLIC_URL = 'https://afaq.test';

let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;
const mail = createMemoryTransport();
const telegramCalls: { method: string; params: Record<string, unknown> }[] = [];
const telegram: TelegramApi = {
  call: async <T>(method: string, params: Record<string, unknown> = {}) => {
    telegramCalls.push({ method, params });
    return true as T;
  },
};
const logger = pino({ level: 'silent' });

/** يرسل كل المستحق في الطابور (حتى المؤجَّل) ويعيد البريد المرسل في هذه الدفعة */
const flush = async () => {
  const before = mail.sent.length;
  await owner
    .updateTable('notificationOutbox')
    .set({ nextAttemptAt: new Date(0) })
    .where('status', '=', 'pending')
    .execute();
  while (
    (await processOutboxBatch({ db: appDb, logger, mail, telegram, publicUrl: PUBLIC_URL })) > 0
  ) {
    /* حتى يفرغ */
  }
  return mail.sent.slice(before);
};
const tokenFrom = (text: string, page: string): string => {
  const m = new RegExp(`${PUBLIC_URL}${page}#token=([A-Za-z0-9_-]+)`).exec(text);
  expect(m, `link to ${page} in mail`).toBeTruthy();
  return m![1]!;
};

const createStaff = async (email: string, roleKey: string) => {
  const user = await owner
    .insertInto('users')
    .values({
      kind: 'staff',
      email,
      fullName: email.split('@')[0]!,
      phone: null,
      passwordHash: await hashPassword(PASSWORD),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const role = await owner
    .selectFrom('roles')
    .select('id')
    .where('key', '=', roleKey)
    .executeTakeFirstOrThrow();
  await owner.insertInto('userRoles').values({ userId: user.id, roleId: role.id }).execute();
  return user.id;
};

const staffLogin = async (email: string) => {
  const res = await request(app)
    .post('/api/v1/auth/staff/login')
    .send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return res.body.data as { accessToken?: string; mfaRequired?: boolean; mfaToken?: string };
};
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

/** رمز صالح لخطوة لاحقة (لا يتكرر مع رمز سابق في الاختبار نفسه) */
const codeAt = (secret: string, offset: number) => hotp(secret, currentStep() + offset);

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
  appDb = createDb(pgEnv.appUrl, 5);
  app = createApp({
    logger,
    identity: {
      db: appDb,
      cookieSecure: false,
      telegramBotUsername: 'afaq_test_bot',
      settings: {
        jwtSecret: 'x'.repeat(40),
        accessTtlSeconds: 300,
        refreshTtlDays: 7,
        requireAdminTotp: true,
        secretBox: createSecretBox(KEYS),
      },
      loginRateLimit: { windowMs: 60_000, max: 10_000 },
    },
  });
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
});

beforeEach(() => {
  telegramCalls.length = 0;
});

describe('تسجيل الطالب وتأكيد البريد', () => {
  it('التسجيل يشترط الموافقة على الخصوصية ويحفظ الإصدار واللغة', async () => {
    const no = await request(app)
      .post('/api/v1/auth/student/register')
      .send({ fullName: 'نورة', email: 'noura@afaq.test', password: PASSWORD });
    expect(no.status).toBe(400);

    const res = await request(app).post('/api/v1/auth/student/register').send({
      fullName: 'Noura',
      email: 'noura@afaq.test',
      password: PASSWORD,
      acceptPrivacy: true,
      locale: 'en',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({
      emailVerified: false,
      locale: 'en',
      totpEnabled: false,
    });
    const row = await owner
      .selectFrom('users')
      .select(['privacyVersion', 'privacyAcceptedAt', 'locale'])
      .where('email', '=', 'noura@afaq.test')
      .executeTakeFirstOrThrow();
    expect(row.privacyVersion).toBe('2026-12');
    expect(row.privacyAcceptedAt).toBeTruthy();
  });

  it('بريد التأكيد بالإنجليزية، والرابط يؤكد مرة واحدة، والتقديم ممنوع قبله', async () => {
    const sent = await flush();
    const msg = sent.find((m) => m.to === 'noura@afaq.test');
    expect(msg?.subject).toMatch(/Confirm your email/);
    expect(msg?.html).toContain('dir="ltr"');
    const token = tokenFrom(msg!.text, '/verify-email');

    // التوكن لا يُخزَّن كما هو، والرابط يُحذف من الطابور بعد الإرسال
    const stored = await owner.selectFrom('accountTokens').select('tokenHash').execute();
    expect(stored.some((r) => r.tokenHash === token)).toBe(false);
    const outbox = await owner
      .selectFrom('notificationOutbox')
      .select('payload')
      .where('template', '=', 'email_verify')
      .executeTakeFirstOrThrow();
    expect(outbox.payload).not.toHaveProperty('path');

    // طالب غير مؤكَّد لا يقدّم
    const login = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'noura@afaq.test', password: PASSWORD });
    const t = login.body.data.accessToken as string;
    const uni = await withActor(owner, { kind: 'system' }, async ({ trx }) => {
      const u = await trx
        .insertInto('universities')
        .values({
          countryCode: 'GB',
          slug: 'acc-uni',
          nameAr: 'جامعة',
          nameEn: 'Uni',
          isPublished: true,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return trx
        .insertInto('programs')
        .values({
          universityId: u.id,
          slug: 'acc-p',
          nameAr: 'تخصص',
          nameEn: 'Program',
          level: 'master',
          field: 'business',
          isPublished: true,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
    });
    await request(app)
      .put('/api/v1/portal/profile')
      .set(bearer(t))
      .send({
        fullName: 'Noura',
        phone: '+966500000000',
        dateOfBirth: '2004-01-01',
        nationality: 'SA',
        educationLevel: 'bachelor',
      })
      .expect(200);
    const draft = await request(app)
      .post('/api/v1/portal/applications')
      .set(bearer(t))
      .send({ programId: uni.id, intakeYear: 2027, intakeMonth: 9 });
    expect(draft.status).toBe(201);
    const blocked = await request(app)
      .post(`/api/v1/portal/applications/${draft.body.data.id}/submit`)
      .set(bearer(t));
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    await request(app).post('/api/v1/auth/email/verify').send({ token }).expect(204);
    const again = await request(app).post('/api/v1/auth/email/verify').send({ token });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_TOKEN');

    const me = await request(app).get('/api/v1/auth/me').set(bearer(t));
    expect(me.body.data.emailVerified).toBe(true);
    await request(app)
      .post(`/api/v1/portal/applications/${draft.body.data.id}/submit`)
      .set(bearer(t))
      .expect(204);
    // إعادة الإرسال بعد التأكيد مرفوضة
    const resend = await request(app).post('/api/v1/auth/email/resend').set(bearer(t));
    expect(resend.status).toBe(409);
  });

  it('إعادة إرسال التأكيد: مرة كل دقيقة، والرابط القديم يبطل', async () => {
    const reg = await request(app).post('/api/v1/auth/student/register').send({
      fullName: 'خالد',
      email: 'khalid@afaq.test',
      password: PASSWORD,
      acceptPrivacy: true,
    });
    const t = reg.body.data.accessToken as string;
    const first = tokenFrom(
      (await flush()).find((m) => m.to === 'khalid@afaq.test')!.text,
      '/verify-email',
    );
    const tooSoon = await request(app).post('/api/v1/auth/email/resend').set(bearer(t));
    expect(tooSoon.status).toBe(429);
    await owner
      .updateTable('accountTokens')
      .set({ createdAt: new Date(Date.now() - 120_000) })
      .execute();
    await request(app).post('/api/v1/auth/email/resend').set(bearer(t)).expect(204);
    const second = tokenFrom(
      (await flush()).find((m) => m.to === 'khalid@afaq.test')!.text,
      '/verify-email',
    );
    expect(second).not.toBe(first);
    expect(
      (await request(app).post('/api/v1/auth/email/verify').send({ token: first })).status,
    ).toBe(400);
    await request(app).post('/api/v1/auth/email/verify').send({ token: second }).expect(204);
  });
});

describe('استعادة كلمة المرور', () => {
  it('الرد نفسه للحساب الموجود وغير الموجود، والنوع الخاطئ لا يرسل شيئاً', async () => {
    const a = await request(app)
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'nobody@afaq.test', kind: 'student' });
    const b = await request(app)
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'khalid@afaq.test', kind: 'staff' });
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    expect(a.body).toEqual(b.body);
    expect(await flush()).toHaveLength(0);
  });

  it('الرابط يعيّن كلمة جديدة مرة واحدة، يفك القفل، ويبطل الجلسات', async () => {
    const login = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'khalid@afaq.test', password: PASSWORD });
    const cookie = (login.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    await owner
      .updateTable('users')
      .set({ lockedUntil: new Date(Date.now() + 600_000) })
      .where('email', '=', 'khalid@afaq.test')
      .execute();
    await owner
      .updateTable('accountTokens')
      .set({ createdAt: new Date(Date.now() - 120_000) })
      .execute();

    await request(app)
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'Khalid@afaq.test', kind: 'student' })
      .expect(202);
    // طلب ثانٍ فوري لا يرسل بريداً آخر
    await request(app)
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'khalid@afaq.test', kind: 'student' })
      .expect(202);
    const sent = (await flush()).filter((m) => m.to === 'khalid@afaq.test');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toContain('استعادة كلمة المرور');
    expect(sent[0]!.html).toContain('dir="rtl"');
    const token = tokenFrom(sent[0]!.text, '/reset-password');

    const weak = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ token, password: 'qwertyuiop' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('WEAK_PASSWORD');
    // رفض كلمة المرور لا يستهلك الرابط
    await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ token, password: NEW_PASSWORD })
      .expect(204);
    const reuse = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ token, password: NEW_PASSWORD });
    expect(reuse.body.error.code).toBe('INVALID_TOKEN');

    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(
      401,
    );
    await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'khalid@afaq.test', password: NEW_PASSWORD })
      .expect(200);
    const notice = (await flush()).find((m) => m.to === 'khalid@afaq.test');
    expect(notice?.subject).toContain('تغيّرت كلمة المرور');
    const audit = await owner
      .selectFrom('auditLogs')
      .select('action')
      .where('action', 'like', 'password_reset%')
      .execute();
    expect(audit.map((r) => r.action)).toEqual(
      expect.arrayContaining(['password_reset_requested', 'password_reset_completed']),
    );
  });

  it('الرابط المنتهي مرفوض', async () => {
    await owner
      .updateTable('accountTokens')
      .set({ createdAt: new Date(Date.now() - 120_000) })
      .execute();
    await request(app)
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'khalid@afaq.test', kind: 'student' })
      .expect(202);
    const token = tokenFrom((await flush())[0]!.text, '/reset-password');
    await owner
      .updateTable('accountTokens')
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where('purpose', '=', 'password_reset')
      .execute();
    const res = await request(app)
      .post('/api/v1/auth/password/reset')
      .send({ token, password: 'Third-Pass-2029!' });
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });
});

describe('دعوة الطلاب', () => {
  let counselorToken: string;
  let studentId: string;

  it('المستشار يدعو طالباً، والمشاهد لا يستطيع، والبريد المكرر مرفوض', async () => {
    await createStaff('counselor@afaq.test', 'counselor');
    await createStaff('viewer@afaq.test', 'viewer');
    counselorToken = (await staffLogin('counselor@afaq.test')).accessToken!;
    const viewer = (await staffLogin('viewer@afaq.test')).accessToken!;
    const body = { fullName: 'ليلى', email: 'layla@afaq.test', locale: 'ar' };
    expect(
      (await request(app).post('/api/v1/admin/students/invite').set(bearer(viewer)).send(body))
        .status,
    ).toBe(403);
    const res = await request(app)
      .post('/api/v1/admin/students/invite')
      .set(bearer(counselorToken))
      .send(body);
    expect(res.status).toBe(201);
    studentId = res.body.data.id;
    const dup = await request(app)
      .post('/api/v1/admin/students/invite')
      .set(bearer(counselorToken))
      .send(body);
    expect(dup.status).toBe(409);

    const detail = await request(app)
      .get(`/api/v1/admin/students/${studentId}`)
      .set(bearer(counselorToken));
    expect(detail.body.data.account).toEqual({
      status: 'active',
      emailVerified: false,
      erasureRequestedAt: null,
      erasedAt: null,
      invitePending: true,
    });
    // لا يدخل بأي كلمة قبل القبول
    const login = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'layla@afaq.test', password: PASSWORD });
    expect(login.status).toBe(401);
  });

  it('قبول الدعوة يشترط الخصوصية، ويؤكد البريد، ويصدر جلسة، ولا يُقبل مرتين', async () => {
    const msg = (await flush()).find((m) => m.to === 'layla@afaq.test');
    expect(msg?.subject).toContain('دعوة');
    const first = tokenFrom(msg!.text, '/invite');

    // إعادة الإرسال تبطل الرابط الأول
    await owner
      .updateTable('accountTokens')
      .set({ createdAt: new Date(Date.now() - 120_000) })
      .execute();
    await request(app)
      .post(`/api/v1/admin/students/${studentId}/invite`)
      .set(bearer(counselorToken))
      .expect(204);
    const token = tokenFrom(
      (await flush()).find((m) => m.to === 'layla@afaq.test')!.text,
      '/invite',
    );
    const old = await request(app)
      .post('/api/v1/auth/invite/accept')
      .send({ token: first, password: PASSWORD, acceptPrivacy: true });
    expect(old.body.error.code).toBe('INVALID_TOKEN');

    const noPrivacy = await request(app)
      .post('/api/v1/auth/invite/accept')
      .send({ token, password: PASSWORD });
    expect(noPrivacy.status).toBe(400);
    const res = await request(app)
      .post('/api/v1/auth/invite/accept')
      .send({ token, password: PASSWORD, acceptPrivacy: true });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ kind: 'student', emailVerified: true });
    const again = await request(app)
      .post('/api/v1/auth/invite/accept')
      .send({ token, password: PASSWORD, acceptPrivacy: true });
    expect(again.body.error.code).toBe('INVALID_TOKEN');

    const detail = await request(app)
      .get(`/api/v1/admin/students/${studentId}`)
      .set(bearer(counselorToken));
    expect(detail.body.data.account).toEqual({
      status: 'active',
      emailVerified: true,
      erasureRequestedAt: null,
      erasedAt: null,
      invitePending: false,
    });
    const resend = await request(app)
      .post(`/api/v1/admin/students/${studentId}/invite`)
      .set(bearer(counselorToken));
    expect(resend.body.error.code).toBe('INVITE_NOT_PENDING');
  });
});

describe('فصل الموظفين عن الطلاب', () => {
  let managerToken: string;
  let counselor: string;
  let viewer: string;
  let layla: string;
  let staffId: string;

  it('شاشة الموظفين لا تعرض الطلاب ولا تعدّلهم ولو طُلب kind=student', async () => {
    // دور غير مدير يملك إدارة الموظفين (المدير يحتاج TOTP في هذا الاختبار)
    const role = await owner
      .insertInto('roles')
      .values({ key: 'staff_manager', nameAr: 'مدير موظفين', nameEn: 'Staff manager' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await owner
      .insertInto('rolePermissions')
      .values(['users.read', 'users.manage'].map((permission) => ({ roleId: role.id, permission })))
      .execute();
    staffId = await createStaff('manager@afaq.test', 'staff_manager');
    managerToken = (await staffLogin('manager@afaq.test')).accessToken!;
    counselor = (await staffLogin('counselor@afaq.test')).accessToken!;
    viewer = (await staffLogin('viewer@afaq.test')).accessToken!;
    const student = await owner
      .selectFrom('users')
      .select('id')
      .where('email', '=', 'layla@afaq.test')
      .executeTakeFirstOrThrow();
    layla = student.id;

    for (const q of ['', '?kind=student', '?search=layla']) {
      const res = await request(app).get(`/api/v1/admin/users${q}`).set(bearer(managerToken));
      expect(res.status).toBe(200);
      expect(res.body.data.every((u: { kind: string }) => u.kind === 'staff')).toBe(true);
      expect(res.body.data.some((u: { email: string }) => u.email === 'layla@afaq.test')).toBe(
        false,
      );
    }
    const patch = await request(app)
      .patch(`/api/v1/admin/users/${layla}`)
      .set(bearer(managerToken))
      .send({ status: 'disabled' });
    expect(patch.status).toBe(404);
    const reset = await request(app)
      .post(`/api/v1/admin/users/${layla}/reset-password`)
      .set(bearer(managerToken));
    expect(reset.status).toBe(404);
    // المستشار لا يملك users.read
    expect((await request(app).get('/api/v1/admin/users').set(bearer(counselor))).status).toBe(403);
  });

  it('تعطيل الطالب من شاشة الطلاب يُنهي جلساته، ويُسجَّل، ولا يمس الموظفين', async () => {
    const login = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'layla@afaq.test', password: PASSWORD });
    expect(login.status).toBe(200);
    const studentToken = login.body.data.accessToken as string;
    const cookie = (login.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;

    // المشاهد لا يملك students.manage
    await request(app)
      .patch(`/api/v1/admin/students/${layla}/status`)
      .set(bearer(viewer))
      .send({ status: 'disabled' })
      .expect(403);
    // مدخل غير صالح
    await request(app)
      .patch(`/api/v1/admin/students/${layla}/status`)
      .set(bearer(counselor))
      .send({ status: 'deleted' })
      .expect(400);
    // حساب موظف عبر مسار الطلاب: غير موجود
    await request(app)
      .patch(`/api/v1/admin/students/${staffId}/status`)
      .set(bearer(counselor))
      .send({ status: 'disabled' })
      .expect(404);

    await request(app)
      .patch(`/api/v1/admin/students/${layla}/status`)
      .set(bearer(counselor))
      .send({ status: 'disabled' })
      .expect(204);
    await request(app).get('/api/v1/auth/me').set(bearer(studentToken)).expect(401);
    const refresh = await request(app).post('/api/v1/auth/refresh').set('cookie', cookie);
    expect(refresh.status).toBe(401);
    const again = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'layla@afaq.test', password: PASSWORD });
    expect(again.status).toBe(401);
    const detail = await request(app).get(`/api/v1/admin/students/${layla}`).set(bearer(counselor));
    expect(detail.body.data.account.status).toBe('disabled');

    const logs = await owner
      .selectFrom('auditLogs')
      .select(['action', 'entity'])
      .where('entityId', '=', layla)
      .where('action', '=', 'update')
      .execute();
    expect(logs.length).toBeGreaterThan(0);

    await request(app)
      .patch(`/api/v1/admin/students/${layla}/status`)
      .set(bearer(counselor))
      .send({ status: 'active' })
      .expect(204);
    await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'layla@afaq.test', password: PASSWORD })
      .expect(200);
  });
});

describe('التحقق الثنائي (TOTP)', () => {
  let adminId: string;
  let secret: string;
  let recovery: string[];

  it('مدير النظام بلا TOTP لا يعمل إلا الإعداد', async () => {
    adminId = await createStaff('admin@afaq.test', 'admin');
    const t = (await staffLogin('admin@afaq.test')).accessToken!;
    const me = await request(app).get('/api/v1/auth/me').set(bearer(t));
    expect(me.body.data.mfaSetupRequired).toBe(true);
    const users = await request(app).get('/api/v1/admin/users').set(bearer(t));
    expect(users.status).toBe(403);
    expect(users.body.error.code).toBe('MFA_SETUP_REQUIRED');

    const setup = await request(app).post('/api/v1/account/totp/setup').set(bearer(t));
    expect(setup.status).toBe(200);
    secret = setup.body.data.secret;
    expect(setup.body.data.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
    expect(setup.body.data.qrSvg).toContain('<svg');
    // السر مشفّر في القاعدة ومستثنى من سجل التدقيق
    const row = await owner
      .selectFrom('users')
      .select('totpSecret')
      .where('id', '=', adminId)
      .executeTakeFirstOrThrow();
    expect(row.totpSecret).toMatch(/^k1:/);
    expect(row.totpSecret).not.toContain(secret);
    const logs = await owner
      .selectFrom('auditLogs')
      .select(sql<string>`coalesce(after::text, '')`.as('a'))
      .execute();
    expect(logs.some((l) => l.a.includes('totp_secret'))).toBe(false);

    expect(
      (
        await request(app)
          .post('/api/v1/account/totp/enable')
          .set(bearer(t))
          .send({ code: '000000' })
      ).status,
    ).toBe(400);
    const en = await request(app)
      .post('/api/v1/account/totp/enable')
      .set(bearer(t))
      .send({ code: codeAt(secret, 0) });
    expect(en.status).toBe(200);
    recovery = en.body.data.codes;
    expect(recovery).toHaveLength(10);
    expect((await request(app).get('/api/v1/admin/users').set(bearer(t))).status).toBe(200);
    // مدير النظام لا يوقفه
    const off = await request(app)
      .post('/api/v1/account/totp/disable')
      .set(bearer(t))
      .send({ password: PASSWORD, code: codeAt(secret, 1) });
    expect(off.body.error.code).toBe('TOTP_REQUIRED');
    const notice = (await flush()).find((m) => m.to === 'admin@afaq.test');
    expect(notice?.subject).toContain('فُعّل التحقق الثنائي');
  });

  it('الدخول يطلب الرمز، والرمز نفسه لا يُستعمل مرتين، ورمز الاسترداد لمرة واحدة', async () => {
    const step1 = await staffLogin('admin@afaq.test');
    expect(step1.mfaRequired).toBe(true);
    expect(step1.accessToken).toBeUndefined();
    // توكن الخطوة لا يصلح للوصول
    expect((await request(app).get('/api/v1/auth/me').set(bearer(step1.mfaToken!))).status).toBe(
      401,
    );

    const wrong = await request(app)
      .post('/api/v1/auth/staff/login/totp')
      .send({ mfaToken: step1.mfaToken, code: '123456' });
    expect(wrong.body.error.code).toBe('INVALID_CODE');
    const code = codeAt(secret, 1);
    const ok = await request(app)
      .post('/api/v1/auth/staff/login/totp')
      .send({ mfaToken: step1.mfaToken, code });
    expect(ok.status).toBe(200);
    expect(ok.body.data.user.totpEnabled).toBe(true);
    const replay = await request(app)
      .post('/api/v1/auth/staff/login/totp')
      .send({ mfaToken: step1.mfaToken, code });
    expect(replay.body.error.code).toBe('INVALID_CODE');

    const step2 = await staffLogin('admin@afaq.test');
    const rc = await request(app)
      .post('/api/v1/auth/staff/login/totp')
      .send({ mfaToken: step2.mfaToken, code: recovery[0]!.toUpperCase() });
    expect(rc.status).toBe(200);
    const rcAgain = await request(app)
      .post('/api/v1/auth/staff/login/totp')
      .send({ mfaToken: step2.mfaToken, code: recovery[0] });
    expect(rcAgain.body.error.code).toBe('INVALID_CODE');
    const overview = await request(app)
      .get('/api/v1/account/totp')
      .set(bearer(rc.body.data.accessToken));
    expect(overview.body.data).toEqual({ available: true, enabled: true, recoveryCodesLeft: 9 });
  });

  it('الرموز الخاطئة تقفل الحساب كما في كلمة المرور', async () => {
    await owner.updateTable('users').set({ failedLogins: 0 }).where('id', '=', adminId).execute();
    const step = await staffLogin('admin@afaq.test');
    let last = 0;
    for (let i = 0; i < 10; i++) {
      last = (
        await request(app)
          .post('/api/v1/auth/staff/login/totp')
          .send({ mfaToken: step.mfaToken, code: '000001' })
      ).status;
    }
    expect(last).toBe(400);
    const locked = await request(app)
      .post('/api/v1/auth/staff/login/totp')
      .send({ mfaToken: step.mfaToken, code: codeAt(secret, 1) });
    expect(locked.status).toBe(423);
    await owner
      .updateTable('users')
      .set({ lockedUntil: null, failedLogins: 0 })
      .where('id', '=', adminId)
      .execute();
  });

  it('موظف غير مدير يفعّله ويوقفه بكلمة المرور ورمز حالي', async () => {
    const t = (await staffLogin('viewer@afaq.test')).accessToken!;
    const s = (await request(app).post('/api/v1/account/totp/setup').set(bearer(t))).body.data
      .secret as string;
    await request(app)
      .post('/api/v1/account/totp/enable')
      .set(bearer(t))
      .send({ code: codeAt(s, 0) })
      .expect(200);
    const bad = await request(app)
      .post('/api/v1/account/totp/disable')
      .set(bearer(t))
      .send({ password: 'wrong-password', code: codeAt(s, 1) });
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
    await request(app)
      .post('/api/v1/account/totp/disable')
      .set(bearer(t))
      .send({ password: PASSWORD, code: codeAt(s, 1) })
      .expect(204);
    expect((await staffLogin('viewer@afaq.test')).accessToken).toBeTruthy();
  });

  it('الطالب لا يصل إلى إعداد TOTP', async () => {
    const login = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'layla@afaq.test', password: PASSWORD });
    const res = await request(app)
      .post('/api/v1/account/totp/setup')
      .set(bearer(login.body.data.accessToken));
    expect(res.status).toBe(403);
  });
});

describe('تيليجرام والإشعارات', () => {
  it('ربط الحساب برمز من البوابة، ثم إشعار الحالة يصل بريداً وتيليجرام', async () => {
    const login = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'layla@afaq.test', password: PASSWORD });
    const t = login.body.data.accessToken as string;
    const status = await request(app).get('/api/v1/account/telegram').set(bearer(t));
    expect(status.body.data).toMatchObject({ available: true, linked: false });
    const link = await request(app).post('/api/v1/account/telegram/link').set(bearer(t));
    expect(link.status).toBe(201);
    expect(link.body.data.url).toBe(`https://t.me/afaq_test_bot?start=${link.body.data.code}`);

    // رمز خاطئ ومحادثة جماعية لا تربطان
    await handleTelegramUpdate(appDb, telegram, {
      update_id: 1,
      message: { text: '/start WRONGCODE1', chat: { id: 555, type: 'private' } },
    });
    await handleTelegramUpdate(appDb, telegram, {
      update_id: 2,
      message: { text: `/start ${link.body.data.code}`, chat: { id: 556, type: 'group' } },
    });
    expect(
      (await request(app).get('/api/v1/account/telegram').set(bearer(t))).body.data.linked,
    ).toBe(false);
    await handleTelegramUpdate(appDb, telegram, {
      update_id: 3,
      message: {
        text: `/start ${link.body.data.code}`,
        chat: { id: 777, type: 'private' },
        from: { username: 'layla' },
      },
    });
    expect(telegramCalls.at(-1)?.params['text']).toContain('تم ربط حسابك');
    expect(
      (await request(app).get('/api/v1/account/telegram').set(bearer(t))).body.data,
    ).toMatchObject({ linked: true, username: 'layla' });
    // الرمز وحده (ملصوقاً دون /start) يربط أيضاً
    const again = await request(app).post('/api/v1/account/telegram/link').set(bearer(t));
    await handleTelegramUpdate(appDb, telegram, {
      update_id: 31,
      message: {
        text: again.body.data.code,
        chat: { id: 777, type: 'private' },
        from: { username: 'layla' },
      },
    });
    expect(telegramCalls.at(-1)?.params['text']).toContain('تم ربط حسابك');
    // الرمز لمرة واحدة
    await handleTelegramUpdate(appDb, telegram, {
      update_id: 4,
      message: { text: `/start ${link.body.data.code}`, chat: { id: 888, type: 'private' } },
    });
    expect(telegramCalls.at(-1)?.params['text']).toContain('غير صالح');

    // طلب مقدَّم نيابةً عنها ثم تغيير حالته
    const counselor = (await staffLogin('counselor@afaq.test')).accessToken!;
    const studentId = login.body.data.user.id as string;
    const program = await owner.selectFrom('programs').select('id').executeTakeFirstOrThrow();
    const created = await request(app)
      .post(`/api/v1/admin/students/${studentId}/applications`)
      .set(bearer(counselor))
      .send({ programId: program.id, intakeYear: 2027, intakeMonth: 9 });
    expect(created.status).toBe(201);
    const appId = created.body.data.id as string;
    await flush();
    telegramCalls.length = 0;
    await request(app)
      .post(`/api/v1/admin/applications/${appId}/status`)
      .set(bearer(counselor))
      .send({ status: 'under_review', note: 'ملاحظة سرية لا تُرسل' })
      .expect(204);
    const sent = await flush();
    const email = sent.find((m) => m.to === 'layla@afaq.test');
    expect(email?.subject).toContain('قيد المراجعة');
    expect(email?.text).toContain(`${PUBLIC_URL}/portal/applications/${appId}`);
    expect(email?.text).not.toContain('ملاحظة سرية');
    const tg = telegramCalls.find((c) => c.method === 'sendMessage');
    expect(tg?.params['chat_id']).toBe('777');
    expect(String(tg?.params['text'])).toContain('قيد المراجعة');

    // ملاحظة داخلية لا تُشعر، والرسالة العادية تُشعر الطالب، ورسالة الطالب تُشعر المستشار المسند
    await request(app)
      .post(`/api/v1/admin/applications/${appId}/messages`)
      .set(bearer(counselor))
      .send({ body: 'داخلي', internal: true })
      .expect(201);
    expect(await flush()).toHaveLength(0);
    await request(app)
      .post(`/api/v1/admin/applications/${appId}/messages`)
      .set(bearer(counselor))
      .send({ body: 'مرحباً' })
      .expect(201);
    expect((await flush()).map((m) => m.to)).toEqual(['layla@afaq.test']);
    const counselorId = (await request(app).get('/api/v1/auth/me').set(bearer(counselor))).body.data
      .id;
    await request(app)
      .patch(`/api/v1/admin/applications/${appId}/assign`)
      .set(bearer(counselor))
      .send({ counselorId })
      .expect(204);
    await request(app)
      .post(`/api/v1/portal/applications/${appId}/messages`)
      .set(bearer(t))
      .send({ body: 'شكراً' })
      .expect(201);
    const toStaff = await flush();
    expect(toStaff.map((m) => m.to)).toEqual(['counselor@afaq.test']);
    expect(toStaff[0]!.text).toContain(`${PUBLIC_URL}/admin/applications/${appId}`);

    await request(app).delete('/api/v1/account/telegram').set(bearer(t)).expect(204);
    expect(
      (await request(app).get('/api/v1/account/telegram').set(bearer(t))).body.data.linked,
    ).toBe(false);
  });

  it('فشل الإرسال يعاد بتأخير متزايد ثم يتوقف', async () => {
    const failing = {
      send: async () => {
        throw new Error('smtp down');
      },
    };
    const user = await owner
      .selectFrom('users')
      .select('id')
      .where('email', '=', 'layla@afaq.test')
      .executeTakeFirstOrThrow();
    await withActor(owner, { kind: 'system' }, ({ trx }) =>
      trx
        .insertInto('notificationOutbox')
        .values({ userId: user.id, channel: 'email', template: 'password_changed', payload: '{}' })
        .execute(),
    );
    for (let i = 0; i < 6; i++) {
      await owner
        .updateTable('notificationOutbox')
        .set({ nextAttemptAt: new Date(0) })
        .where('status', '=', 'pending')
        .execute();
      await processOutboxBatch({ db: appDb, logger, mail: failing, publicUrl: PUBLIC_URL });
    }
    const row = await owner
      .selectFrom('notificationOutbox')
      .select(['status', 'attempts', 'lastError'])
      .where('template', '=', 'password_changed')
      .orderBy('createdAt', 'desc')
      .executeTakeFirstOrThrow();
    expect(row).toMatchObject({ status: 'failed', attempts: 6, lastError: 'smtp down' });
  });

  it('RLS: الطالب لا يقرأ الطابور ولا التوكنات ولا ربط غيره', async () => {
    const user = await owner
      .selectFrom('users')
      .select('id')
      .where('email', '=', 'layla@afaq.test')
      .executeTakeFirstOrThrow();
    const counts = await withActor(
      appDb,
      { kind: 'student', userId: user.id },
      async ({ trx }) => ({
        outbox: (await trx.selectFrom('notificationOutbox').select('id').execute()).length,
        tokens: (await trx.selectFrom('accountTokens').select('id').execute()).length,
        codes: (await trx.selectFrom('totpRecoveryCodes').select('id').execute()).length,
      }),
    );
    expect(counts).toEqual({ outbox: 0, tokens: 0, codes: 0 });
  });
});
