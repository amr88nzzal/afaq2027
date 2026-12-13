import { pino } from 'pino';
import request from 'supertest';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { createDb, type Db } from '../../db/index.js';
import { withActor } from '../../db/context.js';
import { startTestPg, type TestPg } from '../../test/pg.js';
import { hashPassword } from '../identity/password.js';
import { enqueueDepositReminders } from './post-offer.js';

const PASSWORD = 'Strong-Pass-2027!';
const NEXT_YEAR = new Date().getUTCFullYear() + 1;

let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;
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
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
};

const registerStudent = async (key: string, fullName: string) => {
  const res = await request(app)
    .post('/api/v1/auth/student/register')
    .send({ fullName, email: `${key}@afaq.test`, password: PASSWORD, acceptPrivacy: true });
  expect(res.status).toBe(201);
  tokens[key] = await login(`${key}@afaq.test`, 'student');
  const me = await request(app).get('/api/v1/auth/me').set(as(key));
  ids[key] = me.body.data.id;
};

/** طلب باسم الموظف ثم نقله مباشرة إلى حالة معيّنة (للتجهيز فقط) */
const applicationAt = async (student: string, month: number, status: string) => {
  const res = await request(app)
    .post(`/api/v1/admin/students/${ids[student]}/applications`)
    .set(as('counselor'))
    .send({ programId: ids['mba'], intakeYear: NEXT_YEAR, intakeMonth: month });
  expect(res.status).toBe(201);
  await owner
    .updateTable('applications')
    .set({ status, counselorId: ids['counselor']! })
    .where('id', '=', res.body.data.id)
    .execute();
  return res.body.data.id as string;
};

const move = (id: string, status: string, who = 'counselor') =>
  request(app).post(`/api/v1/admin/applications/${id}/status`).set(as(who)).send({ status });

const outbox = (template: string) =>
  owner
    .selectFrom('notificationOutbox')
    .select(['userId', 'channel', 'payload'])
    .where('template', '=', template)
    .execute();

const isoDay = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
  appDb = createDb(pgEnv.appUrl, 5);
  app = createApp({
    logger: pino({ level: 'silent' }),
    identity: {
      db: appDb,
      cookieSecure: false,
      settings: { jwtSecret: 'x'.repeat(40), accessTtlSeconds: 300, refreshTtlDays: 7 },
      loginRateLimit: { windowMs: 60_000, max: 10_000 },
    },
  });
  ids['counselor'] = await createStaff('counselor@afaq.test', 'counselor');
  ids['viewer'] = await createStaff('viewer@afaq.test', 'viewer');
  tokens['counselor'] = await login('counselor@afaq.test');
  tokens['viewer'] = await login('viewer@afaq.test');
  await registerStudent('sara', 'سارة');
  await registerStudent('omar', 'عمر');

  await withActor(owner, { kind: 'system' }, async ({ trx }) => {
    const uni = await trx
      .insertInto('universities')
      .values({
        countryCode: 'GB',
        slug: 'leeds',
        nameAr: 'ليدز',
        nameEn: 'Leeds',
        isPublished: true,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const p = await trx
      .insertInto('programs')
      .values({
        universityId: uni.id,
        slug: 'mba',
        nameAr: 'إدارة أعمال',
        nameEn: 'MBA',
        level: 'master',
        field: 'business',
        isPublished: true,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    ids['mba'] = p.id;
  });
  ids['app'] = await applicationAt('sara', 9, 'sent_to_university');
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
});

describe('حالات ما بعد القبول', () => {
  it('لا تفاصيل قبل عرض الجامعة', async () => {
    const res = await request(app)
      .put(`/api/v1/admin/applications/${ids['app']}/post-offer`)
      .set(as('counselor'))
      .send({ casNumber: 'E4G8XY12345678' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_POST_OFFER');
  });

  it('تسير من القبول النهائي إلى التسجيل وتختم التواريخ تلقائياً', async () => {
    const id = ids['app']!;
    expect((await move(id, 'unconditional_offer')).status).toBe(204);
    // لا قفز إلى التأشيرة قبل CAS/CoE
    expect((await move(id, 'visa_in_progress')).status).toBe(409);
    expect((await move(id, 'deposit_paid')).status).toBe(204);
    expect((await move(id, 'cas_issued')).status).toBe(204);
    expect((await move(id, 'visa_in_progress')).status).toBe(204);
    const today = (await sql<{ d: string }>`select current_date::text as d`.execute(owner)).rows[0]!
      .d;
    const d = await request(app).get(`/api/v1/admin/applications/${id}`).set(as('viewer'));
    expect(d.body.data.status).toBe('visa_in_progress');
    expect(d.body.data.postOffer).toMatchObject({
      depositPaidOn: today,
      casIssuedOn: today,
      visaAppliedOn: today,
      visaDecisionOn: null,
    });
    // إشعار لكل تغيير حالة، بتسمية الحالة الجديدة
    const statuses = (await outbox('application_status'))
      .filter((r) => r.channel === 'email')
      .map((r) => (r.payload as { status: string }).status);
    expect(statuses).toEqual(
      expect.arrayContaining(['deposit_paid', 'cas_issued', 'visa_in_progress']),
    );
  });

  it('رفض التأشيرة ثم إعادة التقديم تبدأ بتاريخ جديد وتمسح القرار', async () => {
    const id = ids['app']!;
    expect((await move(id, 'visa_refused')).status).toBe(204);
    let d = await request(app).get(`/api/v1/admin/applications/${id}`).set(as('viewer'));
    expect(d.body.data.postOffer.visaDecisionOn).not.toBeNull();
    expect((await move(id, 'visa_in_progress')).status).toBe(204);
    d = await request(app).get(`/api/v1/admin/applications/${id}`).set(as('viewer'));
    expect(d.body.data.postOffer.visaDecisionOn).toBeNull();
    expect((await move(id, 'visa_granted')).status).toBe(204);
    expect((await move(id, 'enrolled')).status).toBe(204);
    // المنتهي لا ينتقل
    expect((await move(id, 'visa_in_progress')).status).toBe(409);
  });

  it('الطالب يسحب طلبه في مرحلة التأشيرة', async () => {
    const id = await applicationAt('omar', 1, 'visa_refused');
    const res = await request(app)
      .post(`/api/v1/portal/applications/${id}/withdraw`)
      .set(as('omar'))
      .send({});
    expect(res.status).toBe(204);
  });
});

describe('تفاصيل ما بعد القبول', () => {
  it('الموظف يحفظها ويطبّع الأرقام، والمشاهد لا يعدّل', async () => {
    const url = `/api/v1/admin/applications/${ids['app']}/post-offer`;
    const body = {
      depositAmount: 3000,
      depositCurrency: 'GBP',
      depositDueOn: '2027-06-30',
      depositPaidOn: '2027-06-01',
      casNumber: 'e4g8xy12345678',
      casIssuedOn: '2027-06-10',
      visaReference: 'GWF012345678',
      visaAppliedOn: '2027-06-15',
      visaBiometricsOn: '2027-06-20',
      visaDecisionOn: null,
    };
    expect((await request(app).put(url).set(as('viewer')).send(body)).status).toBe(403);
    expect((await request(app).put(url).set(as('sara')).send(body)).status).toBe(403);
    const res = await request(app).put(url).set(as('counselor')).send(body);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ depositAmount: 3000, casNumber: 'E4G8XY12345678' });
    // مبلغ بلا عملة يُرفض
    expect(
      (await request(app).put(url).set(as('counselor')).send({ depositAmount: 10 })).status,
    ).toBe(400);
  });

  it('الطالب يقرأ تفاصيل طلبه فقط، ولا يكتبها ولو تجاوز الخادم', async () => {
    const mine = await request(app)
      .get(`/api/v1/portal/applications/${ids['app']}`)
      .set(as('sara'));
    expect(mine.body.data.postOffer.casNumber).toBe('E4G8XY12345678');
    expect(
      (await request(app).get(`/api/v1/portal/applications/${ids['app']}`).set(as('omar'))).status,
    ).toBe(404);
    const seen = await withActor(appDb, { kind: 'student', userId: ids['omar'] }, ({ trx }) =>
      trx.selectFrom('applicationPostOffer').select('applicationId').execute(),
    );
    expect(seen).toEqual([]);
    const upd = await withActor(appDb, { kind: 'student', userId: ids['sara'] }, ({ trx }) =>
      trx
        .updateTable('applicationPostOffer')
        .set({ casNumber: 'HACKED' })
        .where('applicationId', '=', ids['app']!)
        .executeTakeFirst(),
    );
    expect(Number(upd.numUpdatedRows)).toBe(0);
    await expect(
      withActor(appDb, { kind: 'student', userId: ids['omar'] }, ({ trx }) =>
        trx.insertInto('applicationPostOffer').values({ applicationId: ids['app']! }).execute(),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('التدقيق يسجّل التعديل', async () => {
    const rows = await owner
      .selectFrom('auditLogs')
      .select('action')
      .where('entity', '=', 'application_post_offer')
      .execute();
    expect(rows.length).toBeGreaterThan(0);
  });
});

describe('تذكير موعد العربون', () => {
  it('يذكّر الطالب والمستشار مرة واحدة قبل الموعد، ويعيد بعد تغيير الموعد', async () => {
    const id = await applicationAt('omar', 5, 'unconditional_offer');
    const url = `/api/v1/admin/applications/${id}/post-offer`;
    // موعد بعيد: لا تذكير
    await request(app)
      .put(url)
      .set(as('counselor'))
      .send({ depositAmount: 2500, depositCurrency: 'GBP', depositDueOn: isoDay(20) })
      .expect(200);
    expect(await enqueueDepositReminders(appDb)).toBe(0);
    // موعد خلال يومين: تذكير واحد فقط
    await request(app)
      .put(url)
      .set(as('counselor'))
      .send({ depositAmount: 2500, depositCurrency: 'GBP', depositDueOn: isoDay(2) })
      .expect(200);
    expect(await enqueueDepositReminders(appDb)).toBe(1);
    expect(await enqueueDepositReminders(appDb)).toBe(0);
    const student = await outbox('deposit_reminder');
    expect(student.map((r) => r.userId)).toEqual([ids['omar'], ids['omar']]);
    expect(student[0]!.payload).toMatchObject({ dueOn: isoDay(2), currency: 'GBP' });
    const staff = await outbox('deposit_reminder_staff');
    expect(new Set(staff.map((r) => r.userId))).toEqual(new Set([ids['counselor']]));
    // حفظ بلا تغيير الموعد لا يعيد التذكير؛ تغييره يعيده
    await request(app)
      .put(url)
      .set(as('counselor'))
      .send({ depositAmount: 2600, depositCurrency: 'GBP', depositDueOn: isoDay(2) })
      .expect(200);
    expect(await enqueueDepositReminders(appDb)).toBe(0);
    await request(app)
      .put(url)
      .set(as('counselor'))
      .send({ depositAmount: 2600, depositCurrency: 'GBP', depositDueOn: isoDay(1) })
      .expect(200);
    expect(await enqueueDepositReminders(appDb)).toBe(1);
  });

  it('لا تذكير بعد الدفع', async () => {
    const id = await applicationAt('omar', 7, 'unconditional_offer');
    await request(app)
      .put(`/api/v1/admin/applications/${id}/post-offer`)
      .set(as('counselor'))
      .send({ depositDueOn: isoDay(1) })
      .expect(200);
    expect((await move(id, 'deposit_paid')).status).toBe(204);
    expect(await enqueueDepositReminders(appDb)).toBe(0);
  });
});
