import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { blockInputSchema, postInputSchema } from '@afaq/shared';
import { createDb, type Db } from '../../../db/index.js';
import { startTestPg, type TestPg } from '../../../test/pg.js';
import { importLegacyCatalog } from '../../catalog/legacy/import.js';
import { seedSiteContent } from './seed.js';
import { SITE_BLOCKS, SITE_POSTS } from './site.js';
import { UNIVERSITY_COPY } from './universities.js';

let pgEnv: TestPg;
let owner: Db;

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
});
afterAll(async () => {
  await owner?.destroy();
  await pgEnv?.stop();
});

describe('بيانات المحتوى الأولي', () => {
  it('كل فقرة وصفحة تجتاز مخطط الإدخال نفسه الذي تستعمله لوحة الإدارة', () => {
    for (const b of SITE_BLOCKS) {
      const parsed = blockInputSchema.safeParse({ ...b, isActive: true });
      expect(parsed.success, b.key).toBe(true);
    }
    for (const p of SITE_POSTS) {
      const rest = { ...p };
      delete rest.alwaysDraft;
      const parsed = postInputSchema.safeParse({ ...rest, isPublished: false });
      expect(parsed.success, p.slug).toBe(true);
    }
    expect(new Set(UNIVERSITY_COPY.map((u) => u.slug)).size).toBe(UNIVERSITY_COPY.length);
  });
});

describe('أمر seed-site-content', () => {
  it('مسودات افتراضياً، ويملأ الفارغ فقط ولا يكتب فوق تعديل الموظف، وآمن للتكرار', async () => {
    await importLegacyCatalog(owner);
    // الموظف كتب فقرة التذييل ووصف أوكلاند قبل التشغيل: يبقيان كما هما
    await owner
      .updateTable('contentBlocks')
      .set({ bodyAr: 'نص الموظف', isActive: true })
      .where('key', '=', 'footer.about')
      .execute();
    await owner
      .updateTable('siteSettings')
      .set({ value: JSON.stringify({ email: 'staff@example.com' }) })
      .where('key', '=', 'contact')
      .execute();
    await owner
      .updateTable('universities')
      .set({ descriptionAr: 'وصف الموظف', worldRanking: 70 })
      .where('slug', '=', 'university-of-auckland')
      .execute();

    const first = await seedSiteContent(owner);
    expect(first).toMatchObject({
      blocksFilled: SITE_BLOCKS.length - 1,
      blocksSkipped: 1,
      postsAdded: SITE_POSTS.length,
      postsSkipped: 0,
      universitiesUpdated: UNIVERSITY_COPY.length,
      imagesAttached: 0,
    });

    const hero = await owner
      .selectFrom('contentBlocks')
      .selectAll()
      .where('key', '=', 'home.hero')
      .executeTakeFirstOrThrow();
    expect(hero.isActive).toBe(false);
    expect(hero.titleAr).toBe(SITE_BLOCKS[0]!.titleAr);
    const dest = await owner
      .selectFrom('contentBlocks')
      .select(['isActive', 'bodyEn'])
      .where('key', '=', 'destination.gb')
      .executeTakeFirstOrThrow();
    expect(dest.isActive).toBe(false);
    expect(dest.bodyEn).toContain('Graduate Route');
    const footer = await owner
      .selectFrom('contentBlocks')
      .select(['bodyAr', 'isActive'])
      .where('key', '=', 'footer.about')
      .executeTakeFirstOrThrow();
    expect(footer).toEqual({ bodyAr: 'نص الموظف', isActive: true });

    const posts = await owner.selectFrom('posts').select(['slug', 'isPublished']).execute();
    expect(posts.every((p) => !p.isPublished)).toBe(true);

    const auckland = await owner
      .selectFrom('universities')
      .select(['descriptionAr', 'descriptionEn', 'worldRanking'])
      .where('slug', '=', 'university-of-auckland')
      .executeTakeFirstOrThrow();
    const copy = UNIVERSITY_COPY.find((u) => u.slug === 'university-of-auckland')!;
    expect(auckland).toEqual({
      descriptionAr: 'وصف الموظف',
      descriptionEn: copy.descriptionEn,
      worldRanking: 70,
    });
    const melbourne = await owner
      .selectFrom('universities')
      .select(['worldRanking', 'isPublished'])
      .where('slug', '=', 'university-of-melbourne')
      .executeTakeFirstOrThrow();
    expect(melbourne).toEqual({ worldRanking: 22, isPublished: false });

    const contact = await owner
      .selectFrom('siteSettings')
      .select('value')
      .where('key', '=', 'contact')
      .executeTakeFirstOrThrow();
    expect(contact.value).toMatchObject({ email: 'staff@example.com', phone: '+966 50 876 5432' });

    const again = await seedSiteContent(owner);
    expect(again).toMatchObject({
      settingsFilled: 0,
      blocksFilled: 0,
      postsAdded: 0,
      universitiesUpdated: 0,
    });
  });

  it('النشر يفعّل الفقرات وينشر الصفحات عدا الشروط، والصور تُرفع لما ليس له صورة', async () => {
    await owner.deleteFrom('posts').execute();
    await owner
      .updateTable('contentBlocks')
      .set({ titleAr: null, titleEn: null, bodyAr: null, bodyEn: null, isActive: false })
      .execute();

    const dir = await mkdtemp(join(tmpdir(), 'afaq-seed-'));
    try {
      await mkdir(join(dir, 'universities'));
      await mkdir(join(dir, 'blocks'));
      const png = await sharp({
        create: { width: 40, height: 30, channels: 3, background: '#2a6' },
      })
        .png()
        .toBuffer();
      await writeFile(join(dir, 'universities', 'university-of-otago.png'), png);
      await writeFile(join(dir, 'blocks', 'destination.nz.png'), png);
      await writeFile(join(dir, 'universities', 'no-such-university.png'), png);
      await writeFile(join(dir, 'blocks', 'home.hero.jpg'), Buffer.from('not an image'));
      await writeFile(
        join(dir, 'credits.json'),
        JSON.stringify([
          {
            file: 'universities/university-of-otago',
            subjectAr: 'جامعة أوتاغو',
            subjectEn: 'University of Otago',
            title: 'Otago.jpg',
            pageUrl: 'https://commons.wikimedia.org/wiki/File:Otago.jpg',
            author: 'Jo',
            license: 'CC BY-SA 4.0',
            licenseUrl: null,
          },
        ]),
      );

      const r = await seedSiteContent(owner, { publish: true, imagesDir: dir });
      expect(r.imagesAttached).toBe(2);
      expect(r.imagesSkipped).toHaveLength(2);
      expect(r.creditsPage).toBe(true);

      const blocks = await owner
        .selectFrom('contentBlocks')
        .select(['key', 'isActive', 'mediaId'])
        .execute();
      expect(blocks.filter((b) => b.key !== 'home.steps').every((b) => b.isActive)).toBe(true);
      // home.steps لا يُزرع: تصميم الخطوات المدمج يبقى
      expect(blocks.find((b) => b.key === 'home.steps')?.isActive).toBe(false);
      expect(blocks.find((b) => b.key === 'destination.nz')?.mediaId).toBeTruthy();

      const otago = await owner
        .selectFrom('universities')
        .select('coverMediaId')
        .where('slug', '=', 'university-of-otago')
        .executeTakeFirstOrThrow();
      expect(otago.coverMediaId).toBeTruthy();
      const media = await owner
        .selectFrom('media')
        .select(['mimeType', 'altEn'])
        .where('id', '=', otago.coverMediaId!)
        .executeTakeFirstOrThrow();
      expect(media).toEqual({ mimeType: 'image/webp', altEn: 'University of Otago campus' });

      const posts = await owner
        .selectFrom('posts')
        .select(['slug', 'isPublished', 'publishedAt'])
        .execute();
      expect(posts.map((p) => p.slug)).toContain('image-credits');
      for (const p of posts) {
        expect(p.isPublished, p.slug).toBe(p.slug !== 'terms');
        expect(p.publishedAt === null, p.slug).toBe(p.slug === 'terms');
      }

      // إعادة التشغيل لا تستبدل الصورة المربوطة
      const again = await seedSiteContent(owner, { publish: true, imagesDir: dir });
      expect(again.imagesAttached).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
