import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { createDb, type Db } from '../../db/index.js';
import { startTestPg, type TestPg } from '../../test/pg.js';

const ORIGIN = 'https://afaq.test';
let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;

const head = (path: string) =>
  request(app).get('/api/v1/seo/head').set('x-original-uri', path).expect(200);

const setSeo = (value: Record<string, unknown>) =>
  owner
    .updateTable('siteSettings')
    .set({ value: JSON.stringify(value) })
    .where('key', '=', 'seo')
    .execute();

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
  appDb = createDb(pgEnv.appUrl, 5);
  app = createApp({
    logger: pino({ level: 'silent' }),
    identity: {
      db: appDb,
      cookieSecure: false,
      publicUrl: `${ORIGIN}/`,
      settings: { jwtSecret: 'x'.repeat(40), accessTtlSeconds: 300, refreshTtlDays: 7 },
    },
  });
  const unis = await owner
    .insertInto('universities')
    .values([
      {
        countryCode: 'GB',
        slug: 'university-of-leeds',
        nameAr: 'جامعة ليدز',
        nameEn: 'University of Leeds',
        cityAr: 'ليدز',
        cityEn: 'Leeds',
        descriptionAr: 'جامعة بحثية عريقة <script>alert(1)</script> في شمال إنجلترا.',
        descriptionEn: 'A leading research university in the north of England.',
        isPublished: true,
      },
      {
        countryCode: 'GB',
        slug: 'hidden-university',
        nameAr: 'جامعة مخفية',
        nameEn: 'Hidden University',
        isPublished: false,
      },
    ])
    .returning(['id', 'slug'])
    .execute();
  const leedsId = unis.find((u) => u.slug === 'university-of-leeds')!.id;
  await owner
    .insertInto('programs')
    .values([
      {
        universityId: leedsId,
        slug: 'msc-computer-science',
        nameAr: 'ماجستير علوم الحاسب',
        nameEn: 'MSc Computer Science',
        level: 'master',
        field: 'computing',
        durationMonths: 12,
        tuitionFee: 31000,
        currency: 'GBP',
        isPublished: true,
      },
      {
        universityId: leedsId,
        slug: 'draft-program',
        nameAr: 'مسودة',
        nameEn: 'Draft',
        level: 'bachelor',
        field: 'law',
        isPublished: false,
      },
    ])
    .execute();
  await owner
    .insertInto('posts')
    .values([
      {
        kind: 'article',
        slug: 'study-in-uk',
        titleAr: 'الدراسة في بريطانيا',
        titleEn: 'Studying in the UK',
        summaryAr: 'دليل مختصر',
        summaryEn: 'A short guide',
        isPublished: true,
        publishedAt: new Date(Date.now() - 86_400_000),
      },
      {
        kind: 'article',
        slug: 'future-post',
        titleAr: 'مقال مجدول',
        titleEn: 'Scheduled',
        isPublished: true,
        publishedAt: new Date(Date.now() + 86_400_000),
      },
      {
        kind: 'page',
        slug: 'about',
        titleAr: 'من نحن',
        titleEn: 'About us',
        isPublished: true,
        publishedAt: new Date(Date.now() - 86_400_000),
      },
    ])
    .execute();
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
});

describe('وسوم الصفحات العامة', () => {
  it('الرئيسية: عنوان افتراضي وhreflang وcanonical وJSON-LD، وnoindex ما دامت الفهرسة مغلقة', async () => {
    const res = await head('/');
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('<title>آفاق العالمية: القبول الجامعي');
    expect(res.text).toContain(`<link rel="canonical" href="${ORIGIN}/" />`);
    expect(res.text).toContain(`hreflang="en" href="${ORIGIN}/en"`);
    expect(res.text).toContain(`hreflang="x-default" href="${ORIGIN}/"`);
    expect(res.text).toContain('content="noindex, nofollow"');
    expect(res.text).toContain('"@type":"EducationalOrganization"');
  });

  it('إعدادات SEO تغيّر العنوان والوصف وتفتح الفهرسة', async () => {
    await setSeo({ titleEn: 'Afaq — Study abroad', descriptionEn: 'Custom', allowIndexing: true });
    const res = await head('/en');
    expect(res.text).toContain('<title>Afaq — Study abroad</title>');
    expect(res.text).toContain('<meta name="description" content="Custom" />');
    expect(res.text).toContain('content="index, follow"');
    expect(res.text).toContain('<meta property="og:locale" content="en_GB" />');
    await setSeo({});
  });

  it('صفحة الجامعة: الاسم والوصف مهرَّبان ومقصوصان مع CollegeOrUniversity', async () => {
    const res = await head('/universities/university-of-leeds?utm=x');
    expect(res.text).toContain('<title>جامعة ليدز | آفاق العالمية</title>');
    expect(res.text).not.toContain('<script>alert');
    expect(res.text).toContain('&lt;script');
    expect(res.text).toContain('"@type":"CollegeOrUniversity"');
    expect(res.text).toContain(`href="${ORIGIN}/en/universities/university-of-leeds"`);
  });

  it('صفحة التخصص: «التخصص في الجامعة» مع Course وBreadcrumbList، والبحث والقائمة', async () => {
    const res = await head('/universities/university-of-leeds/programs/msc-computer-science');
    expect(res.headers['x-page-status']).not.toBe('404');
    expect(res.text).toContain('<title>ماجستير علوم الحاسب في جامعة ليدز | آفاق العالمية</title>');
    expect(res.text).toContain('"@type":"Course"');
    expect(res.text).toContain('"priceCurrency":"GBP"');
    expect(res.text).toContain('"courseWorkload":"P12M"');
    expect(res.text).toContain('"@type":"BreadcrumbList"');
    expect(res.text).toContain(
      `hreflang="en" href="${ORIGIN}/en/universities/university-of-leeds/programs/msc-computer-science"`,
    );
    const search = await head('/en/programs?level=master');
    expect(search.text).toContain('<title>Find your course | Afaq Global</title>');
    expect(search.text).toContain(`<link rel="canonical" href="${ORIGIN}/en/programs" />`);
    // القائمة المختصرة شخصية: noindex حتى مع فتح الفهرسة
    await setSeo({ allowIndexing: true });
    const shortlist = await head('/shortlist');
    expect(shortlist.text).toContain('noindex');
    expect((await head('/programs')).text).toContain('index, follow');
    await setSeo({});
  });

  it('غير المنشور والمجدول والمجهول: «غير موجودة» وnoindex بلا canonical', async () => {
    for (const path of [
      '/universities/hidden-university',
      '/en/articles/future-post',
      '/articles/nope',
      '/destinations/fr',
      '/universities/university-of-leeds/programs/draft-program',
      '/universities/hidden-university/programs/msc-computer-science',
    ]) {
      const res = await head(path);
      expect(res.headers['x-page-status']).toBe('404');
      expect(res.text).toMatch(/الصفحة غير موجودة|Page not found/);
      expect(res.text).toContain('noindex');
      expect(res.text).not.toContain('canonical');
    }
  });

  it('المقال: og:type article وتاريخ النشر، والوجهة باسم الدولة', async () => {
    const art = await head('/en/articles/study-in-uk');
    expect(art.text).toContain('<meta property="og:type" content="article" />');
    expect(art.text).toContain('article:published_time');
    expect(art.text).toContain('<meta name="description" content="A short guide" />');
    // بيانات Article كاملة لنتائج Google الغنية: وصف وكاتب (الجهة) وصورة ومسار تنقل
    const ld = [...art.text.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(
      (m) => JSON.parse(m[1]!) as Record<string, unknown>,
    );
    const article = ld.find((x) => x['@type'] === 'Article')!;
    expect(article).toMatchObject({
      description: 'A short guide',
      inLanguage: 'en',
      author: { '@type': 'Organization', url: `${ORIGIN}/en` },
    });
    expect(article.image).toMatch(/^https?:\/\//);
    const crumbs = ld.find((x) => x['@type'] === 'BreadcrumbList') as {
      itemListElement: { position: number; item: string }[];
    };
    expect(crumbs.itemListElement.map((i) => i.item)).toEqual([
      `${ORIGIN}/en`,
      `${ORIGIN}/en/articles`,
      `${ORIGIN}/en/articles/study-in-uk`,
    ]);
    const dest = await head('/destinations/gb');
    expect(dest.text).toContain('<title>الدراسة في المملكة المتحدة | آفاق العالمية</title>');
  });

  it('مسارات الإدارة والبوابة: اسم الموقع وnoindex دائماً', async () => {
    await setSeo({ allowIndexing: true });
    const res = await head('/admin/applications');
    expect(res.text).toContain('<title>آفاق العالمية</title>');
    expect(res.text).toContain('noindex');
    await setSeo({});
  });

  it('مسار غريب في الترويسة لا يكسر الطلب', async () => {
    const res = await head('//evil.example/x');
    expect(res.text).toContain('canonical');
    expect(res.text).not.toContain('evil.example');
  });
});

describe('sitemap وrobots', () => {
  it('sitemap يضم المنشور فقط بلغتيه مع روابط بديلة', async () => {
    const res = await request(app).get('/sitemap.xml').expect(200);
    expect(res.headers['content-type']).toMatch(/xml/);
    expect(res.text).toContain(`<loc>${ORIGIN}/universities/university-of-leeds</loc>`);
    expect(res.text).toContain(`<loc>${ORIGIN}/en/universities/university-of-leeds</loc>`);
    expect(res.text).toContain(`<loc>${ORIGIN}/articles/study-in-uk</loc>`);
    expect(res.text).toContain(`<loc>${ORIGIN}/pages/about</loc>`);
    expect(res.text).toContain(`<loc>${ORIGIN}/destinations/gb</loc>`);
    expect(res.text).toContain('hreflang="en"');
    expect(res.text).toContain(`<loc>${ORIGIN}/programs</loc>`);
    expect(res.text).toContain(
      `<loc>${ORIGIN}/en/universities/university-of-leeds/programs/msc-computer-science</loc>`,
    );
    expect(res.text).not.toContain('draft-program');
    expect(res.text).not.toContain('shortlist');
    expect(res.text).not.toContain('hidden-university');
    expect(res.text).not.toContain('future-post');
  });

  it('robots يمنع كل شيء حتى تُفعَّل الفهرسة ثم يشير إلى sitemap', async () => {
    const closed = await request(app).get('/robots.txt').expect(200);
    expect(closed.text).toContain('Disallow: /\n');
    await setSeo({ allowIndexing: true });
    const open = await request(app).get('/robots.txt').expect(200);
    expect(open.text).toContain('Disallow: /admin');
    expect(open.text).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    await setSeo({});
  });
});
