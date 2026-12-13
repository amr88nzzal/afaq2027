import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  PERMISSIONS,
  auditQuerySchema,
  createStaffSchema,
  roleInputSchema,
  roleUpdateSchema,
  updateUserSchema,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Ctx } from '../../db/context.js';
import {
  createRole,
  createStaff,
  deleteRole,
  listAudit,
  listRoles,
  listUsers,
  resetPassword,
  updateRole,
  updateUser,
} from './admin.service.js';
import { invalidateAuthCache } from './auth-cache.js';
import { actorOf, createAuthenticate, requireKind, requirePermission } from './middleware.js';

const idParam = z.object({ id: z.string().uuid() });
// شاشة «الموظفون»: لا تعرض الطلاب ولا تعدّلهم؛ حسابات الطلاب تُدار من /admin/students
const usersQuery = z.object({
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const createAdminRouter = (db: Db, jwtSecret: string): Router => {
  const router = Router();
  router.use(createAuthenticate(db, jwtSecret), requireKind('staff'));

  /** يغلّف المعالج بمعاملة RLS باسم الموظف الحالي */
  const handle =
    (fn: (ctx: Ctx, req: Request) => Promise<unknown>, status = 200): RequestHandler =>
    async (req, res, next) => {
      try {
        const result = await withActor(db, actorOf(req), (ctx) => fn(ctx, req));
        // بعد الالتزام: لا يبقى في الذاكرة المؤقتة ما قرأه طلب متزامن قبل الالتزام
        if (req.method !== 'GET') invalidateAuthCache();
        if (status === 204) res.status(204).end();
        else res.status(status).json(result);
      } catch (err) {
        next(err);
      }
    };

  router.get('/permissions', (_req, res) => {
    res.json({ data: PERMISSIONS });
  });

  router.get(
    '/users',
    requirePermission('users.read'),
    handle(async (ctx, req) => {
      const q = usersQuery.parse(req.query);
      const { rows, total } = await listUsers(ctx, { ...q, kind: 'staff' });
      return { data: rows, meta: { total, page: q.page, pageSize: q.pageSize } };
    }),
  );

  router.post(
    '/users',
    requirePermission('users.manage'),
    handle(
      async (ctx, req) => ({
        data: await createStaff(ctx, req.auth!, createStaffSchema.parse(req.body)),
      }),
      201,
    ),
  );

  router.patch(
    '/users/:id',
    requirePermission('users.manage'),
    handle(async (ctx, req) => {
      const { id } = idParam.parse(req.params);
      await updateUser(ctx, req.auth!, id, updateUserSchema.parse(req.body));
      return null;
    }, 204),
  );

  router.post(
    '/users/:id/reset-password',
    requirePermission('users.manage'),
    handle(async (ctx, req) => {
      const { id } = idParam.parse(req.params);
      return { data: await resetPassword(ctx, req.auth!, id) };
    }),
  );

  router.get(
    '/roles',
    requirePermission('users.read'),
    handle(async (ctx) => ({ data: await listRoles(ctx) })),
  );

  router.post(
    '/roles',
    requirePermission('roles.manage'),
    handle(
      async (ctx, req) => ({
        data: { id: await createRole(ctx, req.auth!, roleInputSchema.parse(req.body)) },
      }),
      201,
    ),
  );

  router.patch(
    '/roles/:id',
    requirePermission('roles.manage'),
    handle(async (ctx, req) => {
      const { id } = idParam.parse(req.params);
      await updateRole(ctx, req.auth!, id, roleUpdateSchema.parse(req.body));
      return null;
    }, 204),
  );

  router.delete(
    '/roles/:id',
    requirePermission('roles.manage'),
    handle(async (ctx, req) => {
      await deleteRole(ctx, idParam.parse(req.params).id);
      return null;
    }, 204),
  );

  router.get(
    '/audit',
    requirePermission('audit.read'),
    handle(async (ctx, req) => {
      const q = auditQuerySchema.parse(req.query);
      const { rows, total } = await listAudit(ctx, q);
      return { data: rows, meta: { total, page: q.page, pageSize: q.pageSize } };
    }),
  );

  return router;
};
