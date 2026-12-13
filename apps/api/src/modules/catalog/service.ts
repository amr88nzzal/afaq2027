import { randomBytes } from 'node:crypto';
import { sql, type Selectable, type SelectQueryBuilder } from 'kysely';
import {
  PROGRAM_LEVELS,
  slugify,
  type AdminUniversitiesQuery,
  type CountryInput,
  type CountryRow,
  type CountryUpdate,
  type Currency,
  type ProgramInput,
  type ProgramLevel,
  type ProgramRow,
  type ProgramUpdate,
  type PublicProgramRow,
  type PublicProgramsQuery,
  type PublicUniversitiesQuery,
  type StudyField,
  type StudyMode,
  type UniversityDetail,
  type UniversityInput,
  type UniversityRow,
  type UniversityUpdate,
} from '@afaq/shared';
import type { Ctx } from '../../db/context.js';
import type { Database, ProgramsTable, UniversitiesTable } from '../../db/index.js';
import { AppError } from '../../shared/errors.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'العنصر غير موجود');

/** يحوّل أخطاء قيود PostgreSQL إلى أخطاء مفهومة */
const pgCode = (err: unknown): string | undefined => (err as { code?: string } | null)?.code;
const mapPgError = (err: unknown, onUnique: () => AppError): never => {
  const code = pgCode(err);
  if (code === '23505') throw onUnique();
  if (code === '23503' && (err as { constraint?: string }).constraint?.includes('media')) {
    throw new AppError('UNKNOWN_MEDIA', 400, 'الصورة غير موجودة في مكتبة الوسائط');
  }
  if (code === '23503') throw new AppError('UNKNOWN_COUNTRY', 400, 'الدولة غير موجودة');
  if (code === '23514') throw new AppError('VALIDATION_ERROR', 400, 'بيانات غير صالحة');
  throw err;
};
export const slugTaken = () => new AppError('SLUG_TAKEN', 409, 'معرّف الرابط مستخدم');

/** الفارغ يُخزَّن null */
export const blank = <T>(v: T | '' | undefined): T | null | undefined => (v === '' ? null : v);

export const escapeLike = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** معرّف رابط تلقائي؛ الاسم غير اللاتيني يأخذ لاحقة عشوائية */
export const baseSlug = (nameEn: string, prefix: string) =>
  slugify(nameEn) || `${prefix}-${randomBytes(3).toString('hex')}`;

/**
 * يجرّب الإدراج بمعرّف رابط فريد: المعرّف الصريح يتعارض = 409،
 * والتلقائي يأخذ -2، -3... حتى يجد مكاناً.
 */
export const insertWithSlug = async <T>(
  explicit: string | undefined,
  auto: string,
  insert: (slug: string) => Promise<T | undefined>,
): Promise<T> => {
  if (explicit) {
    const row = await insert(explicit);
    if (!row) throw slugTaken();
    return row;
  }
  for (let i = 1; i <= 50; i++) {
    const suffix = i === 1 ? '' : `-${i}`;
    const row = await insert(`${auto.slice(0, 120 - suffix.length).replace(/-+$/, '')}${suffix}`);
    if (row) return row;
  }
  throw slugTaken();
};

// ───────────── الدول ─────────────

export const listCountries = async (ctx: Ctx, publicOnly: boolean): Promise<CountryRow[]> => {
  const rows = await ctx.trx
    .selectFrom('countries as c')
    .select([
      'c.id',
      'c.code',
      'c.nameAr',
      'c.nameEn',
      'c.currency',
      'c.isActive',
      'c.sortOrder',
      // تحت RLS: الزائر يعدّ المنشور فقط تلقائياً
      sql<string>`(select count(*) from universities u where u.country_code = c.code)`.as(
        'universityCount',
      ),
    ])
    .$if(publicOnly, (q) => q.where('c.isActive', '=', true))
    .orderBy('c.sortOrder')
    .orderBy('c.nameEn')
    .execute();
  return rows.map((r) => ({
    ...r,
    currency: r.currency as Currency,
    universityCount: Number(r.universityCount),
  }));
};

export const createCountry = async (ctx: Ctx, input: CountryInput): Promise<string> => {
  const row = await ctx.trx
    .insertInto('countries')
    .values(input)
    .onConflict((oc) => oc.column('code').doNothing())
    .returning('id')
    .executeTakeFirst()
    .catch((err) => mapPgError(err, () => countryTaken()));
  if (!row) throw countryTaken();
  return row.id;
};
const countryTaken = () => new AppError('COUNTRY_TAKEN', 409, 'رمز الدولة مضاف مسبقاً');

export const updateCountry = async (ctx: Ctx, code: string, input: CountryUpdate) => {
  const res = await ctx.trx
    .updateTable('countries')
    .set({ ...input, updatedAt: sql`now()` })
    .where('code', '=', code)
    .executeTakeFirst()
    .catch((err) => mapPgError(err, () => countryTaken()));
  if (Number(res.numUpdatedRows) === 0) throw notFound();
};

// ───────────── الجامعات ─────────────

type UniSelect = SelectQueryBuilder<Database, 'universities', object>;

const UNI_COLUMNS = [
  'universities.id',
  'universities.countryCode',
  'universities.slug',
  'universities.nameAr',
  'universities.nameEn',
  'universities.cityAr',
  'universities.cityEn',
  'universities.website',
  'universities.descriptionAr',
  'universities.descriptionEn',
  'universities.worldRanking',
  'universities.logoMediaId',
  'universities.coverMediaId',
  'universities.isPublished',
  'universities.isFeatured',
  'universities.updatedAt',
] as const;

const selectUniversities = (q: UniSelect) =>
  q.select([
    ...UNI_COLUMNS,
    // تحت RLS: الزائر يعدّ التخصصات المنشورة فقط
    sql<string>`(select count(*) from programs p where p.university_id = universities.id)`.as(
      'programCount',
    ),
  ]);

type UniDb = Omit<Selectable<UniversitiesTable>, 'createdAt'> & { programCount: string };
const toUniversityRow = (u: UniDb): UniversityRow => ({
  id: u.id,
  countryCode: u.countryCode.trim(),
  slug: u.slug,
  nameAr: u.nameAr,
  nameEn: u.nameEn,
  cityAr: u.cityAr,
  cityEn: u.cityEn,
  website: u.website,
  descriptionAr: u.descriptionAr,
  descriptionEn: u.descriptionEn,
  worldRanking: u.worldRanking,
  logoMediaId: u.logoMediaId,
  coverMediaId: u.coverMediaId,
  isPublished: u.isPublished,
  isFeatured: u.isFeatured,
  programCount: Number(u.programCount),
  updatedAt: new Date(u.updatedAt).toISOString(),
});

const filterUniversities = (
  q: UniSelect,
  f: { search?: string; country?: string; published?: 'true' | 'false' },
): UniSelect => {
  let out = q;
  if (f.country) out = out.where('universities.countryCode', '=', f.country);
  if (f.published) out = out.where('universities.isPublished', '=', f.published === 'true');
  if (f.search) {
    const term = escapeLike(f.search);
    out = out.where((eb) =>
      eb.or([
        eb('universities.nameAr', 'ilike', term),
        eb('universities.nameEn', 'ilike', term),
        eb('universities.cityAr', 'ilike', term),
        eb('universities.cityEn', 'ilike', term),
      ]),
    );
  }
  return out;
};

export const listUniversities = async (
  ctx: Ctx,
  q: AdminUniversitiesQuery | PublicUniversitiesQuery,
): Promise<{ rows: UniversityRow[]; total: number }> => {
  const base = filterUniversities(ctx.trx.selectFrom('universities'), q);
  const total = await base
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .executeTakeFirstOrThrow();
  const rows = await selectUniversities(base)
    .orderBy('universities.isFeatured', 'desc')
    .orderBy('universities.nameEn')
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .execute();
  return { rows: rows.map(toUniversityRow), total: Number(total.n) };
};

export const getUniversity = async (
  ctx: Ctx,
  by: { id: string } | { slug: string },
): Promise<UniversityDetail> => {
  const row = await selectUniversities(ctx.trx.selectFrom('universities'))
    .$if('id' in by, (q) => q.where('universities.id', '=', (by as { id: string }).id))
    .$if('slug' in by, (q) => q.where('universities.slug', '=', (by as { slug: string }).slug))
    .executeTakeFirst();
  if (!row) throw notFound();
  const programs = await ctx.trx
    .selectFrom('programs')
    .selectAll()
    .where('universityId', '=', row.id)
    .orderBy(levelOrder)
    .orderBy('nameEn')
    .execute();
  return { ...toUniversityRow(row), programs: programs.map(toProgramRow) };
};

const uniValues = (input: UniversityUpdate) => ({
  ...input,
  cityAr: blank(input.cityAr),
  cityEn: blank(input.cityEn),
  website: blank(input.website),
  descriptionAr: blank(input.descriptionAr),
  descriptionEn: blank(input.descriptionEn),
});
/** يحذف المفاتيح undefined كي لا يلمس التعديل ما لم يُرسل */
export const defined = <T extends object>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

export const createUniversity = async (
  ctx: Ctx,
  input: UniversityInput,
): Promise<{ id: string; slug: string }> => {
  const { slug, ...rest } = input;
  const values = defined(uniValues(rest)) as typeof rest;
  return insertWithSlug(slug, baseSlug(input.nameEn, 'university'), (s) =>
    ctx.trx
      .insertInto('universities')
      .values({ ...values, slug: s })
      .onConflict((oc) => oc.column('slug').doNothing())
      .returning(['id', 'slug'])
      .executeTakeFirst()
      .catch((err) => mapPgError(err, slugTaken)),
  );
};

export const updateUniversity = async (ctx: Ctx, id: string, input: UniversityUpdate) => {
  const res = await ctx.trx
    .updateTable('universities')
    .set({ ...defined(uniValues(input)), updatedAt: sql`now()` })
    .where('id', '=', id)
    .executeTakeFirst()
    .catch((err) => mapPgError(err, slugTaken));
  if (Number(res.numUpdatedRows) === 0) throw notFound();
};

/** لا تُحذف جامعة لها تخصصات: يُطلب حذفها أو إلغاء نشر الجامعة */
export const deleteUniversity = async (ctx: Ctx, id: string) => {
  // فحص صريح قبل الحذف (رمز خطأ المفتاح يختلف بين RESTRICT وNO ACTION)، والقيد يبقى حارساً أخيراً
  const uni = await ctx.trx
    .selectFrom('universities')
    .select([
      'id',
      sql<boolean>`exists (select 1 from programs p where p.university_id = universities.id)`.as(
        'hasPrograms',
      ),
    ])
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!uni) throw notFound();
  const hasPrograms = () =>
    new AppError('HAS_PROGRAMS', 409, 'للجامعة تخصصات؛ احذفها أو ألغِ النشر');
  if (uni.hasPrograms) throw hasPrograms();
  await ctx.trx
    .deleteFrom('universities')
    .where('id', '=', id)
    .execute()
    .catch((err) => {
      if (pgCode(err) === '23503' || pgCode(err) === '23001') throw hasPrograms();
      throw err;
    });
};

// ───────────── التخصصات ─────────────

// ترتيب المراحل كما في PROGRAM_LEVELS
const levelOrder = sql`array_position(${sql.val([...PROGRAM_LEVELS])}::text[], programs.level)`;

type ProgramDb = Selectable<ProgramsTable>;
const toProgramRow = (p: ProgramDb): ProgramRow => ({
  id: p.id,
  universityId: p.universityId,
  slug: p.slug,
  nameAr: p.nameAr,
  nameEn: p.nameEn,
  level: p.level as ProgramLevel,
  field: p.field as StudyField,
  studyMode: p.studyMode as StudyMode,
  durationMonths: p.durationMonths,
  intakes: p.intakes.map(Number),
  tuitionFee: p.tuitionFee,
  currency: (p.currency?.trim() ?? null) as Currency | null,
  ieltsOverall: p.ieltsOverall === null ? null : Number(p.ieltsOverall),
  descriptionAr: p.descriptionAr,
  descriptionEn: p.descriptionEn,
  isPublished: p.isPublished,
  updatedAt: new Date(p.updatedAt).toISOString(),
});

const programValues = (input: ProgramUpdate) => ({
  ...input,
  intakes: input.intakes && [...new Set(input.intakes)].sort((a, b) => a - b),
  descriptionAr: blank(input.descriptionAr),
  descriptionEn: blank(input.descriptionEn),
});

export const createProgram = async (
  ctx: Ctx,
  universityId: string,
  input: ProgramInput,
): Promise<{ id: string; slug: string }> => {
  const uni = await ctx.trx
    .selectFrom('universities')
    .select('id')
    .where('id', '=', universityId)
    .executeTakeFirst();
  if (!uni) throw notFound();
  const { slug, ...rest } = input;
  const values = defined(programValues(rest)) as typeof rest;
  return insertWithSlug(slug, baseSlug(input.nameEn, 'program'), (s) =>
    ctx.trx
      .insertInto('programs')
      .values({ ...values, universityId, slug: s })
      .onConflict((oc) => oc.columns(['universityId', 'slug']).doNothing())
      .returning(['id', 'slug'])
      .executeTakeFirst()
      .catch((err) => mapPgError(err, slugTaken)),
  );
};

export const updateProgram = async (ctx: Ctx, id: string, input: ProgramUpdate) => {
  const res = await ctx.trx
    .updateTable('programs')
    .set({ ...defined(programValues(input)), updatedAt: sql`now()` })
    .where('id', '=', id)
    .executeTakeFirst()
    .catch((err) => {
      // رسوم بلا عملة بعد الدمج مع القيم المخزنة
      if ((err as { constraint?: string }).constraint === 'programs_fee_currency') {
        throw new AppError('CURRENCY_REQUIRED', 400, 'حدد عملة الرسوم');
      }
      return mapPgError(err, slugTaken);
    });
  if (Number(res.numUpdatedRows) === 0) throw notFound();
};

export const deleteProgram = async (ctx: Ctx, id: string) => {
  // تخصص عليه طلبات لا يُحذف (يُلغى نشره بدلاً من ذلك)
  const used = await ctx.trx
    .selectFrom('applications')
    .select('id')
    .where('programId', '=', id)
    .limit(1)
    .executeTakeFirst();
  if (used) {
    throw new AppError(
      'HAS_APPLICATIONS',
      409,
      'لا يمكن حذف تخصص عليه طلبات؛ ألغِ نشره بدلاً من ذلك',
    );
  }
  const res = await ctx.trx.deleteFrom('programs').where('id', '=', id).executeTakeFirst();
  if (Number(res.numDeletedRows) === 0) throw notFound();
};

/** البحث العام في التخصصات المنشورة (RLS يخفي غير المنشور وجامعاته) */
export const searchPrograms = async (
  ctx: Ctx,
  q: PublicProgramsQuery,
): Promise<{ rows: PublicProgramRow[]; total: number }> => {
  let base = ctx.trx
    .selectFrom('programs')
    .innerJoin('universities as u', 'u.id', 'programs.universityId');
  if (q.country) base = base.where('u.countryCode', '=', q.country);
  if (q.level) base = base.where('programs.level', '=', q.level);
  if (q.field) base = base.where('programs.field', '=', q.field);
  if (q.search) {
    const term = escapeLike(q.search);
    base = base.where((eb) =>
      eb.or([
        eb('programs.nameAr', 'ilike', term),
        eb('programs.nameEn', 'ilike', term),
        eb('u.nameAr', 'ilike', term),
        eb('u.nameEn', 'ilike', term),
      ]),
    );
  }
  const total = await base
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .executeTakeFirstOrThrow();
  const rows = await base
    .selectAll('programs')
    .select([
      'u.slug as uSlug',
      'u.nameAr as uNameAr',
      'u.nameEn as uNameEn',
      'u.countryCode as uCountryCode',
      'u.cityAr as uCityAr',
      'u.cityEn as uCityEn',
    ])
    .orderBy('u.isFeatured', 'desc')
    .orderBy('u.nameEn')
    .orderBy(levelOrder)
    .orderBy('programs.nameEn')
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .execute();
  return {
    rows: rows.map((r) => ({
      ...toProgramRow(r),
      university: {
        slug: r.uSlug,
        nameAr: r.uNameAr,
        nameEn: r.uNameEn,
        countryCode: r.uCountryCode.trim(),
        cityAr: r.uCityAr,
        cityEn: r.uCityEn,
      },
    })),
    total: Number(total.n),
  };
};
