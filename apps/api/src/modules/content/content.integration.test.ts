import { pino } from 'pino';
import request from 'supertest';
import sharp from 'sharp';
import { sql } from 'kysely';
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

const png = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 4, background: '#22aa88' } })
    .png()
    .toBuffer();
const upload = (who: string, body: Buffer, name = 'logo.png', query = '') =>
  request(app)
    .post(`/api/v1/admin/media${query}`)
    .set(as(who))
    .set('content-type', 'application/octet-stream')
    .set('x-file-name', encodeURIComponent(name))
    .send(body);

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
  await createStaff('counselor@afaq.test', 'counselor');
  await createStaff('admin@afaq.test', 'admin');
  for (const who of ['editor', 'viewer', 'counselor', 'admin']) {
    tokens[who] = await login(`${who}@afaq.test`);
  }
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

let logoId: string;

describe('مكتبة الوسائط', () => {
  it('الرفع يعيد ترميز الصورة WebP ويصغّر الكبيرة ويزيل البيانات الوصفية', async () => {
    const big = await sharp({
      create: { width: 3000, height: 1500, channels: 3, background: '#335577' },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: 'secret-gps-owner' } } })
      .toBuffer();
    const res = await upload('editor', big, 'غلاف/../كبير.jpg', '?altAr=غلاف&altEn=Cover');
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      fileName: 'غلاف_.._كبير.webp',
      mimeType: 'image/webp',
      width: 2000,
      height: 1000,
      altAr: 'غلاف',
      altEn: 'Cover',
      usageCount: 0,
    });
    const file = await request(app).get(`/api/v1/media/${res.body.data.id}`);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/webp');
    expect(file.headers['cache-control']).toContain('immutable');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    const meta = await sharp(file.body as Buffer).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect((file.body as Buffer).includes(Buffer.from('secret-gps-owner'))).toBe(false);
    // ETag يتيح 304
    const again = await request(app)
      .get(`/api/v1/media/${res.body.data.id}`)
      .set('if-none-match', file.headers['etag']!);
    expect(again.status).toBe(304);
  });

  it('محرر الجامعات يرفع شعاراً، والمستشار والطالب ممنوعان', async () => {
    const res = await upload('editor', await png(400, 200));
    expect(res.status).toBe(201);
    logoId = res.body.data.id;
    expect((await upload('counselor', await png(10, 10))).status).toBe(403);
    expect((await upload('student', await png(10, 10))).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/media').set(as('viewer'))).status).toBe(403);
  });

  it('الأنواع غير المسموحة والتالفة وSVG الخطر تُرفض', async () => {
    const pdf = Buffer.from('%PDF-1.7\n...');
    expect((await upload('editor', pdf, 'x.png')).body.error.code).toBe('FILE_TYPE_NOT_ALLOWED');
    const gif = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1');
    expect((await upload('editor', gif)).status).toBe(415);
    const broken = Buffer.concat([(await png(50, 50)).subarray(0, 40)]);
    expect((await upload('editor', broken)).body.error.code).toBe('IMAGE_INVALID');
    const evil = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>',
    );
    const res = await upload('editor', evil, 'evil.svg');
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('SVG_UNSAFE');
    expect((await upload('editor', Buffer.alloc(0))).body.error.code).toBe('EMPTY_FILE');
  });

  it('SVG النظيف يُحوَّل إلى WebP', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="teal"/></svg>',
    );
    const res = await upload('editor', svg, 'brand.svg');
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ fileName: 'brand.webp', mimeType: 'image/webp' });
  });

  it('الملف الكبير يُرفض بـ 413', async () => {
    const res = await upload('editor', Buffer.alloc(5 * 1024 * 1024 + 10, 1));
    expect(res.status).toBe(413);
  });

  it('شعار الجامعة يُربط، والصورة المستعملة لا تُحذف', async () => {
    const uni = await request(app)
      .post('/api/v1/admin/universities')
      .set(as('editor'))
      .send({ countryCode: 'GB', nameAr: 'ليدز', nameEn: 'Leeds', logoMediaId: logoId })
      .expect(201);
    const detail = await request(app)
      .get(`/api/v1/admin/universities/${uni.body.data.id}`)
      .set(as('editor'));
    expect(detail.body.data.logoMediaId).toBe(logoId);

    const list = await request(app).get('/api/v1/admin/media?search=logo').set(as('editor'));
    expect(list.body.data.find((m: { id: string }) => m.id === logoId).usageCount).toBe(1);

    const del = await request(app).delete(`/api/v1/admin/media/${logoId}`).set(as('editor'));
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('MEDIA_IN_USE');

    const bad = await request(app)
      .patch(`/api/v1/admin/universities/${uni.body.data.id}`)
      .set(as('editor'))
      .send({ logoMediaId: '00000000-0000-4000-8000-000000000000' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('UNKNOWN_MEDIA');

    await request(app)
      .patch(`/api/v1/admin/universities/${uni.body.data.id}`)
      .set(as('editor'))
      .send({ logoMediaId: null })
      .expect(204);
    await request(app).delete(`/api/v1/admin/media/${logoId}`).set(as('editor')).expect(204);
    expect((await request(app).get(`/api/v1/media/${logoId}`)).status).toBe(404);
    expect((await request(app).get('/api/v1/media/not-a-uuid')).status).toBe(404);
  });

  it('صورة غلاف الجامعة تُربط وتظهر للعامة وتُحسب في الاستعمال', async () => {
    const cover = (await upload('editor', await png(64, 36), 'campus.png')).body.data;
    const uni = await request(app)
      .post('/api/v1/admin/universities')
      .set(as('editor'))
      .send({
        countryCode: 'GB',
        nameAr: 'غلاسكو',
        nameEn: 'Glasgow',
        coverMediaId: cover.id,
        isPublished: true,
      })
      .expect(201);
    const pub = await request(app).get('/api/v1/catalog/universities/glasgow').expect(200);
    expect(pub.body.data.coverMediaId).toBe(cover.id);
    const list = await request(app).get('/api/v1/admin/media?search=campus').set(as('editor'));
    expect(list.body.data.find((m: { id: string }) => m.id === cover.id).usageCount).toBe(1);
    await request(app).delete(`/api/v1/admin/media/${cover.id}`).set(as('editor')).expect(409);
    const bad = await request(app)
      .patch(`/api/v1/admin/universities/${uni.body.data.id}`)
      .set(as('editor'))
      .send({ coverMediaId: '00000000-0000-4000-8000-000000000000' });
    expect(bad.body.error.code).toBe('UNKNOWN_MEDIA');
  });

  it('النص البديل يُعدَّل، والتدقيق يسجّل الرفع بلا بايتات', async () => {
    const m = (await upload('editor', await png(20, 20))).body.data;
    await request(app)
      .patch(`/api/v1/admin/media/${m.id}`)
      .set(as('editor'))
      .send({ altAr: 'شعار', altEn: '' })
      .expect(204);
    const row = await owner
      .selectFrom('media')
      .select(['altAr', 'altEn'])
      .where('id', '=', m.id)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ altAr: 'شعار', altEn: null });
    const audit = await owner
      .selectFrom('auditLogs')
      .select(['action', 'after'])
      .where('entity', '=', 'media')
      .where('entityId', '=', m.id)
      .execute();
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['insert', 'update']));
    expect(JSON.stringify(audit)).not.toContain('"data"');
  });
});

let aboutId: string;
let articleId: string;

describe('الصفحات والمقالات', () => {
  it('المحرر ينشئ صفحة منشورة بمعرّف مشتق ويُختم وقت النشر', async () => {
    const res = await request(app).post('/api/v1/admin/posts').set(as('editor')).send({
      kind: 'page',
      titleAr: 'من نحن',
      titleEn: 'About Us',
      summaryAr: 'وكالة قبول جامعي',
      bodyAr: '## قصتنا\n\nنساعد الطلاب.',
      bodyEn: '## Our story',
      isPublished: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.slug).toBe('about-us');
    aboutId = res.body.data.id;
    const detail = await request(app).get(`/api/v1/admin/posts/${aboutId}`).set(as('editor'));
    expect(detail.body.data).toMatchObject({
      kind: 'page',
      isPublished: true,
      bodyAr: '## قصتنا\n\nنساعد الطلاب.',
      summaryEn: null,
      updatedByName: 'editor',
    });
    expect(detail.body.data.publishedAt).toBeTruthy();
  });

  it('نفس المعرّف مسموح بين الصفحات والمقالات، وممنوع داخل النوع', async () => {
    const art = await request(app)
      .post('/api/v1/admin/posts')
      .set(as('editor'))
      .send({ kind: 'article', titleAr: 'عن', titleEn: 'About Us', slug: 'about-us' });
    expect(art.status).toBe(201);
    articleId = art.body.data.id;
    const dup = await request(app)
      .post('/api/v1/admin/posts')
      .set(as('editor'))
      .send({ kind: 'page', titleAr: 'عن', titleEn: 'X', slug: 'about-us' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('SLUG_TAKEN');
  });

  it('الزائر يرى المنشور فقط، والمسودة 404', async () => {
    const page = await request(app).get('/api/v1/content/posts/page/about-us');
    expect(page.status).toBe(200);
    expect(page.body.data).toMatchObject({ titleEn: 'About Us', bodyEn: '## Our story' });
    expect(page.body.data).not.toHaveProperty('isPublished');
    expect(page.body.data).not.toHaveProperty('updatedByName');
    expect(page.body.data).not.toHaveProperty('id');
    expect(page.headers['cache-control']).toContain('max-age=60');
    expect((await request(app).get('/api/v1/content/posts/article/about-us')).status).toBe(404);
    const list = await request(app).get('/api/v1/content/posts?kind=article');
    expect(list.body.meta.total).toBe(0);
  });

  it('النشر المجدول لا يظهر قبل وقته، ثم إلغاء النشر يخفيه ويحفظ التاريخ', async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    await request(app)
      .patch(`/api/v1/admin/posts/${articleId}`)
      .set(as('editor'))
      .send({ isPublished: true, publishedAt: future })
      .expect(204);
    expect((await request(app).get('/api/v1/content/posts/article/about-us')).status).toBe(404);

    await request(app)
      .patch(`/api/v1/admin/posts/${articleId}`)
      .set(as('editor'))
      .send({ publishedAt: null })
      .expect(204);
    const now = await request(app).get('/api/v1/content/posts/article/about-us');
    expect(now.status).toBe(200);
    const stamped = now.body.data.publishedAt as string;

    await request(app)
      .patch(`/api/v1/admin/posts/${articleId}`)
      .set(as('editor'))
      .send({ isPublished: false })
      .expect(204);
    expect((await request(app).get('/api/v1/content/posts/article/about-us')).status).toBe(404);
    await request(app)
      .patch(`/api/v1/admin/posts/${articleId}`)
      .set(as('editor'))
      .send({ isPublished: true })
      .expect(204);
    const back = await request(app).get('/api/v1/content/posts/article/about-us');
    expect(back.body.data.publishedAt).toBe(stamped);
  });

  it('الصلاحيات والمدخلات: المشاهد والطالب ممنوعان، والمدخل الخطأ يُرفض', async () => {
    for (const who of ['viewer', 'counselor', 'student']) {
      expect(
        (await request(app).get('/api/v1/admin/posts?kind=page').set(as(who))).status,
        who,
      ).toBe(403);
    }
    const bad = [
      { kind: 'news', titleAr: 'أ', titleEn: 'A' },
      { kind: 'page', titleAr: '', titleEn: 'A' },
      { kind: 'page', titleAr: 'أ', titleEn: 'A', slug: '../x' },
      { kind: 'page', titleAr: 'أ', titleEn: 'A', summaryAr: 'x'.repeat(301) },
      { kind: 'page', titleAr: 'أ', titleEn: 'A', publishedAt: 'tomorrow' },
    ];
    for (const body of bad) {
      const res = await request(app).post('/api/v1/admin/posts').set(as('editor')).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    const unknown = await request(app)
      .patch(`/api/v1/admin/posts/${aboutId}`)
      .set(as('editor'))
      .send({ coverMediaId: '00000000-0000-4000-8000-000000000000' });
    expect(unknown.body.error.code).toBe('UNKNOWN_MEDIA');
  });

  it('البحث والتصفية في الإدارة، ثم الحذف', async () => {
    const res = await request(app)
      .get('/api/v1/admin/posts?kind=page&published=true&search=about')
      .set(as('editor'));
    expect(res.body.data.map((p: { id: string }) => p.id)).toEqual([aboutId]);
    await request(app).delete(`/api/v1/admin/posts/${articleId}`).set(as('editor')).expect(204);
    expect(
      (await request(app).delete(`/api/v1/admin/posts/${articleId}`).set(as('editor'))).status,
    ).toBe(404);
  });

  it('RLS: دور التطبيق بفاعل مجهول لا يقرأ المسودات حتى باستعلام مباشر', async () => {
    await request(app)
      .post('/api/v1/admin/posts')
      .set(as('editor'))
      .send({ kind: 'page', titleAr: 'سرّي', titleEn: 'Secret draft' })
      .expect(201);
    const rows = await appDb.transaction().execute(async (trx) => {
      await sql`select set_config('app.kind', 'anonymous', true)`.execute(trx);
      return trx.selectFrom('posts').select('titleEn').execute();
    });
    expect(rows.map((r) => r.titleEn)).toEqual(['About Us']);
  });
});

describe('الفقرات', () => {
  it('الفقرات المزروعة موجودة ومعطّلة، والزائر لا يراها', async () => {
    const res = await request(app).get('/api/v1/admin/blocks').set(as('editor'));
    expect(res.body.data.map((b: { key: string }) => b.key)).toEqual(
      expect.arrayContaining(['home.hero', 'footer.about']),
    );
    const site = await request(app).get('/api/v1/content/site');
    expect(site.status).toBe(200);
    expect(site.body.data.blocks).toEqual([]);
  });

  it('تعديل وتفعيل فقرة يظهرها للزائر، والرابط الخطر يُرفض', async () => {
    const list = await request(app).get('/api/v1/admin/blocks').set(as('editor'));
    const hero = list.body.data.find((b: { key: string }) => b.key === 'home.hero');
    for (const linkUrl of ['javascript:alert(1)', '//evil.com', 'http://plain.com']) {
      const bad = await request(app)
        .patch(`/api/v1/admin/blocks/${hero.id}`)
        .set(as('editor'))
        .send({ linkUrl });
      expect(bad.status, linkUrl).toBe(400);
    }
    await request(app)
      .patch(`/api/v1/admin/blocks/${hero.id}`)
      .set(as('editor'))
      .send({
        titleAr: 'ادرس في بريطانيا',
        titleEn: 'Study in the UK',
        linkUrl: '/consultation',
        linkLabelAr: 'احجز استشارة',
        isActive: true,
      })
      .expect(204);
    const site = await request(app).get('/api/v1/content/site');
    expect(site.body.data.blocks).toEqual([
      expect.objectContaining({
        key: 'home.hero',
        titleEn: 'Study in the UK',
        linkUrl: '/consultation',
      }),
    ]);
    expect(site.body.data.blocks[0]).not.toHaveProperty('isActive');
    const del = await request(app).delete(`/api/v1/admin/blocks/${hero.id}`).set(as('editor'));
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('BLOCK_REQUIRED');
  });

  it('إضافة فقرة بمفتاح جديد، والمفتاح المكرر أو غير الصالح يُرفض، ثم الحذف', async () => {
    const res = await request(app)
      .post('/api/v1/admin/blocks')
      .set(as('editor'))
      .send({ key: 'home.partners', titleAr: 'شركاؤنا' });
    expect(res.status).toBe(201);
    const dup = await request(app)
      .post('/api/v1/admin/blocks')
      .set(as('editor'))
      .send({ key: 'home.partners' });
    expect(dup.body.error.code).toBe('BLOCK_KEY_TAKEN');
    for (const key of ['home', 'home hero', 'home..x', 'a.b.c.d.e']) {
      expect(
        (await request(app).post('/api/v1/admin/blocks').set(as('editor')).send({ key })).status,
        key,
      ).toBe(400);
    }
    await request(app)
      .delete(`/api/v1/admin/blocks/${res.body.data.id}`)
      .set(as('editor'))
      .expect(204);
    expect((await request(app).get('/api/v1/admin/blocks').set(as('viewer'))).status).toBe(403);
  });
});

describe('الإعدادات', () => {
  it('مدير النظام فقط يقرأ ويعدّل؛ المحرر ممنوع', async () => {
    expect((await request(app).get('/api/v1/admin/settings').set(as('editor'))).status).toBe(403);
    const res = await request(app).get('/api/v1/admin/settings').set(as('admin'));
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual([
      'analytics',
      'contact',
      'conversion',
      'seo',
      'social',
    ]);
  });

  it('حفظ بيانات التواصل يحوّل الفارغ null ويظهر للزائر', async () => {
    await request(app)
      .put('/api/v1/admin/settings/contact')
      .set(as('admin'))
      .send({ email: 'Info@Afaq.test', phone: '+44 20 1234 5678', addressAr: '' })
      .expect(204);
    const site = await request(app).get('/api/v1/content/site');
    expect(site.body.data.settings.contact).toMatchObject({
      email: 'info@afaq.test',
      phone: '+44 20 1234 5678',
      addressAr: null,
    });
  });

  it('زر واتساب: الإطفاء والرسالة الجاهزة تُحفظ وتصل للزائر، والرسالة الطويلة 400', async () => {
    await request(app)
      .put('/api/v1/admin/settings/contact')
      .set(as('admin'))
      .send({ whatsapp: '+966 50 876 5432', whatsappButton: false, whatsappMessageAr: 'مرحباً' })
      .expect(204);
    const site = await request(app).get('/api/v1/content/site');
    expect(site.body.data.settings.contact).toMatchObject({
      whatsapp: '+966 50 876 5432',
      whatsappButton: false,
      whatsappMessageAr: 'مرحباً',
    });
    const long = await request(app)
      .put('/api/v1/admin/settings/contact')
      .set(as('admin'))
      .send({ whatsappMessageEn: 'x'.repeat(301) });
    expect(long.status).toBe(400);
  });

  it('قياس الزيارات: معرّف Umami بصيغة UUID فقط، ويصل للزائر', async () => {
    const bad = await request(app)
      .put('/api/v1/admin/settings/analytics')
      .set(as('admin'))
      .send({ enabled: true, umamiWebsiteId: '"><script>' });
    expect(bad.status).toBe(400);
    expect(
      (await request(app).put('/api/v1/admin/settings/analytics').set(as('editor')).send({}))
        .status,
    ).toBe(403);
    await request(app)
      .put('/api/v1/admin/settings/analytics')
      .set(as('admin'))
      .send({ enabled: true, umamiWebsiteId: 'A1B2C3D4-0000-4000-8000-000000000001' })
      .expect(204);
    const site = await request(app).get('/api/v1/content/site');
    expect(site.body.data.settings.analytics).toEqual({
      enabled: true,
      umamiWebsiteId: 'a1b2c3d4-0000-4000-8000-000000000001',
    });
  });

  it('روابط التواصل https فقط، والمفتاح المجهول 400، وصورة المشاركة يجب أن تكون موجودة', async () => {
    const bad = await request(app)
      .put('/api/v1/admin/settings/social')
      .set(as('admin'))
      .send({ facebook: 'javascript:alert(1)' });
    expect(bad.status).toBe(400);
    expect(
      (await request(app).put('/api/v1/admin/settings/smtp').set(as('admin')).send({})).status,
    ).toBe(400);
    const og = await request(app)
      .put('/api/v1/admin/settings/seo')
      .set(as('admin'))
      .send({ ogImageMediaId: '00000000-0000-4000-8000-000000000000' });
    expect(og.body.error.code).toBe('UNKNOWN_MEDIA');

    const img = (await upload('admin', await png(1200, 630))).body.data;
    await request(app)
      .put('/api/v1/admin/settings/seo')
      .set(as('admin'))
      .send({ titleAr: 'آفاق', ogImageMediaId: img.id })
      .expect(204);
    // صورة المشاركة تُعدّ استعمالاً فلا تُحذف
    const del = await request(app).delete(`/api/v1/admin/media/${img.id}`).set(as('editor'));
    expect(del.body.error.code).toBe('MEDIA_IN_USE');
  });

  it('الحقول المجهولة تُهمل ولا تُخزَّن', async () => {
    await request(app)
      .put('/api/v1/admin/settings/social')
      .set(as('admin'))
      .send({ instagram: 'https://instagram.com/afaq', evil: '<script>' })
      .expect(204);
    const row = await owner
      .selectFrom('siteSettings')
      .select('value')
      .where('key', '=', 'social')
      .executeTakeFirstOrThrow();
    expect(row.value).toEqual({ instagram: 'https://instagram.com/afaq' });
  });
});
