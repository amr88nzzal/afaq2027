import type { Request, RequestHandler } from 'express';
import type { Permission, UserKind } from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Actor } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { cache, CACHE_MS, type Snapshot } from './auth-cache.js';
import { isAdminUser, loadPermissions, mfaSetupRequiredFor } from './service.js';

export { invalidateAuthCache } from './auth-cache.js';
import { verifyAccessToken } from './tokens.js';

export type AuthContext = {
  userId: string;
  kind: UserKind;
  permissions: Permission[];
  permissionsVersion: number;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

/** المسارات المسموحة قبل تغيير كلمة المرور المؤقتة */
const PASSWORD_CHANGE_ALLOWED = new Set(['/auth/me', '/auth/change-password', '/auth/logout']);
/** المسارات المسموحة لمدير النظام قبل إعداد التحقق الثنائي */
const MFA_SETUP_ALLOWED = new Set([
  ...PASSWORD_CHANGE_ALLOWED,
  '/account/totp',
  '/account/totp/setup',
  '/account/totp/enable',
]);
const pathOf = (url: string): string =>
  (url.split('?')[0] ?? '').replace(/^\/api\/v1/, '').replace(/\/+$/, '');

const unauthorized = () => new AppError('UNAUTHORIZED', 401, 'يلزم تسجيل الدخول');
const forbidden = (details?: unknown) =>
  new AppError('FORBIDDEN', 403, 'لا تملك صلاحية تنفيذ هذا الإجراء', details);

/** فاعل قاعدة البيانات للطلب الحالي (لـ withActor) */
export const actorOf = (req: Request) => {
  if (!req.auth) throw unauthorized();
  return {
    kind: req.auth.kind,
    userId: req.auth.userId,
    requestId: req.requestId,
    ip: req.ip,
  } satisfies Actor & { userId: string };
};

/** يتحقق من توكن الوصول ويحمّل حالة المستخدم وصلاحياته */
export const createAuthenticate =
  (db: Db, jwtSecret: string): RequestHandler =>
  async (req, res, next) => {
    try {
      const header = req.headers.authorization;
      const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
      const claims = token ? await verifyAccessToken(token, jwtSecret) : null;
      if (!claims) throw unauthorized();

      let snap = cache.get(claims.userId);
      if (!snap || Date.now() - snap.at > CACHE_MS) {
        snap = await withActor(
          db,
          { kind: claims.kind, userId: claims.userId, requestId: req.requestId },
          async (ctx): Promise<Snapshot> => {
            const user = await ctx.trx
              .selectFrom('users')
              .select([
                'kind',
                'status',
                'mustChangePassword',
                'permissionsVersion',
                'totpEnabledAt',
              ])
              .where('id', '=', claims.userId)
              .executeTakeFirst();
            return {
              active: !!user && user.status === 'active' && user.kind === claims.kind,
              mustChangePassword: user?.mustChangePassword ?? false,
              mfaSetupRequired:
                !!user &&
                user.kind === 'staff' &&
                mfaSetupRequiredFor(!!user.totpEnabledAt, await isAdminUser(ctx, claims.userId)),
              permissionsVersion: user?.permissionsVersion ?? 0,
              permissions: user?.kind === 'staff' ? await loadPermissions(ctx, claims.userId) : [],
              at: Date.now(),
            };
          },
        );
        cache.set(claims.userId, snap);
      }
      if (!snap.active) throw unauthorized();
      // توكن صادر قبل تغيير كلمة المرور أو الأدوار أو إبطال الجلسات: يُرفض فوراً بدل بقائه
      // صالحاً حتى انتهائه (15 دقيقة)، والواجهة تجدده تلقائياً من كوكي التحديث إن بقي صالحاً
      if (claims.permissionsVersion < snap.permissionsVersion) throw unauthorized();
      if (snap.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.has(pathOf(req.originalUrl))) {
        throw new AppError('PASSWORD_CHANGE_REQUIRED', 403, 'يجب تغيير كلمة المرور المؤقتة أولاً');
      }
      if (snap.mfaSetupRequired && !MFA_SETUP_ALLOWED.has(pathOf(req.originalUrl))) {
        throw new AppError('MFA_SETUP_REQUIRED', 403, 'يجب تفعيل التحقق الثنائي أولاً');
      }
      req.auth = {
        userId: claims.userId,
        kind: claims.kind,
        permissions: snap.permissions,
        permissionsVersion: snap.permissionsVersion,
      };
      // الواجهة تعيد تحميل /auth/me حين يتغير الرقم
      res.setHeader('X-Permissions-Version', String(snap.permissionsVersion));
      next();
    } catch (err) {
      next(err);
    }
  };

export const requireKind =
  (kind: UserKind): RequestHandler =>
  (req, _res, next) => {
    if (!req.auth) return next(unauthorized());
    if (req.auth.kind !== kind) return next(forbidden());
    next();
  };

/** يشترط موظفاً يملك الصلاحية؛ الفحص على الخادم دائماً */
export const requirePermission =
  (code: Permission): RequestHandler =>
  (req, _res, next) => {
    if (!req.auth) return next(unauthorized());
    if (req.auth.kind !== 'staff' || !req.auth.permissions.includes(code)) {
      return next(forbidden({ required: code }));
    }
    next();
  };
