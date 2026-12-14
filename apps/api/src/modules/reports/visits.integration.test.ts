import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { createDb, type Db } from '../../db/index.js';
import { startTestPg, type TestPg } from '../../test/pg.js';
import { hashPassword } from '../identity/password.js';

const PASSWORD = 'Strong-Pass-2027!';
const WEBSITE = 'a1b2c3d4-0000-4000-8000-000000000001';
const KEY = 'umami_TestKey0123456789';

let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;
let noKeyApp: Express;
const tokens: Record<string, string> = {};
const seen: { url: URL; auth: string | null }[] = [];
let umamiStatus = 200;

/** Umami وهمي: يرد بأشكال v3 الحقيقية ويسجّل الطلبات */
const fakeUmami: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  seen.push({ url, auth: new Headers(init?.headers).get('authorization') });
  if (umamiStatus !== 200) return new Response('{}', { status: umamiStatus });
  const path = url.pathname.split('/').pop();
  const type = url.searchParams.get('type');
  const prev = Number(url.searchParams.get('endAt')) < Date.parse('2026-12-01T00:00:00Z');
  if (path === 'stats') {
    return Response.json(
      prev
        ? { pageviews: 50, visitors: 20, visits: 25, bounces: 10, totaltime: 1000 }
        : {
            pageviews: 120,
            visitors: 40,
            visits: 50,
            bounces: 20,
            totaltime: 6000,
            comparison: {},
          },
    );
  }
  if (path === 'pageviews') {
    return Response.json({
      pageviews: [
        { x: '2026-12-01 00:00:00', y: 70 },
        { x: '2026-12-02 00:00:00', y: 50 },
      ],
      sessions: [
        { x: '2026-12-01 00:00:00', y: 25 },
        { x: '2026-12-02 00:00:00', y: 15 },
      ],
    });
  }
  const data: Record<string, { x: string; y: number }[]> = {
    path: url.searchParams.get('search')
      ? [
          { x: '/universities/university-of-leeds/programs/mba', y: 9 },
          { x: '/en/universities/university-of-leeds/programs/mba', y: 3 },
          { x: '/universities/gone/programs/old', y: 2 },
        ]
      : [
          { x: '/', y: 60 },
          { x: '/programs', y: 30 },
        ],
    referrer: [{ x: 'google.com', y: 12 }],
    utmSource: [{ x: 'instagram', y: 7 }],
    utmCampaign: [{ x: 'uk-2027', y: 5 }],
    country: [{ x: 'SA', y: 30 }],
    device: [{ x: 'mobile', y: 33 }],
    event: [
      { x: 'apply_click', y: 6 },
      { x: 'register', y: 3 },
    ],
  };
  return Response.json(data[type ?? ''] ?? []);
};

const staff = async (email: string, roleKey: string) => {
  const user = await owner
    .insertInto('users')
    .values({
      kind: 'staff',
      email,
      fullName: email,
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
  const res = await request(app)
    .post('/api/v1/auth/staff/login')
    .send({ email, password: PASSWORD });
  return res.body.data.accessToken as string;
};

const setAnalytics = (value: object) =>
  owner
    .updateTable('siteSettings')
    .set({ value: JSON.stringify(value) })
    .where('key', '=', 'analytics')
    .execute();

const visits = (
  who: string,
  a: Express = app,
  qs = 'from=2026-12-01&to=2026-12-07&tz=Asia/Riyadh',
) =>
  request(a)
    .get(`/api/v1/admin/reports/visits?${qs}`)
    .set({ authorization: `Bearer ${tokens[who]}` });

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
  appDb = createDb(pgEnv.appUrl, 5);
  const identity = {
    db: appDb,
    cookieSecure: false,
    settings: { jwtSecret: 'x'.repeat(40), accessTtlSeconds: 300, refreshTtlDays: 7 },
    loginRateLimit: { windowMs: 60_000, max: 10_000 },
  };
  app = createApp({
    logger: pino({ level: 'silent' }),
    identity: {
      ...identity,
      umami: { url: 'http://umami:3000/', apiKey: KEY },
      umamiFetch: fakeUmami,
    },
  });
  noKeyApp = createApp({ logger: pino({ level: 'silent' }), identity });
  tokens['admin'] = await staff('admin@afaq.test', 'admin');
  tokens['editor'] = await staff('editor@afaq.test', 'editor');
  const uni = await owner
    .insertInto('universities')
    .values({
      countryCode: 'GB',
      slug: 'university-of-leeds',
      nameAr: 'جامعة ليدز',
      nameEn: 'University of Leeds',
      isPublished: true,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await owner
    .insertInto('programs')
    .values({
      universityId: uni.id,
      slug: 'mba',
      nameAr: 'ماجستير إدارة الأعمال',
      nameEn: 'MBA',
      level: 'master',
      field: 'business',
      isPublished: true,
    })
    .execute();
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
});

describe('الزيارات من Umami في التقارير', () => {
  it('القياس المطفأ: configured=false بلا طلب إلى Umami', async () => {
    const res = await visits('admin');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ configured: false, reason: 'disabled' });
    expect(seen).toHaveLength(0);
  });

  it('بلا مفتاح API: يطلب ضبطه', async () => {
    await setAnalytics({ enabled: true, umamiWebsiteId: WEBSITE });
    const res = await visits('admin', noKeyApp);
    expect(res.body.data).toEqual({ configured: false, reason: 'no_api_key' });
  });

  it('صلاحية reports.read مطلوبة', async () => {
    expect((await visits('editor')).status).toBe(403);
  });

  it('يجمع الأرقام بالمفتاح السري وحدود الأيام بالمنطقة، ويسمّي صفحات التخصصات', async () => {
    seen.length = 0;
    const res = await visits('admin');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    const d = res.body.data;
    expect(d.configured).toBe(true);
    expect(d.totals).toEqual({
      visitors: 40,
      visits: 50,
      pageviews: 120,
      bounceRate: 40,
      avgVisitSeconds: 120,
      previous: { visitors: 20, visits: 25, pageviews: 50 },
    });
    expect(d.series).toEqual([
      { date: '2026-12-01', pageviews: 70, visitors: 25 },
      { date: '2026-12-02', pageviews: 50, visitors: 15 },
    ]);
    // العربي والإنجليزي للتخصص نفسه صف واحد، والمحذوف بلا اسم
    expect(d.programs).toEqual([
      {
        key: '/universities/university-of-leeds/programs/mba',
        count: 12,
        nameAr: 'ماجستير إدارة الأعمال',
        nameEn: 'MBA',
        universityAr: 'جامعة ليدز',
        universityEn: 'University of Leeds',
      },
      expect.objectContaining({ key: '/universities/gone/programs/old', nameAr: null }),
    ]);
    expect(d.utmSources).toEqual([{ key: 'instagram', count: 7 }]);
    expect(d.events).toEqual([
      { key: 'apply_click', count: 6 },
      { key: 'register', count: 3 },
    ]);
    // كل طلب داخلي بالمفتاح، والفترة من منتصف ليل الرياض (UTC+3)
    expect(seen.every((s) => s.auth === `Bearer ${KEY}`)).toBe(true);
    expect(seen.every((s) => s.url.origin === 'http://umami:3000')).toBe(true);
    const stats = seen.find((s) => s.url.pathname === `/api/websites/${WEBSITE}/stats`)!;
    expect(Number(stats.url.searchParams.get('startAt'))).toBe(Date.parse('2026-11-30T21:00:00Z'));
    expect(Number(stats.url.searchParams.get('endAt'))).toBe(
      Date.parse('2026-12-07T21:00:00Z') - 1,
    );
    const series = seen.find((s) => s.url.pathname.endsWith('/pageviews'))!;
    expect(series.url.searchParams.get('unit')).toBe('day');
    expect(series.url.searchParams.get('timezone')).toBe('Asia/Riyadh');
  });

  it('فترة أطول من 92 يوماً: سلسلة شهرية', async () => {
    seen.length = 0;
    const res = await visits('admin', app, 'from=2026-01-01&to=2026-12-07&tz=UTC');
    expect(res.body.data.series[0].date).toBe('2026-12');
    expect(
      seen.find((s) => s.url.pathname.endsWith('/pageviews'))!.url.searchParams.get('unit'),
    ).toBe('month');
  });

  it('أخطاء Umami برموز واضحة (502) دون كشف المفتاح', async () => {
    umamiStatus = 401;
    const auth = await visits('admin');
    expect(auth.status).toBe(502);
    expect(auth.body.error.code).toBe('ANALYTICS_AUTH');
    expect(JSON.stringify(auth.body)).not.toContain(KEY);
    umamiStatus = 500;
    expect((await visits('admin')).body.error.code).toBe('ANALYTICS_UNAVAILABLE');
    umamiStatus = 404;
    expect((await visits('admin')).body.error.code).toBe('ANALYTICS_WEBSITE');
    umamiStatus = 200;
  });

  it('مدخلات الفترة تُفحص', async () => {
    expect((await visits('admin', app, 'from=2026-12-09&to=2026-12-01')).status).toBe(400);
    expect((await visits('admin', app, 'tz=Not/AZone')).status).toBe(400);
  });
});
