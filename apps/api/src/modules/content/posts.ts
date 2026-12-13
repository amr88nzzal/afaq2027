import { sql, type SelectQueryBuilder } from 'kysely';
import type {
  AdminPostsQuery,
  PostDetail,
  PostInput,
  PostKind,
  PostRow,
  PostUpdate,
  PublicPost,
  PublicPostSummary,
  PublicPostsQuery,
} from '@afaq/shared';
import type { Ctx } from '../../db/context.js';
import type { Database } from '../../db/index.js';
import { AppError } from '../../shared/errors.js';
import {
  baseSlug,
  blank,
  defined,
  escapeLike,
  insertWithSlug,
  slugTaken,
} from '../catalog/service.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'العنصر غير موجود');

const mapPgError = (err: unknown): never => {
  const e = err as { code?: string; constraint?: string } | null;
  if (e?.code === '23505') throw slugTaken();
  if (e?.code === '23503') {
    throw new AppError('UNKNOWN_MEDIA', 400, 'الصورة غير موجودة في مكتبة الوسائط');
  }
  if (e?.code === '23514') throw new AppError('VALIDATION_ERROR', 400, 'بيانات غير صالحة');
  throw err;
};

type PostSelect = SelectQueryBuilder<Database, 'posts', object>;

const selectRows = (q: PostSelect) =>
  q
    .leftJoin('users', 'users.id', 'posts.updatedBy')
    .select([
      'posts.id',
      'posts.kind',
      'posts.slug',
      'posts.titleAr',
      'posts.titleEn',
      'posts.summaryAr',
      'posts.summaryEn',
      'posts.coverMediaId',
      'posts.isPublished',
      'posts.publishedAt',
      'posts.updatedAt',
      'users.fullName as updatedByName',
    ]);

type RowDb = {
  id: string;
  kind: PostKind;
  slug: string;
  titleAr: string;
  titleEn: string;
  summaryAr: string | null;
  summaryEn: string | null;
  coverMediaId: string | null;
  isPublished: boolean;
  publishedAt: Date | null;
  updatedAt: Date;
  updatedByName: string | null;
};
const toRow = (p: RowDb): PostRow => ({
  ...p,
  publishedAt: p.publishedAt ? new Date(p.publishedAt).toISOString() : null,
  updatedAt: new Date(p.updatedAt).toISOString(),
});

const filter = (q: PostSelect, f: { kind: PostKind; search?: string; published?: string }) => {
  let out = q.where('posts.kind', '=', f.kind);
  if (f.published) out = out.where('posts.isPublished', '=', f.published === 'true');
  if (f.search) {
    const term = escapeLike(f.search);
    out = out.where((eb) =>
      eb.or([
        eb('posts.titleAr', 'ilike', term),
        eb('posts.titleEn', 'ilike', term),
        eb('posts.slug', 'ilike', term),
      ]),
    );
  }
  return out;
};

export const listPosts = async (
  ctx: Ctx,
  q: AdminPostsQuery | PublicPostsQuery,
): Promise<{ rows: PostRow[]; total: number }> => {
  const base = filter(ctx.trx.selectFrom('posts'), q);
  const total = await base
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .executeTakeFirstOrThrow();
  const rows = await selectRows(base)
    // الصفحات أبجدياً، والمقالات الأحدث أولاً (المسودة بلا تاريخ نشر في الأعلى للإدارة)
    .$if(q.kind === 'page', (b) => b.orderBy('posts.titleEn'))
    .$if(q.kind === 'article', (b) =>
      b.orderBy(sql`posts.published_at desc nulls first`).orderBy('posts.createdAt', 'desc'),
    )
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize)
    .execute();
  return { rows: rows.map(toRow), total: Number(total.n) };
};

export const getPost = async (
  ctx: Ctx,
  by: { id: string } | { kind: PostKind; slug: string },
): Promise<PostDetail> => {
  let q = selectRows(ctx.trx.selectFrom('posts')).select(['posts.bodyAr', 'posts.bodyEn']);
  q =
    'id' in by
      ? q.where('posts.id', '=', by.id)
      : q.where('posts.kind', '=', by.kind).where('posts.slug', '=', by.slug);
  const row = await q.executeTakeFirst();
  if (!row) throw notFound();
  return { ...toRow(row), bodyAr: row.bodyAr, bodyEn: row.bodyEn };
};

const textValues = (input: PostUpdate) => ({
  ...input,
  summaryAr: blank(input.summaryAr),
  summaryEn: blank(input.summaryEn),
  bodyAr: blank(input.bodyAr),
  bodyEn: blank(input.bodyEn),
});

export const createPost = async (
  ctx: Ctx,
  input: PostInput,
): Promise<{ id: string; slug: string }> => {
  const { slug, kind, publishedAt, ...rest } = input;
  const values = defined(textValues(rest));
  return insertWithSlug(slug, baseSlug(input.titleEn, kind), (s) =>
    ctx.trx
      .insertInto('posts')
      .values({
        ...values,
        kind,
        slug: s,
        titleAr: input.titleAr,
        titleEn: input.titleEn,
        // أول نشر يُختم الآن ما لم يُحدَّد وقت (مجدول)
        publishedAt: publishedAt ?? (input.isPublished ? new Date() : null),
        updatedBy: ctx.actor.userId ?? null,
      })
      .onConflict((oc) => oc.columns(['kind', 'slug']).doNothing())
      .returning(['id', 'slug'])
      .executeTakeFirst()
      .catch(mapPgError),
  );
};

export const updatePost = async (ctx: Ctx, id: string, input: PostUpdate) => {
  const { publishedAt, isPublished, ...rest } = input;
  // في SET تشير الأعمدة إلى القيم القديمة؛ عند النشر يبقى التاريخ السابق أو يُختم الآن
  const nextAt = publishedAt === undefined ? sql`published_at` : sql`${publishedAt}::timestamptz`;
  const nextPublished = isPublished === undefined ? sql`is_published` : sql`${isPublished}`;
  const res = await ctx.trx
    .updateTable('posts')
    .set({
      ...defined(textValues(rest)),
      ...(isPublished === undefined ? {} : { isPublished }),
      publishedAt: sql`case when ${nextPublished} then coalesce(${nextAt}, now()) else ${nextAt} end`,
      updatedBy: ctx.actor.userId ?? null,
      updatedAt: sql`now()`,
    })
    .where('id', '=', id)
    .executeTakeFirst()
    .catch(mapPgError);
  if (Number(res.numUpdatedRows) === 0) throw notFound();
};

export const deletePost = async (ctx: Ctx, id: string) => {
  const res = await ctx.trx.deleteFrom('posts').where('id', '=', id).executeTakeFirst();
  if (Number(res.numDeletedRows) === 0) throw notFound();
};

// الحقول الإدارية لا تظهر للعامة (RLS يضمن أن الصف منشور ووقته حان)
export const toPublicSummary = ({
  id: _i,
  isPublished: _p,
  updatedByName: _u,
  ...rest
}: PostRow): PublicPostSummary => ({ ...rest, publishedAt: rest.publishedAt ?? rest.updatedAt });
export const toPublicPost = (p: PostDetail): PublicPost => ({
  ...toPublicSummary(p),
  bodyAr: p.bodyAr,
  bodyEn: p.bodyEn,
});
