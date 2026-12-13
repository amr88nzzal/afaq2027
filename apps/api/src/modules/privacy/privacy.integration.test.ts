import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pino } from 'pino';
import request from 'supertest';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { createDb, type Db } from '../../db/index.js';
import { createLocalFileStore } from '../../shared/files.js';
import { startTestPg, type TestPg } from '../../test/pg.js';
import { hashPassword } from '../identity/password.js';

const PASSWORD = 'Strong-Pass-2027!';
const KEYS = `k1:${Buffer.alloc(32, 9).toString('base64')}`;
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(200, 0x41)]);

let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;
let uploadDir: string;
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
const as = (who: string) => ({ authorization: `Bearer ${tokens[who]}` });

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

const login = async (email: string, kind: 'staff' | 'student' = 'staff') => {
  const res = await request(app)
    .post(`/api/v1/auth/${kind}/login`)
    .send({ email, password: PASSWORD });
  return res;
};

const registerStudent = async (key: string, fullName: string, phone: string) => {
  const res = await request(app)
    .post('/api/v1/auth/student/register')
    .send({
      fullName,
      email: `${key}@afaq.test`,
      password: PASSWORD,
      phone,
      acceptPrivacy: true,
    });
  expect(res.status).toBe(201);
  tokens[key] = (await login(`${key}@afaq.test`, 'student')).body.data.accessToken;
  const me = await request(app).get('/api/v1/auth/me').set(as(key));
  ids[key] = me.body.data.id;
};

const seedApplication = async (student: string) =>
  (
    await owner
      .insertInto('applications')
      .values({
        studentId: ids[student]!,
        programId: null,
        programNameAr: 'إدارة أعمال',
        programNameEn: 'MBA',
        programLevel: 'master',
        universityNameAr: 'ليدز',
        universityNameEn: 'Leeds',
        countryCode: 'GB',
        intakeYear: 2027,
        intakeMonth: 9,
        status: 'cas_issued',
        statement: 'بياني الشخصي السري',
        submittedAt: new Date(),
      })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
  appDb = createDb(pgEnv.appUrl, 5);
  uploadDir = await mkdtemp(path.join(tmpdir(), 'afaq-privacy-'));
  app = createApp({
    logger: pino({ level: 'silent' }),
    identity: {
      db: appDb,
      cookieSecure: false,
      settings: { jwtSecret: 'x'.repeat(40), accessTtlSeconds: 300, refreshTtlDays: 7 },
      loginRateLimit: { windowMs: 60_000, max: 10_000 },
    },
    files: createLocalFileStore(uploadDir, KEYS),
  });
  ids['admin'] = await createStaff('admin@afaq.test', 'admin');
  ids['counselor'] = await createStaff('counselor@afaq.test', 'counselor');
  tokens['admin'] = (await login('admin@afaq.test')).body.data.accessToken;
  tokens['counselor'] = (await login('counselor@afaq.test')).body.data.accessToken;
  await registerStudent('sara', 'سارة الخاصة', '+966511111111');
  await registerStudent('omar', 'عمر', '+966533333333');

  // بيانات سارة: ملف، طلب برسائل (منها داخلية)، ما بعد القبول، مستند، استفسار واجتماع
  await owner
    .insertInto('studentProfiles')
    .values({ userId: ids['sara']!, city: 'الرياض', dateOfBirth: '2004-05-01' })
    .execute();
  ids['app'] = await seedApplication('sara');
  ids['omarApp'] = await seedApplication('omar');
  await owner
    .insertInto('applicationMessages')
    .values([
      {
        applicationId: ids['app']!,
        authorId: ids['sara']!,
        authorKind: 'student',
        authorName: 'سارة الخاصة',
        body: 'رسالتي للمستشار',
        isInternal: false,
      },
      {
        applicationId: ids['app']!,
        authorId: ids['counselor']!,
        authorKind: 'staff',
        authorName: 'counselor',
        body: 'ملاحظة داخلية لا يراها الطالب',
        isInternal: true,
      },
    ])
    .execute();
  await owner
    .insertInto('applicationEvents')
    .values({
      applicationId: ids['app']!,
      actorId: ids['sara']!,
      actorKind: 'student',
      actorName: 'سارة الخاصة',
      fromStatus: 'draft',
      toStatus: 'submitted',
      note: 'ملاحظة سارة',
    })
    .execute();
  await owner
    .insertInto('applicationPostOffer')
    .values({ applicationId: ids['app']!, casNumber: 'CAS-SECRET-1', visaReference: 'GWF123' })
    .execute();
  const up = await request(app)
    .post('/api/v1/portal/documents?category=passport')
    .set(as('sara'))
    .set('content-type', 'application/pdf')
    .set('x-file-name', 'sara-passport.pdf')
    .send(PDF);
  expect(up.status).toBe(201);
  const inq = await owner
    .insertInto('inquiries')
    .values({
      fullName: 'سارة الخاصة',
      email: 'sara@afaq.test',
      phone: '+966522222222',
      message: 'استفساري',
      source: 'contact_form',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  ids['inq'] = inq.id;
  await owner
    .insertInto('inquiryNotes')
    .values([
      { inquiryId: inq.id, authorId: null, authorName: 'سارة الخاصة', body: 'متابعة الزائر' },
      { inquiryId: inq.id, authorId: ids['counselor']!, authorName: 'c', body: 'ملاحظة موظف' },
    ])
    .execute();
  const start = new Date(Date.now() + 3 * 86_400_000);
  await owner
    .insertInto('meetings')
    .values({
      counselorId: ids['counselor']!,
      counselorName: 'counselor',
      studentId: ids['sara']!,
      startsAt: start,
      endsAt: new Date(start.getTime() + 30 * 60_000),
      topic: 'موضوع خاص',
      meetingUrl: 'https://meet.example/abc',
      bookedBy: 'student',
    })
    .execute();
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
  if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
});

describe('نسخة بيانات الطالب', () => {
  it('الطالب ينزّل بياناته كلها بلا ما يخص الموظفين أو غيره', async () => {
    const res = await request(app).get('/api/v1/portal/privacy/export').set(as('sara'));
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="afaq-my-data-/);
    expect(res.headers['cache-control']).toBe('private, no-store');
    const data = JSON.parse(res.text).data;
    expect(data.format).toBe('afaq-student-export');
    expect(data.account).toMatchObject({ email: 'sara@afaq.test', fullName: 'سارة الخاصة' });
    expect(data.account.passwordHash).toBeUndefined();
    expect(data.profile).toMatchObject({ city: 'الرياض' });
    expect(data.applications).toHaveLength(1);
    expect(data.applications[0].postOffer).toMatchObject({ casNumber: 'CAS-SECRET-1' });
    expect(data.applications[0].messages.map((m: { body: string }) => m.body)).toEqual([
      'رسالتي للمستشار',
    ]);
    expect(data.documents).toHaveLength(1);
    expect(data.documents[0].storageKey).toBeUndefined();
    expect(data.meetings).toHaveLength(1);
    expect(data.inquiries).toHaveLength(1);
    expect(data.inquiries[0].followUps.map((n: { body: string }) => n.body)).toEqual([
      'متابعة الزائر',
    ]);
    expect(res.text).not.toContain('ملاحظة داخلية');
    expect(res.text).not.toContain('ملاحظة موظف');
  });

  it('لا يرى طالب بيانات غيره، ويُسجَّل التنزيل', async () => {
    const res = await request(app).get('/api/v1/portal/privacy/export').set(as('omar'));
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('sara@afaq.test');
    expect(JSON.parse(res.text).data.applications).toHaveLength(1);
    const logged = await owner
      .selectFrom('auditLogs')
      .select('entityId')
      .where('action', '=', 'export')
      .where('entity', '=', 'student_data')
      .execute();
    expect(logged.map((l) => l.entityId).sort()).toEqual([ids['omar'], ids['sara']].sort());
  });

  it('الموظف بصلاحية students.read يصدّر، والطالب لا يصل لمسار الموظفين', async () => {
    const res = await request(app)
      .get(`/api/v1/admin/students/${ids['sara']}/export`)
      .set(as('counselor'));
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('ملاحظة داخلية');
    expect(
      (await request(app).get(`/api/v1/admin/students/${ids['sara']}/export`).set(as('omar')))
        .status,
    ).toBe(403);
  });
});

describe('طلب الحذف', () => {
  it('يحتاج كلمة المرور الصحيحة وينبّه المسؤولين مرة واحدة', async () => {
    const bad = await request(app)
      .post('/api/v1/portal/privacy/erasure-request')
      .set(as('sara'))
      .send({ password: 'wrong-password' });
    expect(bad.status).toBe(400);
    const ok = await request(app)
      .post('/api/v1/portal/privacy/erasure-request')
      .set(as('sara'))
      .send({ password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.body.data.erasureRequestedAt).toBeTruthy();
    await request(app)
      .post('/api/v1/portal/privacy/erasure-request')
      .set(as('sara'))
      .send({ password: PASSWORD });
    const notes = await owner
      .selectFrom('notificationOutbox')
      .select(['userId', 'channel'])
      .where('template', '=', 'erasure_requested_staff')
      .execute();
    // المدير فقط (المستشار لا يملك students.erase)، بريد وتيليجرام
    expect(notes).toHaveLength(2);
    expect(new Set(notes.map((n) => n.userId))).toEqual(new Set([ids['admin']]));
  });

  it('يظهر في قائمة الطلاب بالمرشّح، ويمكن إلغاؤه وإعادته', async () => {
    const list = await request(app)
      .get('/api/v1/admin/students?erasure=requested')
      .set(as('counselor'));
    expect(list.body.data.map((s: { id: string }) => s.id)).toEqual([ids['sara']]);
    expect(
      (await request(app).delete('/api/v1/portal/privacy/erasure-request').set(as('sara'))).status,
    ).toBe(204);
    expect((await request(app).get('/api/v1/portal/privacy').set(as('sara'))).body.data).toEqual({
      erasureRequestedAt: null,
    });
    await request(app)
      .post('/api/v1/portal/privacy/erasure-request')
      .set(as('sara'))
      .send({ password: PASSWORD });
  });
});

describe('مسح البيانات', () => {
  it('يرفضه من لا يملك students.erase، ويطلب تأكيد البريد', async () => {
    const path_ = `/api/v1/admin/students/${ids['sara']}/erase`;
    expect(
      (await request(app).post(path_).set(as('counselor')).send({ confirmEmail: 'sara@afaq.test' }))
        .status,
    ).toBe(403);
    const mismatch = await request(app)
      .post(path_)
      .set(as('admin'))
      .send({ confirmEmail: 'other@afaq.test' });
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.code).toBe('CONFIRMATION_MISMATCH');
  });

  it('لا تُستدعى دالة المسح مباشرة بغير فاعل موظف', async () => {
    await expect(
      appDb.transaction().execute(async (trx) => {
        await sql`select set_config('app.kind', 'student', true)`.execute(trx);
        await sql`select * from erase_student(${ids['sara']}::uuid)`.execute(trx);
      }),
    ).rejects.toThrow(/staff only/);
  });

  it('يمسح البيانات الشخصية والملفات ويبقي الطلب مجهولاً للتقارير', async () => {
    const before = await readdir(uploadDir, { recursive: true });
    const res = await request(app)
      .post(`/api/v1/admin/students/${ids['sara']}/erase`)
      .set(as('admin'))
      .send({ confirmEmail: 'SARA@afaq.test' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ documentsDeleted: 1, filesFailed: 0 });
    const after = await readdir(uploadDir, { recursive: true });
    expect(after.length).toBeLessThan(before.length);

    const user = await owner
      .selectFrom('users')
      .selectAll()
      .where('id', '=', ids['sara']!)
      .executeTakeFirstOrThrow();
    expect(user).toMatchObject({
      email: `erased-${ids['sara']}@erased.invalid`,
      fullName: '—',
      phone: null,
      status: 'disabled',
      erasureRequestedAt: null,
    });
    expect(user.erasedAt).toBeTruthy();

    const app_ = await owner
      .selectFrom('applications')
      .select(['status', 'statement'])
      .where('id', '=', ids['app']!)
      .executeTakeFirstOrThrow();
    expect(app_).toEqual({ status: 'cas_issued', statement: null });
    const count = async (table: 'applicationMessages' | 'documents' | 'studentProfiles') =>
      Number(
        (
          await owner
            .selectFrom(table)
            .select((eb) => eb.fn.countAll<string>().as('n'))
            .executeTakeFirstOrThrow()
        ).n,
      );
    expect(await count('applicationMessages')).toBe(0);
    expect(await count('documents')).toBe(0);
    expect(await count('studentProfiles')).toBe(0);
    const post = await owner
      .selectFrom('applicationPostOffer')
      .select(['casNumber', 'visaReference'])
      .executeTakeFirstOrThrow();
    expect(post).toEqual({ casNumber: null, visaReference: null });
    const ev = await owner
      .selectFrom('applicationEvents')
      .select(['actorName', 'note'])
      .where('applicationId', '=', ids['app']!)
      .executeTakeFirstOrThrow();
    expect(ev).toEqual({ actorName: '—', note: null });
    const meeting = await owner.selectFrom('meetings').selectAll().executeTakeFirstOrThrow();
    expect(meeting).toMatchObject({ status: 'cancelled', topic: null, meetingUrl: null });
    const inq = await owner
      .selectFrom('inquiries')
      .selectAll()
      .where('id', '=', ids['inq']!)
      .executeTakeFirstOrThrow();
    expect(inq).toMatchObject({ fullName: '——', phone: null, message: null });
    expect(await owner.selectFrom('inquiryNotes').selectAll().execute()).toHaveLength(0);
  });

  it('لا تبقى بياناتها الشخصية في أي جدول، ولا في سجل التدقيق', async () => {
    const { rows } = await sql<{ t: string }>`
      select t || ': ' || left(v, 400) as t from (
        select 'audit' as t, a::text as v from audit_logs a
        union all select 'users', u::text from users u
        union all select 'inquiries', i::text from inquiries i
        union all select 'outbox', o::text from notification_outbox o
        union all select 'events', e::text from application_events e
        union all select 'meetings', m::text from meetings m
      ) x
      where v ilike '%sara@afaq.test%' or v like '%سارة الخاصة%' or v like '%+966511111111%'
         or v like '%CAS-SECRET-1%' or v like '%موضوع خاص%' or v like '%sara-passport%'
         or v like '%الرياض%'`.execute(owner);
    expect(rows).toEqual([]);
    const erase = await owner
      .selectFrom('auditLogs')
      .select(['actorId', 'after'])
      .where('action', '=', 'erase')
      .executeTakeFirstOrThrow();
    expect(erase.actorId).toBe(ids['admin']);
    expect(erase.after).toMatchObject({ applications: 1, documents: 1, inquiries: 1, meetings: 1 });
    // سجل التدقيق عاد إضافة فقط
    await expect(sql`update audit_logs set action = 'x'`.execute(owner)).rejects.toThrow(
      /append-only/,
    );
  });

  it('الحساب الممسوح لا يدخل ولا يُفعَّل ولا يُمسح مرتين، وبيانات غيره سليمة', async () => {
    expect((await request(app).get('/api/v1/portal/profile').set(as('sara'))).status).toBe(401);
    expect((await login('sara@afaq.test', 'student')).status).toBe(401);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/students/${ids['sara']}/status`)
          .set(as('admin'))
          .send({ status: 'active' })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/students/${ids['sara']}/erase`)
          .set(as('admin'))
          .send({ confirmEmail: `erased-${ids['sara']}@erased.invalid` })
      ).status,
    ).toBe(404);
    const omar = await request(app).get('/api/v1/portal/privacy/export').set(as('omar'));
    expect(JSON.parse(omar.text).data.applications[0].statement).toBe('بياني الشخصي السري');
    const upload = await request(app)
      .post(`/api/v1/admin/students/${ids['sara']}/documents?category=passport`)
      .set(as('admin'))
      .set('content-type', 'application/pdf')
      .send(PDF);
    expect(upload.status).toBe(404);
    const detail = await request(app).get(`/api/v1/admin/students/${ids['sara']}`).set(as('admin'));
    expect(detail.body.data.account.erasedAt).toBeTruthy();
  });
});
