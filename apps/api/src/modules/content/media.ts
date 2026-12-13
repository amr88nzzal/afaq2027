import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import sharp from 'sharp';
import {
  MAX_MEDIA_BYTES,
  MEDIA_MAX_DIMENSION,
  type MediaQuery,
  type MediaRow,
  type MediaUpdate,
} from '@afaq/shared';
import type { Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { blank, defined, escapeLike } from '../catalog/service.js';
import { checkSvg, looksLikeSvg } from './svg.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'العنصر غير موجود');
const badType = () =>
  new AppError('FILE_TYPE_NOT_ALLOWED', 415, 'نوع الصورة غير مسموح (JPG أو PNG أو WebP أو SVG)');

// حد البكسلات قبل فك الضغط: يمنع صور «القنبلة» الصغيرة حجماً الضخمة أبعاداً
const LIMIT_INPUT_PIXELS = 40_000_000;

type Sniffed = 'jpeg' | 'png' | 'webp' | 'svg';

/** النوع من توقيع البايتات فقط (لا يُوثق بترويسة العميل ولا بالامتداد) */
export const sniffImage = (buf: Buffer): Sniffed | null => {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buf.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'webp';
  }
  if (looksLikeSvg(buf)) return 'svg';
  return null;
};

/**
 * يفحص الصورة ويعيد ترميزها WebP: يدوّرها حسب EXIF ثم يزيل كل البيانات الوصفية (الموقع
 * الجغرافي وغيره)، ويصغّر ما يتجاوز 2000 بكسل. SVG يُفحص ثم يُحوَّل نقطياً.
 */
export const processImage = async (
  buf: Buffer,
): Promise<{ data: Buffer; width: number; height: number }> => {
  if (!buf.length) throw new AppError('EMPTY_FILE', 400, 'الملف فارغ');
  if (buf.length > MAX_MEDIA_BYTES) {
    throw new AppError('FILE_TOO_LARGE', 413, 'حجم الصورة يتجاوز 5 ميغابايت');
  }
  const type = sniffImage(buf);
  if (!type) throw badType();
  if (type === 'svg') {
    const problems = checkSvg(buf);
    if (problems.length) {
      throw new AppError('SVG_UNSAFE', 415, 'ملف SVG يحتوي عناصر غير مسموحة', { problems });
    }
  }
  try {
    const out = await sharp(buf, {
      limitInputPixels: LIMIT_INPUT_PIXELS,
      // الصورة المتحركة: الإطار الأول فقط
      pages: 1,
      ...(type === 'svg' ? { density: 192 } : {}),
    })
      .rotate()
      .resize({
        width: MEDIA_MAX_DIMENSION,
        height: MEDIA_MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { data: out.data, width: out.info.width, height: out.info.height };
  } catch {
    // ملف تالف أو أبعاد تتجاوز الحد
    throw new AppError('IMAGE_INVALID', 415, 'تعذّرت قراءة الصورة');
  }
};

/** اسم للعرض فقط: بلا مسارات ولا محارف تحكم، وبامتداد .webp */
export const cleanMediaName = (raw: string | undefined): string => {
  let name: string;
  try {
    name = decodeURIComponent(raw ?? '');
  } catch {
    name = '';
  }
  name = Array.from(name.normalize('NFC'))
    .map((ch) => (ch === '/' || ch === '\\' || ch.charCodeAt(0) < 32 || ch === '\u007f' ? '_' : ch))
    .join('')
    .trim()
    .replace(/\.[A-Za-z0-9]{1,5}$/, '')
    .slice(0, 180);
  return `${name || 'image'}.webp`;
};

/** عدد مواضع استعمال الصورة (شعار جامعة، غلاف محتوى، فقرة، صورة المشاركة الافتراضية) */
const usageSql = sql<string>`(
  (select count(*) from universities u where u.logo_media_id = media.id)
  + (select count(*) from universities u where u.cover_media_id = media.id)
  + (select count(*) from posts p where p.cover_media_id = media.id)
  + (select count(*) from content_blocks b where b.media_id = media.id)
  + (select count(*) from site_settings s
       where s.key = 'seo' and s.value ->> 'ogImageMediaId' = media.id::text)
)`;

const MEDIA_COLUMNS = [
  'media.id',
  'media.fileName',
  'media.mimeType',
  'media.width',
  'media.height',
  'media.sizeBytes',
  'media.altAr',
  'media.altEn',
  'media.createdAt',
] as const;

type MediaDb = {
  id: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  altAr: string | null;
  altEn: string | null;
  createdAt: Date;
  usageCount: string;
};
const toMediaRow = (m: MediaDb): MediaRow => ({
  ...m,
  mimeType: 'image/webp',
  usageCount: Number(m.usageCount),
  createdAt: new Date(m.createdAt).toISOString(),
});

export const listMedia = async (
  ctx: Ctx,
  q: MediaQuery,
): Promise<{ rows: MediaRow[]; total: number }> => {
  let base = ctx.trx.selectFrom('media');
  if (q.search) {
    const term = escapeLike(q.search);
    base = base.where((eb) =>
      eb.or([
        eb('media.fileName', 'ilike', term),
        eb('media.altAr', 'ilike', term),
        eb('media.altEn', 'ilike', term),
      ]),
    );
  }
  const total = await base
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .executeTakeFirstOrThrow();
  const rows = await base
    .select([...MEDIA_COLUMNS, usageSql.as('usageCount')])
    .orderBy('media.createdAt', 'desc')
    .orderBy('media.id')
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .execute();
  return { rows: rows.map(toMediaRow), total: Number(total.n) };
};

const getMediaRow = async (ctx: Ctx, id: string): Promise<MediaRow> => {
  const row = await ctx.trx
    .selectFrom('media')
    .select([...MEDIA_COLUMNS, usageSql.as('usageCount')])
    .where('media.id', '=', id)
    .executeTakeFirst();
  if (!row) throw notFound();
  return toMediaRow(row);
};

export const uploadMedia = async (
  ctx: Ctx,
  input: { buffer: Buffer; fileName?: string; altAr?: string; altEn?: string },
): Promise<MediaRow> => {
  const img = await processImage(input.buffer);
  const sha256 = createHash('sha256').update(img.data).digest('hex');
  const row = await ctx.trx
    .insertInto('media')
    .values({
      fileName: cleanMediaName(input.fileName),
      mimeType: 'image/webp',
      width: img.width,
      height: img.height,
      sizeBytes: img.data.length,
      sha256,
      altAr: input.altAr?.trim().slice(0, 300) || null,
      altEn: input.altEn?.trim().slice(0, 300) || null,
      uploadedBy: ctx.actor.userId ?? null,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.trx.insertInto('mediaBlobs').values({ mediaId: row.id, data: img.data }).execute();
  return getMediaRow(ctx, row.id);
};

export const updateMedia = async (ctx: Ctx, id: string, input: MediaUpdate) => {
  const res = await ctx.trx
    .updateTable('media')
    .set({
      ...defined({ altAr: blank(input.altAr), altEn: blank(input.altEn) }),
      updatedAt: sql`now()`,
    })
    .where('id', '=', id)
    .executeTakeFirst();
  if (Number(res.numUpdatedRows) === 0) throw notFound();
};

const inUse = (count: number) =>
  new AppError('MEDIA_IN_USE', 409, 'الصورة مستعملة؛ أزلها من مواضعها أولاً', { count });

/** لا تُحذف صورة مستعملة (فحص صريح، وقيود المفاتيح حارس أخير) */
export const deleteMedia = async (ctx: Ctx, id: string) => {
  const row = await ctx.trx
    .selectFrom('media')
    .select(['media.id', usageSql.as('usageCount')])
    .where('media.id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw notFound();
  if (Number(row.usageCount) > 0) throw inUse(Number(row.usageCount));
  await ctx.trx
    .deleteFrom('media')
    .where('id', '=', id)
    .execute()
    .catch((err: { code?: string }) => {
      if (err.code === '23503' || err.code === '23001') throw inUse(1);
      throw err;
    });
};

/** للتحقق من مراجع الصور في الإعدادات (لا مفتاح أجنبي داخل JSON) */
export const mediaExists = async (ctx: Ctx, id: string): Promise<boolean> =>
  !!(await ctx.trx.selectFrom('media').select('id').where('id', '=', id).executeTakeFirst());

/** البايتات للعرض العام */
export const readMediaFile = async (
  ctx: Ctx,
  id: string,
): Promise<{ data: Buffer; mimeType: string; sha256: string; fileName: string } | null> => {
  const row = await ctx.trx
    .selectFrom('media')
    .innerJoin('mediaBlobs', 'mediaBlobs.mediaId', 'media.id')
    .select(['mediaBlobs.data', 'media.mimeType', 'media.sha256', 'media.fileName'])
    .where('media.id', '=', id)
    .executeTakeFirst();
  return row ?? null;
};
