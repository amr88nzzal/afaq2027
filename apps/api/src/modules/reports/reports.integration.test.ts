import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { createDb, type Db } from '../../db/index.js';
import { startTestPg, type TestPg } from '../../test/pg.js';
import { hashPassword } from '../identity/password.js';

const PASSWORD = 'Strong-Pass-2027!';

let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};

const as = (who: string) => ({ authorization: `Bearer ${tokens[who]}` });

const createUser = async (email: string, kind: 'staff' | 'student', fullName: string) =>
  (
    await owner
      .insertInto('users')
      .values({ kind, email, fullName, phone: null, passwordHash: await hashPassword(PASSWORD) })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;

const grantRole = async (userId: string, roleKey: string) => {
  const role = await owner
    .selectFrom('roles')
    .select('id')
    .where('key', '=', roleKey)
    .executeTakeFirstOrThrow();
  await owner.insertInto('userRoles').values({ userId, roleId: role.id }).execute();
};

const login = async (email: string) => {
  const res = await request(app)
    .post('/api/v1/auth/staff/login')
    .send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
};

/** طلب مباشر في القاعدة بتاريخ تقديم وأحداث محددة (للتجهيز فقط) */
const seedApplication = async (opts: {
  student: string;
  status: string;
  submittedAt: string | null;
  counselor?: string | null;
  university?: [string, string];
  country?: string;
  events?: [string, string][];
}) => {
  const [ar, en] = opts.university ?? ['ليدز', 'Leeds'];
  const app = await owner
    .insertInto('applications')
    .values({
      studentId: ids[opts.student]!,
      programId: null,
      programNameAr: 'إدارة أعمال',
      programNameEn: 'MBA',
      programLevel: 'master',
      universityNameAr: ar,
      universityNameEn: en,
      countryCode: opts.country ?? 'GB',
      intakeYear: 2026,
      intakeMonth: 9,
      status: opts.status,
      counselorId: opts.counselor ?? null,
      submittedAt: opts.submittedAt ? new Date(opts.submittedAt) : null,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  for (const [toStatus, at] of opts.events ?? []) {
    await owner
      .insertInto('applicationEvents')
      .values({
        applicationId: app.id,
        actorId: null,
        actorKind: 'system',
        actorName: 'test',
        fromStatus: null,
        toStatus,
        note: null,
        createdAt: new Date(at),
      })
      .execute();
  }
  return app.id;
};

const seedInquiry = async (name: string, createdAt: string, status = 'new', studentId?: string) => {
  await owner
    .insertInto('inquiries')
    .values({
      fullName: name,
      email: `${name.toLowerCase()}@visitor.test`,
      source: status === 'converted' ? 'booking' : 'contact_form',
      status,
      studentId: studentId ?? null,
      createdAt: new Date(createdAt),
    })
    .execute();
};

const Q1 = 'from=2026-01-01&to=2026-03-31';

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

  ids['admin'] = await createUser('admin@afaq.test', 'staff', 'مدير');
  await grantRole(ids['admin'], 'admin');
  ids['counselor'] = await createUser('counselor@afaq.test', 'staff', 'هالة المستشارة');
  await grantRole(ids['counselor'], 'counselor');
  // دور مخصص يرى الأرقام فقط دون بيانات الطلاب أو الاستفسارات
  ids['analyst'] = await createUser('analyst@afaq.test', 'staff', 'محلل');
  const role = await owner
    .insertInto('roles')
    .values({ key: 'analyst', nameAr: 'محلل', nameEn: 'Analyst', isSystem: false })
    .returning('id')
    .executeTakeFirstOrThrow();
  await owner
    .insertInto('rolePermissions')
    .values({ roleId: role.id, permission: 'reports.read' })
    .execute();
  await grantRole(ids['analyst'], 'analyst');
  for (const who of ['admin', 'counselor', 'analyst'])
    tokens[who] = await login(`${who}@afaq.test`);

  ids['sara'] = await createUser('sara@afaq.test', 'student', 'سارة');
  // اسم يبدأ بصيغة: يجب أن يصل إلى CSV معطّلاً
  ids['evil'] = await createUser('evil@afaq.test', 'student', '=HYPERLINK("http://x","y")');
  await owner
    .insertInto('studentProfiles')
    .values({ userId: ids['sara'], nationality: 'SA' })
    .execute();

  // A: قُدّم يناير، قبول مشروط فبراير
  await seedApplication({
    student: 'sara',
    status: 'conditional_offer',
    submittedAt: '2026-01-10T09:00:00Z',
    counselor: ids['counselor'],
    events: [
      ['submitted', '2026-01-10T09:00:00Z'],
      ['conditional_offer', '2026-02-05T09:00:00Z'],
    ],
  });
  // B: قُدّم يناير، قيد المراجعة بلا مستشار
  await seedApplication({
    student: 'evil',
    status: 'under_review',
    submittedAt: '2026-01-20T09:00:00Z',
    university: ['ملبورن', 'Melbourne'],
    country: 'AU',
  });
  // C: قُدّم آخر فبراير بتوقيت UTC (= 1 مارس بتوقيت الرياض)، قبول ثم تأشيرة ثم تسجيل في أبريل
  await seedApplication({
    student: 'sara',
    status: 'enrolled',
    submittedAt: '2026-02-28T23:30:00Z',
    counselor: ids['counselor'],
    events: [
      ['unconditional_offer', '2026-03-05T09:00:00Z'],
      ['visa_granted', '2026-03-20T09:00:00Z'],
      ['enrolled', '2026-04-01T09:00:00Z'],
    ],
  });
  // D: مسودة لا تُحسب
  await seedApplication({ student: 'sara', status: 'draft', submittedAt: null });
  // E: قُدّم قبل الفترة وقُبل داخلها
  await seedApplication({
    student: 'sara',
    status: 'unconditional_offer',
    submittedAt: '2025-06-01T09:00:00Z',
    counselor: ids['counselor'],
    events: [['unconditional_offer', '2026-01-15T09:00:00Z']],
  });

  await seedInquiry('Ali', '2026-01-05T10:00:00Z');
  await seedInquiry('Mona', '2026-02-10T10:00:00Z', 'converted', ids['sara']);
  await seedInquiry('Old', '2025-12-31T10:00:00Z');
}, 60_000);

afterAll(async () => {
  await owner?.destroy();
  await appDb?.destroy();
  await pgEnv?.stop();
});

describe('صلاحيات التقارير', () => {
  it('بلا جلسة 401، والمستشار بلا reports.read يُمنع', async () => {
    expect((await request(app).get(`/api/v1/admin/reports/dashboard?${Q1}`)).status).toBe(401);
    const res = await request(app)
      .get(`/api/v1/admin/reports/dashboard?${Q1}`)
      .set(as('counselor'));
    expect(res.status).toBe(403);
    const exp = await request(app)
      .get(`/api/v1/admin/reports/export/applications?${Q1}`)
      .set(as('counselor'));
    expect(exp.status).toBe(403);
  });

  it('صاحب reports.read وحدها يرى اللوحة والملخص ولا يصدّر بيانات الطلاب أو الاستفسارات', async () => {
    expect(
      (await request(app).get(`/api/v1/admin/reports/dashboard?${Q1}`).set(as('analyst'))).status,
    ).toBe(200);
    expect(
      (await request(app).get(`/api/v1/admin/reports/export/summary?${Q1}`).set(as('analyst')))
        .status,
    ).toBe(200);
    for (const report of ['applications', 'inquiries']) {
      const res = await request(app)
        .get(`/api/v1/admin/reports/export/${report}?${Q1}`)
        .set(as('analyst'));
      expect(res.status).toBe(403);
    }
  });

  it('يرفض المدخلات غير الصالحة', async () => {
    const bad = await request(app)
      .get('/api/v1/admin/reports/dashboard?from=2026-03-01&to=2026-01-01')
      .set(as('admin'));
    expect(bad.status).toBe(400);
    const tz = await request(app)
      .get(`/api/v1/admin/reports/dashboard?${Q1}&tz=Not/AZone'`)
      .set(as('admin'));
    expect(tz.status).toBe(400);
    const unknown = await request(app)
      .get(`/api/v1/admin/reports/export/users?${Q1}`)
      .set(as('admin'));
    expect(unknown.status).toBe(404);
  });
});

describe('لوحة الأرقام', () => {
  it('تحسب المؤشرات والقمع والتوزيعات للفترة', async () => {
    const res = await request(app).get(`/api/v1/admin/reports/dashboard?${Q1}`).set(as('admin'));
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    const d = res.body.data;
    expect(d.range).toEqual({ from: '2026-01-01', to: '2026-03-31', tz: 'UTC' });
    expect(d.kpis).toMatchObject({
      submitted: 3,
      offers: 3, // A وC وE: أول قبول داخل الفترة
      visaGranted: 1,
      enrolled: 0, // تسجيل C في أبريل
      newInquiries: 2,
      convertedInquiries: 1,
      openApplications: 3, // A وB وE
      unassignedApplications: 1, // B
    });
    expect(d.funnel).toEqual([
      { stage: 'submitted', count: 3 },
      { stage: 'offer', count: 2 },
      { stage: 'visa_granted', count: 1 },
      { stage: 'enrolled', count: 1 },
    ]);
    expect(d.monthly).toEqual([
      { month: '2026-01', submitted: 2, offers: 1, inquiries: 1 },
      { month: '2026-02', submitted: 1, offers: 1, inquiries: 1 },
      { month: '2026-03', submitted: 0, offers: 1, inquiries: 0 },
    ]);
    expect(d.byCountry).toEqual([
      { code: 'GB', count: 2 },
      { code: 'AU', count: 1 },
    ]);
    expect(d.topUniversities[0]).toEqual({ nameAr: 'ليدز', nameEn: 'Leeds', count: 2, offers: 2 });
    const hala = d.byCounselor.find((c: { name: string }) => c.name === 'هالة المستشارة');
    expect(hala).toMatchObject({ open: 2, submitted: 2, offers: 2 });
    const none = d.byCounselor.find((c: { counselorId: string | null }) => c.counselorId === null);
    expect(none).toMatchObject({ open: 1, submitted: 1, offers: 0 });
    expect(d.inquiriesByStatus).toHaveLength(2);
  });

  it('تحترم المنطقة الزمنية في حدود الفترة والأشهر', async () => {
    const riyadh = await request(app)
      .get(`/api/v1/admin/reports/dashboard?${Q1}&tz=Asia/Riyadh`)
      .set(as('admin'));
    const months = riyadh.body.data.monthly as { month: string; submitted: number }[];
    expect(months.find((m) => m.month === '2026-02')?.submitted).toBe(0);
    expect(months.find((m) => m.month === '2026-03')?.submitted).toBe(1);

    const feb = await request(app)
      .get('/api/v1/admin/reports/dashboard?from=2026-01-01&to=2026-02-28&tz=Asia/Riyadh')
      .set(as('admin'));
    expect(feb.body.data.kpis.submitted).toBe(2);
    const febUtc = await request(app)
      .get('/api/v1/admin/reports/dashboard?from=2026-01-01&to=2026-02-28')
      .set(as('admin'));
    expect(febUtc.body.data.kpis.submitted).toBe(3);
  });
});

describe('تصدير CSV', () => {
  it('يصدّر الطلبات بالعربية مع BOM ويعطّل الصيغ ويسجّل التصدير في التدقيق', async () => {
    const res = await request(app)
      .get(`/api/v1/admin/reports/export/applications?${Q1}&lang=ar`)
      .set(as('admin'))
      .buffer(true)
      .parse((r, cb) => {
        let s = '';
        r.setEncoding('utf8');
        r.on('data', (c: string) => (s += c));
        r.on('end', () => cb(null, s));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="afaq-applications-2026-01-01_2026-03-31.csv"',
    );
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['x-row-count']).toBe('3');
    const body = res.body as string;
    expect(body.charCodeAt(0)).toBe(0xfeff);
    const lines = body.slice(1).trimEnd().split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain('"المرجع","الحالة","الطالب"');
    expect(body).toContain('"قبول مشروط"');
    expect(body).toContain('"\'=HYPERLINK(""http://x"",""y"")"');
    expect(body).toContain('"2026-02-05 09:00"');
    expect(body).toContain('"SA"');
    expect(body).toContain('"بلا مستشار"');

    const log = await owner
      .selectFrom('auditLogs')
      .selectAll()
      .where('entity', '=', 'reports')
      .where('actorId', '=', ids['admin']!)
      .execute();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: 'export', actorKind: 'staff' });
    expect(log[0]!.after).toMatchObject({ report: 'applications', from: '2026-01-01', rows: 3 });
  });

  it('يصدّر الاستفسارات والملخص بالإنجليزية', async () => {
    const text = async (report: string) => {
      const res = await request(app)
        .get(`/api/v1/admin/reports/export/${report}?${Q1}&lang=en`)
        .set(as('admin'))
        .buffer(true)
        .parse((r, cb) => {
          let s = '';
          r.setEncoding('utf8');
          r.on('data', (c: string) => (s += c));
          r.on('end', () => cb(null, s));
        });
      expect(res.status).toBe(200);
      return res.body as string;
    };
    const inquiries = await text('inquiries');
    expect(inquiries).toContain('"Reference","Date","Status"');
    expect(inquiries).toContain('"Became a student"');
    expect(inquiries).not.toContain('Old');
    const summary = await text('summary');
    expect(summary).toContain('"KPIs","Applications submitted","3"');
    expect(summary).toContain('"Funnel","Offer","2"');
  });
});
