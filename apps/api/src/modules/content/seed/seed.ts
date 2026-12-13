import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { sql } from 'kysely';
import type { Db } from '../../../db/index.js';
import { withActor, type Ctx } from '../../../db/context.js';
import { LEGACY_UNIVERSITIES } from '../../catalog/legacy/data.js';
import { uploadMedia } from '../media.js';
import { creditsMarkdown, readCredits } from './commons.js';
import { SITE_BLOCKS, SITE_POSTS, SITE_SETTINGS, type BlockSeed, type PostSeed } from './site.js';
import { UNIVERSITY_COPY, type UniversityCopy } from './universities.js';

export type SiteSeedResult = {
  blocksFilled: number;
  blocksSkipped: number;
  postsAdded: number;
  postsSkipped: number;
  universitiesUpdated: number;
  universitiesSkipped: number;
  settingsFilled: number;
  imagesAttached: number;
  imagesSkipped: string[];
  creditsPage: boolean;
};

export type SiteSeedOptions = {
  publish?: boolean;
  /** مجلد صور اختياري: universities/<slug>.jpg و logos/<slug>.png و blocks/<key>.jpg */
  imagesDir?: string;
  blocks?: BlockSeed[];
  posts?: PostSeed[];
  universities?: UniversityCopy[];
};

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const legacyOf = (slug: string) => LEGACY_UNIVERSITIES.find((u) => u.slug === slug);

/** فقرة لم يكتبها أحد بعد: كل نصوصها فارغة */
const isEmptyBlock = (b: {
  titleAr: string | null;
  titleEn: string | null;
  bodyAr: string | null;
  bodyEn: string | null;
}) => !b.titleAr && !b.titleEn && !b.bodyAr && !b.bodyEn;

const seedBlocks = async (ctx: Ctx, blocks: BlockSeed[], publish: boolean, r: SiteSeedResult) => {
  for (const b of blocks) {
    const content = {
      titleAr: b.titleAr,
      titleEn: b.titleEn,
      bodyAr: b.bodyAr,
      bodyEn: b.bodyEn,
      linkUrl: b.linkUrl ?? null,
      linkLabelAr: b.linkLabelAr ?? null,
      linkLabelEn: b.linkLabelEn ?? null,
    };
    const existing = await ctx.trx
      .selectFrom('contentBlocks')
      .select(['id', 'titleAr', 'titleEn', 'bodyAr', 'bodyEn', 'isActive'])
      .where('key', '=', b.key)
      .executeTakeFirst();
    if (!existing) {
      await ctx.trx
        .insertInto('contentBlocks')
        .values({ key: b.key, sortOrder: b.sortOrder, isActive: publish, ...content })
        .execute();
      r.blocksFilled += 1;
    } else if (isEmptyBlock(existing)) {
      // الفقرات المزروعة في الترحيل فارغة ومعطّلة: تُملأ، ويُبقى التفعيل كما هو ما لم يُطلب النشر
      await ctx.trx
        .updateTable('contentBlocks')
        .set({ ...content, isActive: publish || existing.isActive, updatedAt: sql`now()` })
        .where('id', '=', existing.id)
        .execute();
      r.blocksFilled += 1;
    } else {
      r.blocksSkipped += 1;
    }
  }
};

const seedPosts = async (ctx: Ctx, posts: PostSeed[], publish: boolean, r: SiteSeedResult) => {
  for (const p of posts) {
    const published = publish && !p.alwaysDraft;
    const values = { ...p };
    delete values.alwaysDraft;
    const added = await ctx.trx
      .insertInto('posts')
      .values({ ...values, isPublished: published, publishedAt: published ? new Date() : null })
      .onConflict((oc) => oc.columns(['kind', 'slug']).doNothing())
      .returning('id')
      .executeTakeFirst();
    if (added) r.postsAdded += 1;
    else r.postsSkipped += 1;
  }
};

/**
 * يحدّث وصف الجامعة وتصنيفها فقط إن كانا فارغين أو ما زالا نص الموقع القديم كما استورده
 * import-legacy-catalog؛ ما عدّله الموظفون لا يُلمس. لا يغيّر حالة النشر.
 */
const seedUniversities = async (ctx: Ctx, copy: UniversityCopy[], r: SiteSeedResult) => {
  for (const c of copy) {
    const row = await ctx.trx
      .selectFrom('universities')
      .select(['id', 'descriptionAr', 'descriptionEn', 'worldRanking'])
      .where('slug', '=', c.slug)
      .executeTakeFirst();
    if (!row) {
      r.universitiesSkipped += 1;
      continue;
    }
    const legacy = legacyOf(c.slug);
    const untouched = (v: string | number | null, old: string | number | undefined) =>
      v === null || v === '' || v === old;
    const set = {
      ...(untouched(row.descriptionAr, legacy?.descriptionAr) &&
      row.descriptionAr !== c.descriptionAr
        ? { descriptionAr: c.descriptionAr }
        : {}),
      ...(untouched(row.descriptionEn, legacy?.descriptionEn) &&
      row.descriptionEn !== c.descriptionEn
        ? { descriptionEn: c.descriptionEn }
        : {}),
      ...(untouched(row.worldRanking, legacy?.worldRanking) && row.worldRanking !== c.worldRanking
        ? { worldRanking: c.worldRanking }
        : {}),
    };
    if (Object.keys(set).length === 0) {
      r.universitiesSkipped += 1;
      continue;
    }
    await ctx.trx
      .updateTable('universities')
      .set({ ...set, updatedAt: sql`now()` })
      .where('id', '=', row.id)
      .execute();
    r.universitiesUpdated += 1;
  }
};

/** يملأ حقول الإعدادات الفارغة فقط (ما أدخله الموظفون يبقى) */
const seedSettings = async (ctx: Ctx, r: SiteSeedResult) => {
  for (const [key, seed] of Object.entries(SITE_SETTINGS) as [
    keyof typeof SITE_SETTINGS,
    Record<string, string>,
  ][]) {
    const row = await ctx.trx
      .selectFrom('siteSettings')
      .select('value')
      .where('key', '=', key)
      .executeTakeFirst();
    const current = (row?.value ?? {}) as Record<string, unknown>;
    const fill = Object.fromEntries(
      Object.entries(seed).filter(
        ([k]) => current[k] === undefined || current[k] === null || current[k] === '',
      ),
    );
    if (Object.keys(fill).length === 0) continue;
    const value = JSON.stringify({ ...current, ...fill });
    await ctx.trx
      .insertInto('siteSettings')
      .values({ key, value })
      .onConflict((oc) => oc.column('key').doUpdateSet({ value, updatedAt: sql`now()` }))
      .execute();
    r.settingsFilled += Object.keys(fill).length;
  }
};

const CREDITS_SLUG = 'image-credits';
const CREDITS_MARK = '[//]: # (generated by seed-site-content)';

/** صفحة «مصادر الصور» من credits.json؛ تُحدَّث ما دامت مولَّدة ولم يحرّرها أحد */
const seedCreditsPage = async (ctx: Ctx, dir: string, publish: boolean, r: SiteSeedResult) => {
  const credits = await readCredits(dir);
  if (!credits.length) return;
  const bodyAr = `${CREDITS_MARK}\n\n${creditsMarkdown(credits, 'ar')}`;
  const bodyEn = `${CREDITS_MARK}\n\n${creditsMarkdown(credits, 'en')}`;
  const existing = await ctx.trx
    .selectFrom('posts')
    .select(['id', 'bodyAr'])
    .where('kind', '=', 'page')
    .where('slug', '=', CREDITS_SLUG)
    .executeTakeFirst();
  if (!existing) {
    await ctx.trx
      .insertInto('posts')
      .values({
        kind: 'page',
        slug: CREDITS_SLUG,
        titleAr: 'مصادر الصور',
        titleEn: 'Image credits',
        summaryAr: 'أصحاب الصور المنشورة في الموقع وتراخيصها.',
        summaryEn: 'Authors and licences of the images used on this website.',
        bodyAr,
        bodyEn,
        isPublished: publish,
        publishedAt: publish ? new Date() : null,
      })
      .execute();
    r.creditsPage = true;
  } else if (existing.bodyAr?.startsWith(CREDITS_MARK)) {
    await ctx.trx
      .updateTable('posts')
      .set({ bodyAr, bodyEn, updatedAt: sql`now()` })
      .where('id', '=', existing.id)
      .execute();
    r.creditsPage = true;
  }
};

const listImages = async (dir: string): Promise<{ name: string; path: string }[]> => {
  try {
    const files = await readdir(dir);
    return files
      .filter((f) => IMAGE_EXT.has(extname(f).toLowerCase()))
      .map((f) => ({ name: f.slice(0, -extname(f).length).toLowerCase(), path: join(dir, f) }));
  } catch {
    return [];
  }
};

/**
 * يرفع الصور من مجلد ويربطها بما ليس له صورة بعد (لا يستبدل صورة موجودة). كل صورة تمر
 * بفحص مكتبة الوسائط نفسه (النوع من البايتات، الحجم، إعادة الترميز WebP وحذف البيانات الوصفية).
 */
const seedImages = async (ctx: Ctx, dir: string, r: SiteSeedResult) => {
  const upload = async (path: string, altAr: string, altEn: string) => {
    const buffer = await readFile(path);
    const media = await uploadMedia(ctx, {
      buffer,
      fileName: path.split(/[\\/]/).pop(),
      altAr,
      altEn,
    });
    return media.id;
  };
  const tryAttach = async (label: string, fn: () => Promise<boolean>) => {
    try {
      if (await fn()) r.imagesAttached += 1;
      else r.imagesSkipped.push(`${label} (has image or not found)`);
    } catch (err) {
      r.imagesSkipped.push(`${label} (${(err as Error).message})`);
    }
  };

  for (const kind of ['universities', 'logos'] as const) {
    const column = kind === 'universities' ? 'coverMediaId' : 'logoMediaId';
    for (const img of await listImages(join(dir, kind))) {
      await tryAttach(`${kind}/${img.name}`, async () => {
        const uni = await ctx.trx
          .selectFrom('universities')
          .select(['id', 'nameAr', 'nameEn', column])
          .where('slug', '=', img.name)
          .executeTakeFirst();
        if (!uni || uni[column]) return false;
        const id = await upload(
          img.path,
          kind === 'universities' ? `حرم ${uni.nameAr}` : `شعار ${uni.nameAr}`,
          kind === 'universities' ? `${uni.nameEn} campus` : `${uni.nameEn} logo`,
        );
        await ctx.trx
          .updateTable('universities')
          .set({ [column]: id, updatedAt: sql`now()` })
          .where('id', '=', uni.id)
          .execute();
        return true;
      });
    }
  }

  for (const img of await listImages(join(dir, 'blocks'))) {
    await tryAttach(`blocks/${img.name}`, async () => {
      const block = await ctx.trx
        .selectFrom('contentBlocks')
        .select(['id', 'titleAr', 'titleEn', 'mediaId'])
        .where('key', '=', img.name)
        .executeTakeFirst();
      if (!block || block.mediaId) return false;
      const id = await upload(img.path, block.titleAr ?? '', block.titleEn ?? '');
      await ctx.trx
        .updateTable('contentBlocks')
        .set({ mediaId: id, updatedAt: sql`now()` })
        .where('id', '=', block.id)
        .execute();
      return true;
    });
  }
};

/**
 * المحتوى الأولي للموقع: آمن للتكرار ولا يكتب فوق ما كتبه الموظفون.
 * الافتراضي مسودات (فقرات معطّلة وصفحات غير منشورة)؛ publish ينشرها عدا الشروط والأحكام.
 */
export const seedSiteContent = async (
  db: Db,
  opts: SiteSeedOptions = {},
): Promise<SiteSeedResult> => {
  const publish = opts.publish ?? false;
  const r: SiteSeedResult = {
    blocksFilled: 0,
    blocksSkipped: 0,
    postsAdded: 0,
    postsSkipped: 0,
    universitiesUpdated: 0,
    universitiesSkipped: 0,
    settingsFilled: 0,
    imagesAttached: 0,
    imagesSkipped: [],
    creditsPage: false,
  };
  await withActor(db, { kind: 'system' }, async (ctx) => {
    await seedBlocks(ctx, opts.blocks ?? SITE_BLOCKS, publish, r);
    await seedPosts(ctx, opts.posts ?? SITE_POSTS, publish, r);
    await seedUniversities(ctx, opts.universities ?? UNIVERSITY_COPY, r);
    await seedSettings(ctx, r);
    if (opts.imagesDir) {
      await seedImages(ctx, opts.imagesDir, r);
      await seedCreditsPage(ctx, opts.imagesDir, publish, r);
    }
  });
  return r;
};
