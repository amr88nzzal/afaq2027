import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  adminUniversitiesQuerySchema,
  countryInputSchema,
  countryUpdateSchema,
  matchInputSchema,
  programIdsQuerySchema,
  programInputSchema,
  programUpdateSchema,
  publicProgramsQuerySchema,
  publicUniversitiesQuerySchema,
  SLUG_RE,
  universityInputSchema,
  universityUpdateSchema,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Actor, type Ctx } from '../../db/context.js';
import { actorOf, createAuthenticate, requireKind, requirePermission } from '../identity/index.js';
import { createRateLimit } from '../identity/rate-limit.js';
import {
  createCountry,
  createProgram,
  createUniversity,
  deleteProgram,
  deleteUniversity,
  getPublicProgram,
  getUniversity,
  listCountries,
  matchPrograms,
  programsByIds,
  listUniversities,
  searchPrograms,
  updateCountry,
  updateProgram,
  updateUniversity,
} from './service.js';

const idParam = z.object({ id: z.string().uuid() });
const codeParam = z.object({
  code: z
    .string()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
});
const slugParam = z.object({ slug: z.string().max(120).regex(SLUG_RE) });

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

/** إدارة الكتالوج: /api/v1/admin/{countries,universities,programs} */
export const createCatalogAdminRouter = (db: Db, jwtSecret: string): Router => {
  const router = Router();
  const handle = createHandle(db, actorOf);
  const read = requirePermission('universities.read');
  const manage = requirePermission('universities.manage');
  router.use(
    ['/countries', '/universities', '/programs'],
    createAuthenticate(db, jwtSecret),
    requireKind('staff'),
  );

  router.get(
    '/countries',
    read,
    handle(async (ctx) => ({ data: await listCountries(ctx, false) })),
  );
  router.post(
    '/countries',
    manage,
    handle(
      async (ctx, req) => ({
        data: { id: await createCountry(ctx, countryInputSchema.parse(req.body)) },
      }),
      201,
    ),
  );
  router.patch(
    '/countries/:code',
    manage,
    handle(async (ctx, req) => {
      const { code } = codeParam.parse(req.params);
      await updateCountry(ctx, code, countryUpdateSchema.parse(req.body));
      return null;
    }, 204),
  );

  router.get(
    '/universities',
    read,
    handle(async (ctx, req) => {
      const q = adminUniversitiesQuerySchema.parse(req.query);
      const { rows, total } = await listUniversities(ctx, q);
      return { data: rows, meta: { total, page: q.page, pageSize: q.pageSize } };
    }),
  );
  router.get(
    '/universities/:id',
    read,
    handle(async (ctx, req) => ({ data: await getUniversity(ctx, idParam.parse(req.params)) })),
  );
  router.post(
    '/universities',
    manage,
    handle(
      async (ctx, req) => ({
        data: await createUniversity(ctx, universityInputSchema.parse(req.body)),
      }),
      201,
    ),
  );
  router.patch(
    '/universities/:id',
    manage,
    handle(async (ctx, req) => {
      const { id } = idParam.parse(req.params);
      await updateUniversity(ctx, id, universityUpdateSchema.parse(req.body));
      return null;
    }, 204),
  );
  router.delete(
    '/universities/:id',
    manage,
    handle(async (ctx, req) => {
      await deleteUniversity(ctx, idParam.parse(req.params).id);
      return null;
    }, 204),
  );

  router.post(
    '/universities/:id/programs',
    manage,
    handle(
      async (ctx, req) => ({
        data: await createProgram(
          ctx,
          idParam.parse(req.params).id,
          programInputSchema.parse(req.body),
        ),
      }),
      201,
    ),
  );
  router.patch(
    '/programs/:id',
    manage,
    handle(async (ctx, req) => {
      const { id } = idParam.parse(req.params);
      await updateProgram(ctx, id, programUpdateSchema.parse(req.body));
      return null;
    }, 204),
  );
  router.delete(
    '/programs/:id',
    manage,
    handle(async (ctx, req) => {
      await deleteProgram(ctx, idParam.parse(req.params).id);
      return null;
    }, 204),
  );

  return router;
};

/**
 * الكتالوج العام بلا تسجيل دخول: /api/v1/catalog/*
 * يعمل بفاعل anonymous فلا يرى عبر RLS إلا المنشور.
 */
export const createCatalogPublicRouter = (db: Db): Router => {
  const router = Router();
  const handle = createHandle(db, (req) => ({ kind: 'anonymous', requestId: req.requestId }));
  // الكتالوج عام ونادر التغير: تخزين قصير في المتصفح والوسطاء
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    next();
  });

  router.get(
    '/countries',
    handle(async (ctx) => ({
      data: (await listCountries(ctx, true)).map(({ id: _id, isActive: _a, ...c }) => c),
    })),
  );
  router.get(
    '/universities',
    handle(async (ctx, req) => {
      const q = publicUniversitiesQuerySchema.parse(req.query);
      const { rows, total } = await listUniversities(ctx, q);
      return {
        data: rows.map(publicUniversity),
        meta: { total, page: q.page, pageSize: q.pageSize },
      };
    }),
  );
  router.get(
    '/universities/:slug',
    handle(async (ctx, req) => {
      const uni = await getUniversity(ctx, slugParam.parse(req.params));
      return { data: { ...publicUniversity(uni), programs: uni.programs.map(publicProgram) } };
    }),
  );
  router.get(
    '/universities/:slug/programs/:program',
    handle(async (ctx, req) => {
      const { slug } = slugParam.parse(req.params);
      const { slug: program } = slugParam.parse({ slug: req.params['program'] });
      return { data: await getPublicProgram(ctx, slug, program) };
    }),
  );
  router.get(
    '/programs',
    handle(async (ctx, req) => {
      // القائمة المختصرة: ?ids=a,b (بلا ترقيم ولا فلاتر)
      if (req.query['ids'] !== undefined) {
        const { ids } = programIdsQuerySchema.parse(req.query);
        return { data: await programsByIds(ctx, ids) };
      }
      const q = publicProgramsQuerySchema.parse(req.query);
      const { rows, total } = await searchPrograms(ctx, q);
      return { data: rows, meta: { total, page: q.page, pageSize: q.pageSize } };
    }),
  );

  // اقتراح التخصصات: POST كي لا يظهر معدل الطالب وميزانيته في الرابط وسجلات الوسطاء والقياس
  const matchLimit = createRateLimit({ windowMs: 60_000, max: 30 });
  router.post('/programs/match', matchLimit, async (req, res, next) => {
    try {
      const input = matchInputSchema.parse(req.body);
      const result = await withActor(db, { kind: 'anonymous', requestId: req.requestId }, (ctx) =>
        matchPrograms(ctx, input),
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
};

// الحقول الإدارية لا تظهر للعامة
const publicUniversity = <T extends { isPublished: boolean; updatedAt: string }>({
  isPublished: _p,
  ...rest
}: T) => rest;
const publicProgram = <T extends { isPublished: boolean }>({ isPublished: _p, ...rest }: T) => rest;
