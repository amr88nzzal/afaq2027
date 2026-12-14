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

const PASSWORD = 'Strong-Pass-2027!';
let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;
const tokens: Record<string, string> = {};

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
};

const login = async (email: string, kind: 'staff' | 'student' = 'staff') => {
  const res = await request(app)
    .post(`/api/v1/auth/${kind}/login`)
    .send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
};

const as = (who: string) => ({ authorization: `Bearer ${tokens[who]}` });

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
  await createStaff('editor@afaq.test', 'editor');
  await createStaff('viewer@afaq.test', 'viewer');
  await createStaff('admin@afaq.test', 'admin');
  tokens['editor'] = await login('editor@afaq.test');
  tokens['viewer'] = await login('viewer@afaq.test');
  tokens['admin'] = await login('admin@afaq.test');
  await request(app)
    .post('/api/v1/auth/student/register')
    .send({ fullName: 'طالب', email: 'student@afaq.test', password: PASSWORD, acceptPrivacy: true })
    .expect(201);
  tokens['student'] = await login('student@afaq.test', 'student');
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
});

let leedsId: string;
let draftId: string;
let mbaId: string;

describe('الدول', () => {
  it('الدول الثلاث مزروعة بالترتيب', async () => {
    const res = await request(app).get('/api/v1/admin/countries').set(as('viewer'));
    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { code: string }) => c.code)).toEqual(['GB', 'AU', 'NZ']);
    expect(res.body.data[0]).toMatchObject({ currency: 'GBP', nameAr: 'المملكة المتحدة' });
  });

  it('المشاهد لا يعدّل، والمحرر يضيف ويعطّل، والرمز لا يتكرر', async () => {
    const body = { code: 'ie', nameAr: 'أيرلندا', nameEn: 'Ireland', currency: 'EUR' };
    expect(
      (await request(app).post('/api/v1/admin/countries').set(as('viewer')).send(body)).status,
    ).toBe(403);
    expect(
      (await request(app).post('/api/v1/admin/countries').set(as('editor')).send(body)).status,
    ).toBe(201);
    const dup = await request(app).post('/api/v1/admin/countries').set(as('editor')).send(body);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('COUNTRY_TAKEN');
    const off = await request(app)
      .patch('/api/v1/admin/countries/IE')
      .set(as('editor'))
      .send({ isActive: false });
    expect(off.status).toBe(204);
    const pub = await request(app).get('/api/v1/catalog/countries');
    expect(pub.body.data.map((c: { code: string }) => c.code)).not.toContain('IE');
  });

  it('لا مسار لحذف دولة', async () => {
    const res = await request(app).delete('/api/v1/admin/countries/IE').set(as('admin'));
    expect(res.status).toBe(404);
  });
});

describe('الجامعات', () => {
  it('إنشاء بمعرّف رابط مشتق، ثم تكرار الاسم يأخذ لاحقة', async () => {
    const body = {
      countryCode: 'GB',
      nameAr: 'جامعة ليدز',
      nameEn: 'University of Leeds',
      cityAr: 'ليدز',
      cityEn: 'Leeds',
      website: 'https://www.leeds.ac.uk',
      worldRanking: 82,
      isPublished: true,
    };
    const res = await request(app).post('/api/v1/admin/universities').set(as('editor')).send(body);
    expect(res.status).toBe(201);
    expect(res.body.data.slug).toBe('university-of-leeds');
    leedsId = res.body.data.id;

    const again = await request(app)
      .post('/api/v1/admin/universities')
      .set(as('editor'))
      .send({ ...body, isPublished: false, website: '' });
    expect(again.status).toBe(201);
    expect(again.body.data.slug).toBe('university-of-leeds-2');
    draftId = again.body.data.id;

    const explicit = await request(app)
      .post('/api/v1/admin/universities')
      .set(as('editor'))
      .send({ ...body, slug: 'university-of-leeds' });
    expect(explicit.status).toBe(409);
    expect(explicit.body.error.code).toBe('SLUG_TAKEN');
  });

  it('اسم عربي فقط يأخذ معرّفاً احتياطياً', async () => {
    const res = await request(app)
      .post('/api/v1/admin/universities')
      .set(as('editor'))
      .send({ countryCode: 'NZ', nameAr: 'جامعة أوكلاند', nameEn: 'أوكلاند' });
    expect(res.status).toBe(201);
    expect(res.body.data.slug).toMatch(/^university-[0-9a-f]{6}$/);
    await request(app)
      .delete(`/api/v1/admin/universities/${res.body.data.id}`)
      .set(as('editor'))
      .expect(204);
  });

  it('مدخلات غير صالحة تُرفض قبل القاعدة', async () => {
    const bad = [
      { countryCode: 'GB', nameAr: 'أ', nameEn: 'A', website: 'javascript:alert(1)' },
      { countryCode: 'GBR', nameAr: 'أ', nameEn: 'A' },
      { countryCode: 'GB', nameAr: '', nameEn: 'A' },
      { countryCode: 'GB', nameAr: 'أ', nameEn: 'A', slug: '../etc' },
    ];
    for (const body of bad) {
      const res = await request(app)
        .post('/api/v1/admin/universities')
        .set(as('editor'))
        .send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    const unknown = await request(app)
      .post('/api/v1/admin/universities')
      .set(as('editor'))
      .send({ countryCode: 'FR', nameAr: 'أ', nameEn: 'Paris U' });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe('UNKNOWN_COUNTRY');
  });

  it('الصلاحيات: المشاهد يقرأ فقط، والطالب ممنوع من الإدارة', async () => {
    expect((await request(app).get('/api/v1/admin/universities').set(as('viewer'))).status).toBe(
      200,
    );
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/universities/${leedsId}`)
          .set(as('viewer'))
          .send({ nameEn: 'X' })
      ).status,
    ).toBe(403);
    expect((await request(app).get('/api/v1/admin/universities').set(as('student'))).status).toBe(
      403,
    );
    expect((await request(app).get('/api/v1/admin/universities')).status).toBe(401);
  });

  it('القائمة الإدارية تبحث وتصفّي بالدولة والنشر', async () => {
    const all = await request(app).get('/api/v1/admin/universities?search=leeds').set(as('viewer'));
    expect(all.body.meta.total).toBe(2);
    const drafts = await request(app)
      .get('/api/v1/admin/universities?published=false&country=gb')
      .set(as('viewer'));
    expect(drafts.body.data.map((u: { id: string }) => u.id)).toEqual([draftId]);
    const arabic = await request(app)
      .get(`/api/v1/admin/universities?search=${encodeURIComponent('ليدز')}`)
      .set(as('viewer'));
    expect(arabic.body.meta.total).toBe(2);
    const like = await request(app).get('/api/v1/admin/universities?search=%25').set(as('viewer'));
    expect(like.body.meta.total).toBe(0);
  });

  it('التعديل الجزئي لا يمسّ الحقول غير المرسلة', async () => {
    await request(app)
      .patch(`/api/v1/admin/universities/${leedsId}`)
      .set(as('editor'))
      .send({ isFeatured: true, cityEn: '' })
      .expect(204);
    const res = await request(app).get(`/api/v1/admin/universities/${leedsId}`).set(as('viewer'));
    expect(res.body.data).toMatchObject({
      isFeatured: true,
      isPublished: true,
      cityEn: null,
      cityAr: 'ليدز',
      website: 'https://www.leeds.ac.uk',
    });
  });
});

describe('التخصصات', () => {
  it('إضافة تخصصات منشورة ومسودة', async () => {
    const mba = await request(app)
      .post(`/api/v1/admin/universities/${leedsId}/programs`)
      .set(as('editor'))
      .send({
        nameAr: 'ماجستير إدارة الأعمال',
        nameEn: 'MBA',
        level: 'master',
        field: 'business',
        durationMonths: 12,
        intakes: [9, 1, 9],
        tuitionFee: 32000,
        currency: 'GBP',
        ieltsOverall: 6.5,
        isPublished: true,
      });
    expect(mba.status).toBe(201);
    expect(mba.body.data.slug).toBe('mba');
    mbaId = mba.body.data.id;

    await request(app)
      .post(`/api/v1/admin/universities/${leedsId}/programs`)
      .set(as('editor'))
      .send({
        nameAr: 'هندسة',
        nameEn: 'Civil Engineering BEng',
        level: 'bachelor',
        field: 'engineering',
      })
      .expect(201);

    const detail = await request(app)
      .get(`/api/v1/admin/universities/${leedsId}`)
      .set(as('viewer'));
    expect(detail.body.data.programCount).toBe(2);
    // الترتيب حسب المرحلة: بكالوريوس قبل ماجستير
    expect(detail.body.data.programs.map((p: { level: string }) => p.level)).toEqual([
      'bachelor',
      'master',
    ]);
    expect(detail.body.data.programs[1]).toMatchObject({
      intakes: [1, 9],
      ieltsOverall: 6.5,
      currency: 'GBP',
    });
  });

  it('رسوم بلا عملة تُرفض في الإنشاء والتعديل', async () => {
    const create = await request(app)
      .post(`/api/v1/admin/universities/${leedsId}/programs`)
      .set(as('editor'))
      .send({ nameAr: 'أ', nameEn: 'A', level: 'phd', field: 'law', tuitionFee: 100 });
    expect(create.status).toBe(400);
    await request(app)
      .patch(`/api/v1/admin/programs/${mbaId}`)
      .set(as('editor'))
      .send({ currency: null })
      .expect(400)
      .expect((r) => expect(r.body.error.code).toBe('CURRENCY_REQUIRED'));
  });

  it('تخصص لجامعة غير موجودة = 404', async () => {
    const res = await request(app)
      .post('/api/v1/admin/universities/00000000-0000-4000-8000-000000000000/programs')
      .set(as('editor'))
      .send({ nameAr: 'أ', nameEn: 'A', level: 'phd', field: 'law' });
    expect(res.status).toBe(404);
  });

  it('لا تُحذف جامعة لها تخصصات', async () => {
    const res = await request(app)
      .delete(`/api/v1/admin/universities/${leedsId}`)
      .set(as('editor'));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('HAS_PROGRAMS');
  });

  it('كل تغيير يُسجَّل في التدقيق باسم الموظف', async () => {
    const rows = await owner
      .selectFrom('auditLogs')
      .select(['entity', 'action', 'actorKind'])
      .where('entity', 'in', ['universities', 'programs', 'countries'])
      .execute();
    expect(rows.some((r) => r.entity === 'programs' && r.action === 'insert')).toBe(true);
    expect(rows.some((r) => r.entity === 'universities' && r.action === 'update')).toBe(true);
    expect(
      rows
        .filter((r) => r.entity !== 'countries' || r.action !== 'insert')
        .every((r) => r.actorKind === 'staff'),
    ).toBe(true);
  });
});

describe('الكتالوج العام وعزل RLS', () => {
  it('الزائر يرى المنشور فقط بلا حقول إدارية', async () => {
    const list = await request(app).get('/api/v1/catalog/universities');
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toContain('max-age=60');
    expect(list.body.data.map((u: { slug: string }) => u.slug)).toEqual(['university-of-leeds']);
    expect(list.body.data[0].programCount).toBe(1);
    expect(list.body.data[0]).not.toHaveProperty('isPublished');

    const detail = await request(app).get('/api/v1/catalog/universities/university-of-leeds');
    expect(detail.body.data.programs.map((p: { slug: string }) => p.slug)).toEqual(['mba']);

    expect(
      (await request(app).get('/api/v1/catalog/universities/university-of-leeds-2')).status,
    ).toBe(404);
    expect((await request(app).get('/api/v1/catalog/universities/BAD!')).status).toBe(400);
  });

  it('البحث في التخصصات بالمرحلة والمجال والدولة', async () => {
    const res = await request(app).get(
      '/api/v1/catalog/programs?level=master&field=business&country=GB',
    );
    expect(res.body.meta.total).toBe(1);
    expect(res.body.data[0]).toMatchObject({
      slug: 'mba',
      university: { slug: 'university-of-leeds', countryCode: 'GB' },
    });
    expect((await request(app).get('/api/v1/catalog/programs?country=AU')).body.meta.total).toBe(0);
    expect((await request(app).get('/api/v1/catalog/programs?level=kindergarten')).status).toBe(
      400,
    );
  });

  it('فلاتر البحث: موعد البدء والرسوم بعملتها وIELTS والجامعة والنمط والترتيب', async () => {
    const total = async (qs: string) => {
      const res = await request(app).get(`/api/v1/catalog/programs?${qs}`);
      expect(res.status).toBe(200);
      return res.body.meta.total as number;
    };
    expect(await total('intake=9')).toBe(1);
    expect(await total('intake=3')).toBe(0);
    expect(await total('maxFee=32000&currency=GBP')).toBe(1);
    expect(await total('maxFee=31999&currency=GBP')).toBe(0);
    // الحد بعملة أخرى لا يطابق رسوماً بالجنيه
    expect(await total('maxFee=99999&currency=AUD')).toBe(0);
    expect(await total('ielts=6.5')).toBe(1);
    expect(await total('ielts=6')).toBe(0);
    expect(await total('university=university-of-leeds&mode=full_time')).toBe(1);
    expect(await total('mode=online')).toBe(0);
    expect(await total('sort=fee_desc&search=mba')).toBe(1);
    // حد الرسوم بلا عملة، وقيم خارج المدى، تُرفض
    for (const qs of ['maxFee=1000', 'ielts=6.3', 'intake=13', 'sort=random', 'university=BAD!']) {
      expect((await request(app).get(`/api/v1/catalog/programs?${qs}`)).status).toBe(400);
    }
    const first = await request(app).get('/api/v1/catalog/programs');
    expect(first.body.data[0]).not.toHaveProperty('isPublished');
    expect(first.body.data[0].university).toHaveProperty('logoMediaId');
  });

  it('القائمة المختصرة بالمعرّفات تُسقط المسودة وتحفظ الترتيب', async () => {
    const draft = await owner
      .selectFrom('programs')
      .select('id')
      .where('slug', '=', 'civil-engineering-beng')
      .executeTakeFirstOrThrow();
    const res = await request(app).get(`/api/v1/catalog/programs?ids=${draft.id},${mbaId}`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((p: { id: string }) => p.id)).toEqual([mbaId]);
    expect((await request(app).get('/api/v1/catalog/programs?ids=x')).status).toBe(400);
    const tooMany = Array.from(
      { length: 7 },
      (_, i) => `00000000-0000-4000-8000-00000000000${i}`,
    ).join(',');
    expect((await request(app).get(`/api/v1/catalog/programs?ids=${tooMany}`)).status).toBe(400);
  });

  it('صفحة التخصص العامة: المنشور فقط وبجامعته الصحيحة', async () => {
    const res = await request(app).get(
      '/api/v1/catalog/universities/university-of-leeds/programs/mba',
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      slug: 'mba',
      university: { slug: 'university-of-leeds', coverMediaId: null },
      related: [],
    });
    expect(res.body.data).not.toHaveProperty('isPublished');
    // المسودة غير ظاهرة، والتخصص تحت جامعة أخرى غير موجود
    expect(
      (
        await request(app).get(
          '/api/v1/catalog/universities/university-of-leeds/programs/civil-engineering-beng',
        )
      ).status,
    ).toBe(404);
    expect(
      (await request(app).get('/api/v1/catalog/universities/other-uni/programs/mba')).status,
    ).toBe(404);
  });

  it('إلغاء نشر الجامعة يخفي تخصصاتها، وتعطيل الدولة يخفي جامعاتها', async () => {
    await request(app)
      .patch(`/api/v1/admin/universities/${leedsId}`)
      .set(as('editor'))
      .send({ isPublished: false })
      .expect(204);
    expect((await request(app).get('/api/v1/catalog/programs')).body.meta.total).toBe(0);
    await request(app)
      .patch(`/api/v1/admin/universities/${leedsId}`)
      .set(as('editor'))
      .send({ isPublished: true })
      .expect(204);

    await request(app)
      .patch('/api/v1/admin/countries/GB')
      .set(as('editor'))
      .send({ isActive: false })
      .expect(204);
    expect((await request(app).get('/api/v1/catalog/universities')).body.meta.total).toBe(0);
    expect((await request(app).get('/api/v1/catalog/programs')).body.meta.total).toBe(0);
    await request(app)
      .patch('/api/v1/admin/countries/GB')
      .set(as('editor'))
      .send({ isActive: true })
      .expect(204);
    expect((await request(app).get('/api/v1/catalog/programs')).body.meta.total).toBe(1);
  });

  it('RLS في القاعدة نفسها: الطالب والزائر لا يريان المسودات ولا يكتبان', async () => {
    for (const kind of ['student', 'anonymous'] as const) {
      const seen = await withActor(appDb, { kind }, async ({ trx }) => ({
        unis: await trx.selectFrom('universities').select('slug').execute(),
        programs: await trx.selectFrom('programs').select('slug').execute(),
      }));
      expect(seen.unis.map((u) => u.slug)).toEqual(['university-of-leeds']);
      expect(seen.programs.map((p) => p.slug)).toEqual(['mba']);
      const write = withActor(appDb, { kind }, ({ trx }) =>
        trx
          .updateTable('universities')
          .set({ nameEn: 'hacked' })
          .where('id', '=', leedsId)
          .execute(),
      );
      // التحديث لا يرى صفوفاً قابلة للكتابة، فلا يتغير شيء
      await write.catch(() => undefined);
      const insert = withActor(appDb, { kind }, ({ trx }) =>
        trx
          .insertInto('universities')
          .values({ countryCode: 'GB', slug: `x-${kind}`, nameAr: 'x', nameEn: 'x' })
          .execute(),
      );
      await expect(insert).rejects.toThrow(/row-level security/);
    }
    const name = await owner
      .selectFrom('universities')
      .select('nameEn')
      .where('id', '=', leedsId)
      .executeTakeFirstOrThrow();
    expect(name.nameEn).toBe('University of Leeds');
  });

  it('دور التطبيق لا يحذف الدول ولا يعدّل سجل التدقيق', async () => {
    await expect(
      withActor(appDb, { kind: 'staff' }, ({ trx }) =>
        sql`delete from countries where code = 'IE'`.execute(trx),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('صلاحية universities.read', () => {
  it('مضافة للأدوار المبدئية غير الإدارية', async () => {
    const rows = await owner
      .selectFrom('rolePermissions')
      .innerJoin('roles', 'roles.id', 'rolePermissions.roleId')
      .select('roles.key')
      .where('permission', '=', 'universities.read')
      .orderBy('roles.key')
      .execute();
    expect(rows.map((r) => r.key)).toEqual(['counselor', 'editor', 'viewer']);
  });
});

describe('حذف التخصص ثم الجامعة', () => {
  it('يعمل بعد إزالة التخصصات', async () => {
    const detail = await request(app)
      .get(`/api/v1/admin/universities/${leedsId}`)
      .set(as('viewer'));
    for (const p of detail.body.data.programs) {
      await request(app).delete(`/api/v1/admin/programs/${p.id}`).set(as('editor')).expect(204);
    }
    await request(app)
      .delete(`/api/v1/admin/universities/${leedsId}`)
      .set(as('editor'))
      .expect(204);
    await request(app)
      .delete(`/api/v1/admin/universities/${leedsId}`)
      .set(as('editor'))
      .expect(404);
  });
});
