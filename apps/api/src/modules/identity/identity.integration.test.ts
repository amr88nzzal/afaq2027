import { pino } from 'pino';
import request from 'supertest';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { createDb, type Db } from '../../db/index.js';
import { withActor } from '../../db/context.js';
import { startTestPg, type TestPg } from '../../test/pg.js';
import { hashPassword } from './password.js';
import { MAX_FAILED_LOGINS } from './service.js';

const PASSWORD = 'Strong-Pass-2027!';
let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;

const createStaffUser = async (email: string, roleKey?: string, mustChange = false) => {
  const user = await owner
    .insertInto('users')
    .values({
      kind: 'staff',
      email,
      fullName: email.split('@')[0]!,
      phone: null,
      passwordHash: await hashPassword(PASSWORD),
      mustChangePassword: mustChange,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  if (roleKey) {
    const role = await owner
      .selectFrom('roles')
      .select('id')
      .where('key', '=', roleKey)
      .executeTakeFirstOrThrow();
    await owner.insertInto('userRoles').values({ userId: user.id, roleId: role.id }).execute();
  }
  return user.id;
};

const staffLogin = async (email: string, password = PASSWORD) => {
  const res = await request(app).post('/api/v1/auth/staff/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
};

const refreshCookieOf = (res: request.Response): string => {
  const raw = res.headers['set-cookie'] as unknown as string[];
  const cookie = raw.find((c) => c.startsWith('afaq_refresh='));
  expect(cookie).toBeTruthy();
  expect(cookie).toMatch(/HttpOnly/);
  expect(cookie).toMatch(/SameSite=Strict/);
  return cookie!.split(';')[0]!;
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
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
});

describe('الطلاب', () => {
  it('تسجيل ثم دخول ثم /me، والطالب ممنوع من الإدارة', async () => {
    const reg = await request(app).post('/api/v1/auth/student/register').send({
      fullName: 'سارة أحمد',
      email: 'Sara@Example.com',
      password: PASSWORD,
      acceptPrivacy: true,
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data.user).toMatchObject({ kind: 'student', email: 'sara@example.com' });
    refreshCookieOf(reg);

    const dup = await request(app).post('/api/v1/auth/student/register').send({
      fullName: 'سارة',
      email: 'sara@example.com',
      password: PASSWORD,
      acceptPrivacy: true,
    });
    expect(dup.status).toBe(409);

    const login = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'sara@example.com', password: PASSWORD });
    expect(login.status).toBe(200);
    const token = login.body.data.accessToken as string;

    const me = await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.permissions).toEqual([]);

    const admin = await request(app)
      .get('/api/v1/admin/users')
      .set('authorization', `Bearer ${token}`);
    expect(admin.status).toBe(403);
  });

  it('الطالب لا يدخل من بوابة الموظفين (رسالة موحّدة)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/staff/login')
      .send({ email: 'sara@example.com', password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('كلمة مرور ضعيفة تُرفض', async () => {
    const res = await request(app).post('/api/v1/auth/student/register').send({
      fullName: 'طالب',
      email: 'weak@example.com',
      password: 'qwertyuiop',
      acceptPrivacy: true,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('WEAK_PASSWORD');
  });

  it('RLS: الطالب يرى صفه فقط ولا يقرأ سجل التدقيق', async () => {
    await request(app)
      .post('/api/v1/auth/student/register')
      .send({ fullName: 'علي', email: 'ali@example.com', password: PASSWORD, acceptPrivacy: true })
      .expect(201);
    const ali = await owner
      .selectFrom('users')
      .select('id')
      .where('email', '=', 'ali@example.com')
      .executeTakeFirstOrThrow();
    const seen = await withActor(appDb, { kind: 'student', userId: ali.id }, async ({ trx }) => ({
      users: await trx.selectFrom('users').select('email').execute(),
      audit: await trx.selectFrom('auditLogs').select('id').execute(),
    }));
    expect(seen.users.map((u) => u.email)).toEqual(['ali@example.com']);
    expect(seen.audit).toEqual([]);
  });
});

describe('الجلسات', () => {
  it('تدوير توكن التحديث، وإعادة استعمال القديم تبطل السلسلة', async () => {
    await createStaffUser('rotate@afaq.test', 'viewer');
    const login = await request(app)
      .post('/api/v1/auth/staff/login')
      .send({ email: 'rotate@afaq.test', password: PASSWORD });
    const first = refreshCookieOf(login);

    const r1 = await request(app).post('/api/v1/auth/refresh').set('cookie', first);
    expect(r1.status).toBe(200);
    const second = refreshCookieOf(r1);

    // إعادة استعمال الأول = سرقة محتملة
    const reuse = await request(app).post('/api/v1/auth/refresh').set('cookie', first);
    expect(reuse.status).toBe(401);
    // والثاني أُبطل معه
    const after = await request(app).post('/api/v1/auth/refresh').set('cookie', second);
    expect(after.status).toBe(401);
  });

  it('الخروج يبطل توكن التحديث', async () => {
    const login = await request(app)
      .post('/api/v1/auth/staff/login')
      .send({ email: 'rotate@afaq.test', password: PASSWORD });
    const cookie = refreshCookieOf(login);
    await request(app).post('/api/v1/auth/logout').set('cookie', cookie).expect(204);
    await request(app).post('/api/v1/auth/refresh').set('cookie', cookie).expect(401);
  });

  it('قفل الحساب بعد محاولات فاشلة متتالية', async () => {
    await createStaffUser('lock@afaq.test');
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await request(app)
        .post('/api/v1/auth/staff/login')
        .send({ email: 'lock@afaq.test', password: 'wrong-password-x' })
        .expect(401);
    }
    const res = await request(app)
      .post('/api/v1/auth/staff/login')
      .send({ email: 'lock@afaq.test', password: PASSWORD });
    expect(res.status).toBe(423);
    const events = await owner
      .selectFrom('auditLogs')
      .select('action')
      .where('action', '=', 'account_locked')
      .execute();
    expect(events.length).toBe(1);
  });

  it('توكن مزوّر أو مفقود يُرفض', async () => {
    await request(app).get('/api/v1/auth/me').expect(401);
    await request(app)
      .get('/api/v1/auth/me')
      .set('authorization', 'Bearer abc.def.ghi')
      .expect(401);
  });
});

describe('كلمة المرور المؤقتة', () => {
  it('لا يعمل شيء قبل تغييرها، ثم تعمل الصلاحيات', async () => {
    await createStaffUser('temp@afaq.test', 'admin', true);
    const token = await staffLogin('temp@afaq.test');
    const blocked = await request(app)
      .get('/api/v1/admin/users')
      .set('authorization', `Bearer ${token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const changed = await request(app)
      .post('/api/v1/auth/change-password')
      .set('authorization', `Bearer ${token}`)
      .send({ currentPassword: PASSWORD, newPassword: 'New-Strong-Pass-99' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.user.mustChangePassword).toBe(false);

    const ok = await request(app)
      .get('/api/v1/admin/users')
      .set('authorization', `Bearer ${changed.body.data.accessToken}`);
    expect(ok.status).toBe(200);
  });
});

describe('الأدوار والصلاحيات', () => {
  let adminToken: string;

  beforeAll(async () => {
    await createStaffUser('boss@afaq.test', 'admin');
    adminToken = await staffLogin('boss@afaq.test');
  });

  it('المدير ينشئ موظفاً بكلمة مؤقتة ودور، والمستشار لا يرى المستخدمين', async () => {
    const roles = await request(app)
      .get('/api/v1/admin/roles')
      .set('authorization', `Bearer ${adminToken}`);
    const counselor = roles.body.data.find((r: { key: string }) => r.key === 'counselor');
    const created = await request(app)
      .post('/api/v1/admin/users')
      .set('authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'مستشار', email: 'c1@afaq.test', roleIds: [counselor.id] });
    expect(created.status).toBe(201);
    const temp = created.body.data.tempPassword as string;

    const login = await request(app)
      .post('/api/v1/auth/staff/login')
      .send({ email: 'c1@afaq.test', password: temp });
    expect(login.body.data.user.mustChangePassword).toBe(true);
    const changed = await request(app)
      .post('/api/v1/auth/change-password')
      .set('authorization', `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: temp, newPassword: 'Counselor-Pass-2027' });
    const token = changed.body.data.accessToken as string;
    expect(changed.body.data.user.permissions).toContain('applications.manage');

    await request(app)
      .get('/api/v1/admin/users')
      .set('authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('لا يُسند أحد دوراً بصلاحيات لا يملكها (منع رفع الصلاحيات)', async () => {
    const role = await request(app)
      .post('/api/v1/admin/roles')
      .set('authorization', `Bearer ${adminToken}`)
      .send({
        key: 'user_manager',
        nameAr: 'مدير مستخدمين',
        nameEn: 'User manager',
        permissions: ['users.read', 'users.manage'],
      });
    expect(role.status).toBe(201);
    await createStaffUser('um@afaq.test', 'user_manager');
    const token = await staffLogin('um@afaq.test');

    const roles = await request(app)
      .get('/api/v1/admin/roles')
      .set('authorization', `Bearer ${token}`);
    const adminRole = roles.body.data.find((r: { key: string }) => r.key === 'admin');
    const me = await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${token}`);

    const escalate = await request(app)
      .patch(`/api/v1/admin/users/${me.body.data.id}`)
      .set('authorization', `Bearer ${token}`)
      .send({ roleIds: [role.body.data.id, adminRole.id] });
    expect(escalate.status).toBe(403);

    const reset = await request(app)
      .post(`/api/v1/admin/users/${await idOf('boss@afaq.test')}/reset-password`)
      .set('authorization', `Bearer ${token}`);
    expect(reset.status).toBe(403);
  });

  it('دور النظام لا يُعدَّل، والدور المستخدم لا يُحذف', async () => {
    const roles = await request(app)
      .get('/api/v1/admin/roles')
      .set('authorization', `Bearer ${adminToken}`);
    const byKey = (k: string) => roles.body.data.find((r: { key: string }) => r.key === k);
    await request(app)
      .patch(`/api/v1/admin/roles/${byKey('admin').id}`)
      .set('authorization', `Bearer ${adminToken}`)
      .send({ permissions: [] })
      .expect(409);
    await request(app)
      .delete(`/api/v1/admin/roles/${byKey('counselor').id}`)
      .set('authorization', `Bearer ${adminToken}`)
      .expect(409);
  });

  it('تغيير صلاحيات الدور يسري فوراً على حامليه', async () => {
    await createStaffUser('v1@afaq.test', 'viewer');
    const token = await staffLogin('v1@afaq.test');
    const before = await request(app)
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${token}`);
    expect(before.body.data.permissions).not.toContain('audit.read');
    const viewer = await owner
      .selectFrom('roles')
      .select('id')
      .where('key', '=', 'viewer')
      .executeTakeFirstOrThrow();
    await request(app)
      .patch(`/api/v1/admin/roles/${viewer.id}`)
      .set('authorization', `Bearer ${adminToken}`)
      .send({ permissions: ['students.read', 'applications.read', 'audit.read'] })
      .expect(204);
    // التوكن القديم يُرفض (401) فتجدده الواجهة تلقائياً، والجديد يحمل الصلاحية
    await request(app)
      .get('/api/v1/admin/audit')
      .set('authorization', `Bearer ${token}`)
      .expect(401);
    await request(app)
      .get('/api/v1/admin/audit')
      .set('authorization', `Bearer ${await staffLogin('v1@afaq.test')}`)
      .expect(200);
  });

  it('تغيير كلمة المرور يُبطل توكنات الوصول القائمة على الأجهزة الأخرى فوراً', async () => {
    await createStaffUser('pw@afaq.test', 'viewer');
    const stolen = await staffLogin('pw@afaq.test');
    const mine = await staffLogin('pw@afaq.test');
    const changed = await request(app)
      .post('/api/v1/auth/change-password')
      .set('authorization', `Bearer ${mine}`)
      .send({ currentPassword: PASSWORD, newPassword: 'Another-Strong-Pass-77' });
    expect(changed.status).toBe(200);
    await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${stolen}`).expect(401);
    // جلسة هذا الجهاز الجديدة تعمل
    await request(app)
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${changed.body.data.accessToken}`)
      .expect(200);
  });

  it('تعطيل مستخدم يبطل وصوله فوراً، ولا يعطّل المدير نفسه', async () => {
    const id = await createStaffUser('gone@afaq.test', 'viewer');
    const token = await staffLogin('gone@afaq.test');
    await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${token}`).expect(200);
    await request(app)
      .patch(`/api/v1/admin/users/${id}`)
      .set('authorization', `Bearer ${adminToken}`)
      .send({ status: 'disabled' })
      .expect(204);
    await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${token}`).expect(401);

    const bossId = await idOf('boss@afaq.test');
    const self = await request(app)
      .patch(`/api/v1/admin/users/${bossId}`)
      .set('authorization', `Bearer ${adminToken}`)
      .send({ status: 'disabled' });
    expect(self.body.error.code).toBe('CANNOT_DISABLE_SELF');
  });
});

describe('سجل التدقيق', () => {
  it('يسجّل الدخول وتغيير الأدوار، ولا يقبل التعديل أو الحذف حتى من المالك', async () => {
    const rows = await owner.selectFrom('auditLogs').select(['action', 'entity']).execute();
    const actions = new Set(rows.map((r) => `${r.entity}:${r.action}`));
    expect(actions).toContain('users:login');
    expect(actions).toContain('user_roles:insert');
    expect(actions).toContain('role_permissions:insert');
    expect(actions).toContain('users:password_changed');

    await expect(sql`update audit_logs set action = 'x'`.execute(owner)).rejects.toThrow(
      /append-only/,
    );
    await expect(sql`delete from audit_logs`.execute(owner)).rejects.toThrow(/append-only/);
    // دور التطبيق لا يملك الصلاحية أصلاً
    await expect(
      withActor(appDb, { kind: 'system' }, ({ trx }) => sql`delete from audit_logs`.execute(trx)),
    ).rejects.toThrow(/permission denied/);
  });

  it('لا تظهر كلمة المرور المجزأة في السجل', async () => {
    const rows = await owner.selectFrom('auditLogs').select(['before', 'after']).execute();
    expect(JSON.stringify(rows)).not.toMatch(/password_hash|argon2/);
  });

  it('الواجهة ترسل أسماء الأدوار والمستخدمين بدل معرّفاتها', async () => {
    await createStaffUser('ref-boss@afaq.test', 'admin');
    const token = await staffLogin('ref-boss@afaq.test');
    const res = await request(app)
      .get('/api/v1/admin/audit?entity=user_roles&pageSize=100')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    const row = res.body.data.find(
      (r: { action: string; after: { roleId?: string } | null }) =>
        r.action === 'insert' && r.after?.roleId,
    );
    expect(row).toBeTruthy();
    const roleRef = row.refs[row.after.roleId];
    expect(roleRef.ar).toBeTruthy();
    expect(roleRef.en).toBeTruthy();
    expect(row.refs[row.after.userId].ar).toBeTruthy();
    // الدخول: معرّف الكيان مستخدم، فيُرسل اسمه
    const logins = await request(app)
      .get('/api/v1/admin/audit?entity=users&action=login&pageSize=5')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    const login = logins.body.data[0];
    expect(login.refs[login.entityId].ar).toBeTruthy();
  });

  it('واجهة السجل تتطلب audit.read', async () => {
    await createStaffUser('ed@afaq.test', 'editor');
    const token = await staffLogin('ed@afaq.test');
    await request(app)
      .get('/api/v1/admin/audit')
      .set('authorization', `Bearer ${token}`)
      .expect(403);
  });
});

const idOf = async (email: string): Promise<string> =>
  (
    await owner
      .selectFrom('users')
      .select('id')
      .where('email', '=', email)
      .executeTakeFirstOrThrow()
  ).id;

describe('حدّ المعدّل', () => {
  it('التجديد في دلو مستقل: فتح صفحات كثيرة لا يمنع الدخول ولا يُخرج المستخدم', async () => {
    const strict = createApp({
      logger: pino({ level: 'silent' }),
      identity: {
        db: appDb,
        cookieSecure: false,
        settings: { jwtSecret: 'x'.repeat(40), accessTtlSeconds: 300, refreshTtlDays: 7 },
        loginRateLimit: { windowMs: 60_000, max: 3 },
      },
    });
    // كل فتح للتطبيق يجدّد الجلسة: أكثر من حدّ الدخول بكثير
    for (let i = 0; i < 10; i++) {
      expect((await request(strict).post('/api/v1/auth/refresh')).status).toBe(204);
    }
    const login = await request(strict)
      .post('/api/v1/auth/student/login')
      .send({ email: 'nobody@afaq.test', password: 'wrong-password-1' });
    expect(login.status).toBe(401);
    // حدّ الدخول نفسه ما زال يعمل
    for (let i = 0; i < 3; i++) {
      await request(strict)
        .post('/api/v1/auth/student/login')
        .send({ email: 'nobody@afaq.test', password: 'wrong-password-1' });
    }
    expect(
      (
        await request(strict)
          .post('/api/v1/auth/student/login')
          .send({ email: 'nobody@afaq.test', password: 'wrong-password-1' })
      ).status,
    ).toBe(429);
  });
});
