import express, { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  adminPostsQuerySchema,
  blockInputSchema,
  blockUpdateSchema,
  MAX_MEDIA_BYTES,
  mediaQuerySchema,
  mediaUpdateSchema,
  POST_KINDS,
  postInputSchema,
  postUpdateSchema,
  publicPostsQuerySchema,
  SETTINGS_KEYS,
  SLUG_RE,
  type Permission,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Actor, type Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { actorOf, createAuthenticate, requireKind, requirePermission } from '../identity/index.js';
import { deleteMedia, listMedia, readMediaFile, updateMedia, uploadMedia } from './media.js';
import {
  createPost,
  deletePost,
  getPost,
  listPosts,
  toPublicPost,
  toPublicSummary,
  updatePost,
} from './posts.js';
import {
  createBlock,
  deleteBlock,
  listBlocks,
  loadPublicSite,
  loadSettings,
  saveSettings,
  updateBlock,
} from './site.js';

const idParam = z.object({ id: z.string().uuid() });
const settingsKeyParam = z.object({ key: z.enum(SETTINGS_KEYS as [string, ...string[]]) });
const publicPostParam = z.object({
  kind: z.enum(POST_KINDS),
  slug: z.string().max(120).regex(SLUG_RE),
});
const altQuery = z.object({
  altAr: z.string().max(300).optional(),
  altEn: z.string().max(300).optional(),
});

const rawBody = express.raw({ type: () => true, limit: MAX_MEDIA_BYTES });

/** يغلّف المعالج بمعاملة RLS باسم الفاعل */
const createHandle =
  (db: Db, actor: (req: Request) => Actor) =>
  (fn: (ctx: Ctx, req: Request) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res, next) => {
    try {
      const result = await withActor(db, actor(req), (ctx) => fn(ctx, req));
      if (status === 204) res.status(204).end();
      else res.status(status).json(result);
    } catch (err) {
      next(err);
    }
  };

/** يكفي أن يملك الموظف إحدى الصلاحيات */
const requireAny =
  (...codes: Permission[]): RequestHandler =>
  (req, _res, next) => {
    const perms = req.auth?.permissions ?? [];
    if (req.auth?.kind === 'staff' && codes.some((c) => perms.includes(c))) return next();
    next(new AppError('FORBIDDEN', 403, 'لا تملك الصلاحية', { required: codes }));
  };

/**
 * إدارة المحتوى والوسائط والإعدادات: /api/v1/admin/{posts,blocks,media,settings}
 * المحتوى بـ content.manage، والإعدادات بـ settings.manage، ومكتبة الوسائط يستعملها
 * محرر المحتوى ومحرر الجامعات (الشعارات) ومدير الإعدادات (صورة المشاركة)، والحذف للمحرر.
 */
export const createContentAdminRouter = (db: Db, jwtSecret: string): Router => {
  const router = Router();
  const handle = createHandle(db, actorOf);
  const content = requirePermission('content.manage');
  const settings = requirePermission('settings.manage');
  const mediaUse = requireAny('content.manage', 'universities.manage', 'settings.manage');
  router.use(
    ['/posts', '/blocks', '/media', '/settings'],
    createAuthenticate(db, jwtSecret),
    requireKind('staff'),
  );

  // الصفحات والمقالات
  router.get(
    '/posts',
    content,
    handle(async (ctx, req) => {
      const q = adminPostsQuerySchema.parse(req.query);
      const { rows, total } = await listPosts(ctx, q);
      return { data: rows, meta: { total, page: q.page, pageSize: q.pageSize } };
    }),
  );
  router.get(
    '/posts/:id',
    content,
    handle(async (ctx, req) => ({ data: await getPost(ctx, idParam.parse(req.params)) })),
  );
  router.post(
    '/posts',
    content,
    handle(
      async (ctx, req) => ({ data: await createPost(ctx, postInputSchema.parse(req.body)) }),
      201,
    ),
  );
  router.patch(
    '/posts/:id',
    content,
    handle(async (ctx, req) => {
      await updatePost(ctx, idParam.parse(req.params).id, postUpdateSchema.parse(req.body));
      return null;
    }, 204),
  );
  router.delete(
    '/posts/:id',
    content,
    handle(async (ctx, req) => {
      await deletePost(ctx, idParam.parse(req.params).id);
      return null;
    }, 204),
  );

  // الفقرات
  router.get(
    '/blocks',
    content,
    handle(async (ctx) => ({ data: await listBlocks(ctx) })),
  );
  router.post(
    '/blocks',
    content,
    handle(
      async (ctx, req) => ({ data: await createBlock(ctx, blockInputSchema.parse(req.body)) }),
      201,
    ),
  );
  router.patch(
    '/blocks/:id',
    content,
    handle(async (ctx, req) => {
      await updateBlock(ctx, idParam.parse(req.params).id, blockUpdateSchema.parse(req.body));
      return null;
    }, 204),
  );
  router.delete(
    '/blocks/:id',
    content,
    handle(async (ctx, req) => {
      await deleteBlock(ctx, idParam.parse(req.params).id);
      return null;
    }, 204),
  );

  // مكتبة الوسائط
  router.get(
    '/media',
    mediaUse,
    handle(async (ctx, req) => {
      const q = mediaQuerySchema.parse(req.query);
      const { rows, total } = await listMedia(ctx, q);
      return { data: rows, meta: { total, page: q.page, pageSize: q.pageSize } };
    }),
  );
  router.post(
    '/media',
    mediaUse,
    rawBody,
    handle(async (ctx, req) => {
      const alt = altQuery.parse(req.query);
      return {
        data: await uploadMedia(ctx, {
          buffer: Buffer.isBuffer(req.body) ? (req.body as Buffer) : Buffer.alloc(0),
          fileName: req.get('x-file-name') ?? undefined,
          ...alt,
        }),
      };
    }, 201),
  );
  router.patch(
    '/media/:id',
    mediaUse,
    handle(async (ctx, req) => {
      await updateMedia(ctx, idParam.parse(req.params).id, mediaUpdateSchema.parse(req.body));
      return null;
    }, 204),
  );
  router.delete(
    '/media/:id',
    content,
    handle(async (ctx, req) => {
      await deleteMedia(ctx, idParam.parse(req.params).id);
      return null;
    }, 204),
  );

  // الإعدادات
  router.get(
    '/settings',
    settings,
    handle(async (ctx) => ({ data: await loadSettings(ctx) })),
  );
  router.put(
    '/settings/:key',
    settings,
    handle(async (ctx, req) => {
      const { key } = settingsKeyParam.parse(req.params);
      await saveSettings(ctx, key as (typeof SETTINGS_KEYS)[number], req.body);
      return null;
    }, 204),
  );

  return router;
};

/**
 * المحتوى العام بلا دخول: /api/v1/content/*
 * يعمل بفاعل anonymous فلا يرى عبر RLS إلا المنشور الذي حان وقته والفقرات المفعّلة.
 */
export const createContentPublicRouter = (db: Db): Router => {
  const router = Router();
  const handle = createHandle(db, (req) => ({ kind: 'anonymous', requestId: req.requestId }));
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    next();
  });

  router.get(
    '/site',
    handle(async (ctx) => ({ data: await loadPublicSite(ctx) })),
  );
  router.get(
    '/posts',
    handle(async (ctx, req) => {
      const q = publicPostsQuerySchema.parse(req.query);
      const { rows, total } = await listPosts(ctx, q);
      return {
        data: rows.map(toPublicSummary),
        meta: { total, page: q.page, pageSize: q.pageSize },
      };
    }),
  );
  router.get(
    '/posts/:kind/:slug',
    handle(async (ctx, req) => ({
      data: toPublicPost(await getPost(ctx, publicPostParam.parse(req.params))),
    })),
  );
  return router;
};

/**
 * الصور العامة: /api/v1/media/:id — المعرّف لا يتغير محتواه أبداً (الاستبدال = صورة جديدة)،
 * فيُخزَّن طويلاً في المتصفح وCloudflare. النوع دائماً image/webp أعاد الخادم ترميزه.
 */
export const createMediaPublicRouter = (db: Db): Router => {
  const router = Router();
  router.get('/:id', async (req, res, next) => {
    try {
      const parsed = idParam.safeParse(req.params);
      if (!parsed.success) throw new AppError('NOT_FOUND', 404, 'الصورة غير موجودة');
      const file = await withActor(db, { kind: 'anonymous', requestId: req.requestId }, (ctx) =>
        readMediaFile(ctx, parsed.data.id),
      );
      if (!file) throw new AppError('NOT_FOUND', 404, 'الصورة غير موجودة');
      const etag = `"${file.sha256.trim()}"`;
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      if (req.get('if-none-match') === etag) {
        res.status(304).end();
        return;
      }
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      );
      res.send(file.data);
    } catch (err) {
      next(err);
    }
  });
  return router;
};
