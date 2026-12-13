import { sql } from 'kysely';
import {
  SEED_BLOCK_KEYS,
  SETTINGS_KEYS,
  SETTINGS_SCHEMAS,
  type BlockInput,
  type BlockRow,
  type BlockUpdate,
  type PublicBlock,
  type SettingsKey,
  type SiteSettings,
} from '@afaq/shared';
import type { Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { blank, defined } from '../catalog/service.js';
import { mediaExists } from './media.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'العنصر غير موجود');

// ───────────── الفقرات ─────────────

const mapBlockError = (err: unknown): never => {
  const code = (err as { code?: string } | null)?.code;
  if (code === '23505') throw new AppError('BLOCK_KEY_TAKEN', 409, 'مفتاح الفقرة مستخدم');
  if (code === '23503') {
    throw new AppError('UNKNOWN_MEDIA', 400, 'الصورة غير موجودة في مكتبة الوسائط');
  }
  if (code === '23514') throw new AppError('VALIDATION_ERROR', 400, 'بيانات غير صالحة');
  throw err;
};

const BLOCK_COLUMNS = [
  'id',
  'key',
  'titleAr',
  'titleEn',
  'bodyAr',
  'bodyEn',
  'mediaId',
  'linkUrl',
  'linkLabelAr',
  'linkLabelEn',
  'isActive',
  'sortOrder',
  'updatedAt',
] as const;

export const listBlocks = async (ctx: Ctx): Promise<BlockRow[]> => {
  const rows = await ctx.trx
    .selectFrom('contentBlocks')
    .select(BLOCK_COLUMNS)
    .orderBy('sortOrder')
    .orderBy('key')
    .execute();
  return rows.map((r) => ({ ...r, updatedAt: new Date(r.updatedAt).toISOString() }));
};

const blockValues = (input: BlockUpdate) => ({
  ...input,
  titleAr: blank(input.titleAr),
  titleEn: blank(input.titleEn),
  bodyAr: blank(input.bodyAr),
  bodyEn: blank(input.bodyEn),
  linkUrl: blank(input.linkUrl),
  linkLabelAr: blank(input.linkLabelAr),
  linkLabelEn: blank(input.linkLabelEn),
});

export const createBlock = async (ctx: Ctx, input: BlockInput): Promise<{ id: string }> => {
  const { key, ...rest } = input;
  return ctx.trx
    .insertInto('contentBlocks')
    .values({ ...defined(blockValues(rest)), key })
    .returning('id')
    .executeTakeFirstOrThrow()
    .catch(mapBlockError);
};

export const updateBlock = async (ctx: Ctx, id: string, input: BlockUpdate) => {
  const res = await ctx.trx
    .updateTable('contentBlocks')
    .set({ ...defined(blockValues(input)), updatedAt: sql`now()` })
    .where('id', '=', id)
    .executeTakeFirst()
    .catch(mapBlockError);
  if (Number(res.numUpdatedRows) === 0) throw notFound();
};

/** الفقرات المزروعة يستعملها الموقع العام: تُعطَّل ولا تُحذف */
export const deleteBlock = async (ctx: Ctx, id: string) => {
  const row = await ctx.trx
    .selectFrom('contentBlocks')
    .select('key')
    .where('id', '=', id)
    .executeTakeFirst();
  if (!row) throw notFound();
  if ((SEED_BLOCK_KEYS as readonly string[]).includes(row.key)) {
    throw new AppError('BLOCK_REQUIRED', 409, 'هذه الفقرة يستعملها الموقع؛ عطّلها بدلاً من حذفها');
  }
  await ctx.trx.deleteFrom('contentBlocks').where('id', '=', id).execute();
};

// ───────────── الإعدادات ─────────────

/** يحوّل النص الفارغ إلى null في كل الحقول */
const nullBlanks = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === '' ? null : v]));

/** يقرأ كل المجموعات؛ القيمة التالفة أو الناقصة تُفسَّر بمخططها (لا تكسر الموقع) */
export const loadSettings = async (ctx: Ctx): Promise<SiteSettings> => {
  const rows = await ctx.trx.selectFrom('siteSettings').select(['key', 'value']).execute();
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const out = {} as Record<SettingsKey, unknown>;
  for (const key of SETTINGS_KEYS) {
    const parsed = SETTINGS_SCHEMAS[key].safeParse(byKey.get(key) ?? {});
    out[key] = parsed.success ? parsed.data : {};
  }
  return out as SiteSettings;
};

export const saveSettings = async (ctx: Ctx, key: SettingsKey, body: unknown) => {
  const value = nullBlanks(SETTINGS_SCHEMAS[key].parse(body) as Record<string, unknown>);
  const og = value['ogImageMediaId'];
  if (typeof og === 'string' && !(await mediaExists(ctx, og))) {
    throw new AppError('UNKNOWN_MEDIA', 400, 'الصورة غير موجودة في مكتبة الوسائط');
  }
  const res = await ctx.trx
    .updateTable('siteSettings')
    .set({
      value: JSON.stringify(value),
      updatedBy: ctx.actor.userId ?? null,
      updatedAt: sql`now()`,
    })
    .where('key', '=', key)
    .executeTakeFirst();
  if (Number(res.numUpdatedRows) === 0) throw notFound();
};

/** ما يحتاجه الموقع العام: الإعدادات + الفقرات المفعّلة (RLS يخفي المعطّل عن الزائر) */
export const loadPublicSite = async (
  ctx: Ctx,
): Promise<{ settings: SiteSettings; blocks: PublicBlock[] }> => ({
  settings: await loadSettings(ctx),
  blocks: (await listBlocks(ctx))
    .filter((b) => b.isActive)
    .map(({ id: _i, isActive: _a, updatedAt: _u, ...b }) => b),
});
