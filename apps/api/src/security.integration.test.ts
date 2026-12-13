/**
 * فحص اختراق آلي (المرحلة 9): يمرّ على كل مسار مسجَّل في التطبيق فعلاً، لا على قائمة مكتوبة يدوياً،
 * فأي مسار جديد بلا حارس يُكتشف هنا. ومعه فحوص التوكن والأخطاء والحقن والوصول المتقاطع.
 * Automated pentest: walks every registered route, so a new unguarded route fails this suite.
 */
import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from './app.js';
import { createDb, type Db } from './db/index.js';
import { startTestPg, type TestPg } from './test/pg.js';
import { hashPassword } from './modules/identity/password.js';

const PASSWORD = 'Strong-Pass-2027!';
const SECRET = 'x'.repeat(40);

let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
const as = (who: string) => ({ authorization: `Bearer ${tokens[who]}` });

type Route = { method: string; path: string };

/** يجمع كل المسارات المسجّلة (Express 5: rawPath للموجّهات وroute.path للمسارات) */
const collectRoutes = (stack: unknown[], prefix = ''): Route[] => {
  const out: Route[] = [];
  for (const raw of stack) {
    const layer = raw as {
      rawPath?: string | string[];
      route?: { path: string | string[]; methods: Record<string, boolean> };
      handle?: { stack?: unknown[] };
    };
    if (layer.route) {
      const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      for (const p of paths) {
        for (const m of Object.keys(layer.route.methods)) out.push({ method: m, path: prefix + p });
      }
    } else if (layer.handle?.stack) {
      const base = typeof layer.rawPath === 'string' ? layer.rawPath : '';
      out.push(...collectRoutes(layer.handle.stack, prefix + base));
    }
  }
  return out;
};

const concrete = (p: string) =>
  p.replace(/:id\b|:[a-zA-Z]*Id\b/g, randomUUID()).replace(/:[a-zA-Z]+/g, 'x');

const send = (method: string, path: string) => {
  const r = request(app);
  const m = method as 'get' | 'post' | 'put' | 'patch' | 'delete';
  return r[m](path).send({});
};

const createUser = async (email: string, kind: 'staff' | 'student', role?: string) => {
  const user = await owner
    .insertInto('users')
    .values({
      kind,
      email,
      fullName: email.split('@')[0]!,
      phone: null,
      passwordHash: await hashPassword(PASSWORD),
      emailVerifiedAt: new Date(),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  if (role) {
    const r = await owner
      .selectFrom('roles')
      .select('id')
      .where('key', '=', role)
      .executeTakeFirstOrThrow();
    await owner.insertInto('userRoles').values({ userId: user.id, roleId: r.id }).execute();
  }
  return user.id;
};

const login = async (email: string, kind: 'staff' | 'student') => {
  const res = await request(app)
    .post(`/api/v1/auth/${kind}/login`)
    .send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
};

let routes: Route[];

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
  appDb = createDb(pgEnv.appUrl, 5);
  app = createApp({
    logger: pino({ level: 'silent' }),
    identity: {
      db: appDb,
      cookieSecure: true,
      settings: { jwtSecret: SECRET, accessTtlSeconds: 300, refreshTtlDays: 7 },
      loginRateLimit: { windowMs: 60_000, max: 10_000 },
    },
  });
  routes = collectRoutes((app as unknown as { router: { stack: unknown[] } }).router.stack);
  ids['viewer'] = await createUser('viewer@afaq.test', 'staff', 'viewer');
  ids['sara'] = await createUser('sara@afaq.test', 'student');
  ids['omar'] = await createUser('omar@afaq.test', 'student');
  tokens['viewer'] = await login('viewer@afaq.test', 'staff');
  tokens['sara'] = await login('sara@afaq.test', 'student');
  tokens['omar'] = await login('omar@afaq.test', 'student');
  ids['saraApp'] = (
    await owner
      .insertInto('applications')
      .values({
        studentId: ids['sara']!,
        programId: null,
        programNameAr: 'أ',
        programNameEn: 'A',
        programLevel: 'master',
        universityNameAr: 'ب',
        universityNameEn: 'B',
        countryCode: 'GB',
        intakeYear: 2027,
        intakeMonth: 9,
        status: 'submitted',
      })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
});

describe('حراسة كل المسارات المسجّلة', () => {
  it('يجد المسارات فعلاً (الفحص ليس فارغاً)', () => {
    const admin = routes.filter((r) => r.path.startsWith('/api/v1/admin/'));
    const portal = routes.filter((r) => r.path.startsWith('/api/v1/portal/'));
    expect(admin.length).toBeGreaterThan(60);
    expect(portal.length).toBeGreaterThan(15);
  });

  it('كل مسار إدارة يرفض الزائر (401) والطالب (403)', async () => {
    const leaks: string[] = [];
    for (const r of routes.filter((x) => x.path.startsWith('/api/v1/admin/'))) {
      const path = concrete(r.path);
      const anon = await send(r.method, path);
      if (anon.status !== 401) leaks.push(`anon ${r.method} ${r.path} → ${anon.status}`);
      const student = await send(r.method, path).set(as('sara'));
      if (student.status !== 403) leaks.push(`student ${r.method} ${r.path} → ${student.status}`);
    }
    expect(leaks).toEqual([]);
  });

  it('كل مسار بوابة يرفض الزائر (401) والموظف (403)', async () => {
    const leaks: string[] = [];
    for (const r of routes.filter((x) => x.path.startsWith('/api/v1/portal/'))) {
      const path = concrete(r.path);
      const anon = await send(r.method, path);
      if (anon.status !== 401) leaks.push(`anon ${r.method} ${r.path} → ${anon.status}`);
      const staff = await send(r.method, path).set(as('viewer'));
      if (staff.status !== 403) leaks.push(`staff ${r.method} ${r.path} → ${staff.status}`);
    }
    expect(leaks).toEqual([]);
  });

  it('مسارات الحساب تتطلب دخولاً', async () => {
    const leaks: string[] = [];
    for (const r of routes.filter((x) => x.path.startsWith('/api/v1/account/'))) {
      const res = await send(r.method, concrete(r.path));
      if (res.status !== 401) leaks.push(`${r.method} ${r.path} → ${res.status}`);
    }
    expect(leaks).toEqual([]);
  });

  it('صلاحية العرض فقط (viewer) لا تكتب في أي مسار إدارة', async () => {
    const writes: string[] = [];
    for (const r of routes.filter(
      (x) => x.path.startsWith('/api/v1/admin/') && x.method !== 'get',
    )) {
      const res = await send(r.method, concrete(r.path)).set(as('viewer'));
      // 403 = الصلاحية، 400/404 مقبولان فقط حيث يفحص المسار الجسم بعد الصلاحية؛ لا 2xx أبداً
      if (res.status < 300) writes.push(`${r.method} ${r.path} → ${res.status}`);
    }
    expect(writes).toEqual([]);
  });
});

describe('التوكن', () => {
  const tamper = async (claims: Record<string, unknown>, secret = SECRET, exp = '5m') =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(new TextEncoder().encode(secret));

  it('يرفض توكناً بسر آخر أو منتهياً أو alg=none أو بنوع مزوّر', async () => {
    const forged = await tamper({ sub: ids['sara'], kind: 'staff' }, 'y'.repeat(40));
    const none =
      Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url') +
      '.' +
      Buffer.from(JSON.stringify({ sub: ids['sara'], kind: 'staff' })).toString('base64url') +
      '.';
    const expired = await tamper({ sub: ids['viewer'], kind: 'staff' }, SECRET, '-1m');
    for (const tok of [forged, none, expired, 'garbage', '']) {
      const res = await request(app)
        .get('/api/v1/admin/students')
        .set({ authorization: `Bearer ${tok}` });
      expect(res.status).toBe(401);
    }
    // توكن طالب صحيح مع ادعاء kind=staff: الخادم يقارن النوع بالقاعدة
    const lying = await tamper({ sub: ids['sara'], kind: 'staff', pv: 1 });
    const res = await request(app)
      .get('/api/v1/admin/students')
      .set({ authorization: `Bearer ${lying}` });
    expect([401, 403]).toContain(res.status);
  });
});

describe('الوصول المتقاطع (IDOR) والحقن والأخطاء', () => {
  it('طالب لا يقرأ طلب غيره ولا يراسله ولا يسحبه', async () => {
    const base = `/api/v1/portal/applications/${ids['saraApp']}`;
    expect((await request(app).get(base).set(as('omar'))).status).toBe(404);
    expect(
      (await request(app).post(`${base}/messages`).set(as('omar')).send({ body: 'hi' })).status,
    ).toBe(404);
    expect((await request(app).post(`${base}/withdraw`).set(as('omar')).send({})).status).toBe(404);
    expect((await request(app).get(base).set(as('sara'))).status).toBe(200);
  });

  it('مدخلات الحقن في البحث لا تسبب 500 ولا تتجاوز الفلترة', async () => {
    for (const q of ["' or 1=1 --", '%', '_', '\\', "'); drop table users; --", '${{7*7}}']) {
      const res = await request(app)
        .get(`/api/v1/admin/students?search=${encodeURIComponent(q)}`)
        .set(as('viewer'));
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    }
    const users = await owner.selectFrom('users').select('id').execute();
    expect(users.length).toBe(3);
  });

  it('معرّف غير صالح = 400/404 بلا تفاصيل داخلية', async () => {
    const res = await request(app).get('/api/v1/admin/students/../../etc/passwd').set(as('viewer'));
    expect([400, 404]).toContain(res.status);
    const bad = await request(app).get('/api/v1/admin/students/not-a-uuid').set(as('viewer'));
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).not.toMatch(/stack|node_modules|at [A-Za-z]+ \(/);
  });

  it('لا يغيّر الطالب نوعه أو حالته أو بريده بحقول زائدة (mass assignment)', async () => {
    await request(app).put('/api/v1/portal/profile').set(as('sara')).send({
      fullName: 'سارة',
      kind: 'staff',
      status: 'active',
      email: 'x@evil.test',
      role: 'admin',
    });
    const u = await owner
      .selectFrom('users')
      .select(['kind', 'email'])
      .where('id', '=', ids['sara']!)
      .executeTakeFirstOrThrow();
    expect(u).toEqual({ kind: 'student', email: 'sara@afaq.test' });
  });

  it('الكوكي httpOnly وSecure وSameSite، ولا ترويسة X-Powered-By', async () => {
    const res = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'sara@afaq.test', password: PASSWORD });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=(Strict|Lax)/i);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.body.data.refreshToken).toBeUndefined();
  });

  it('رسالة الدخول نفسها لبريد غير موجود ولكلمة خاطئة (لا تعداد للحسابات)', async () => {
    const a = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'nobody@afaq.test', password: 'wrong-password-1' });
    const b = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'sara@afaq.test', password: 'wrong-password-1' });
    expect(a.status).toBe(b.status);
    expect(a.body.error.code).toBe(b.body.error.code);
    expect(a.body.error.message).toBe(b.body.error.message);
  });
});
