import cookieParser from 'cookie-parser';
import { Router, type CookieOptions, type Request, type Response } from 'express';
import {
  changePasswordSchema,
  loginSchema,
  registerStudentSchema,
  type ApiEnvelope,
  type Session,
  type UserKind,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { AppError } from '../../shared/errors.js';
import { invalidateAuthCache } from './auth-cache.js';
import { actorOf, createAuthenticate } from './middleware.js';
import { createRateLimit } from './rate-limit.js';
import {
  changePassword,
  getMe,
  login,
  logout,
  refresh,
  registerStudent,
  type AuthSettings,
  type Client,
  type IssuedSession,
} from './service.js';

export const REFRESH_COOKIE = 'afaq_refresh';

export type AuthRouterDeps = {
  db: Db;
  settings: AuthSettings;
  cookieSecure: boolean;
  /** حدود المعدّل؛ تُرفع في الاختبارات */
  loginRateLimit?: { windowMs: number; max: number };
};

const clientOf = (req: Request): Client => ({
  ip: req.ip,
  userAgent: req.headers['user-agent'],
  requestId: req.requestId,
});

export const createAuthRouter = ({
  db,
  settings,
  cookieSecure,
  loginRateLimit = { windowMs: 15 * 60_000, max: 30 },
}: AuthRouterDeps): Router => {
  const router = Router();
  router.use(cookieParser());
  const authenticate = createAuthenticate(db, settings.jwtSecret);
  const limit = createRateLimit(loginRateLimit);

  // الكوكي محصور بمسار المصادقة فلا يُرسل مع بقية الطلبات
  const cookieOptions = (): CookieOptions => ({
    httpOnly: true,
    secure: cookieSecure,
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: settings.refreshTtlDays * 86_400_000,
  });
  const clearCookie = (res: Response) =>
    res.clearCookie(REFRESH_COOKIE, { ...cookieOptions(), maxAge: undefined });

  const sendSession = (res: Response, session: IssuedSession, status = 200) => {
    const { refreshToken, ...rest } = session;
    res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions());
    res.setHeader('Cache-Control', 'no-store');
    const body: ApiEnvelope<Session> = { data: rest };
    res.status(status).json(body);
  };

  const loginFor = (kind: UserKind) =>
    router.post(`/${kind}/login`, limit, async (req, res, next) => {
      try {
        const input = loginSchema.parse(req.body);
        sendSession(res, await login(db, settings, kind, input, clientOf(req)));
      } catch (err) {
        next(err);
      }
    });
  loginFor('staff');
  loginFor('student');

  router.post('/student/register', limit, async (req, res, next) => {
    try {
      const input = registerStudentSchema.parse(req.body);
      sendSession(res, await registerStudent(db, settings, input, clientOf(req)), 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', limit, async (req, res, next) => {
    try {
      const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
      if (!token) {
        clearCookie(res);
        throw new AppError('INVALID_REFRESH', 401, 'انتهت الجلسة، سجّل الدخول مجدداً');
      }
      try {
        sendSession(res, await refresh(db, settings, token, clientOf(req)));
      } catch (err) {
        clearCookie(res);
        throw err;
      }
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
      if (token) await logout(db, token, clientOf(req));
      clearCookie(res);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', authenticate, async (req, res, next) => {
    try {
      res.json({ data: await getMe(db, actorOf(req)) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/change-password', authenticate, async (req, res, next) => {
    try {
      const input = changePasswordSchema.parse(req.body);
      const session = await changePassword(db, settings, actorOf(req), input, clientOf(req));
      invalidateAuthCache(session.user.id);
      sendSession(res, session);
    } catch (err) {
      next(err);
    }
  });

  return router;
};
