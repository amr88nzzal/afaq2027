import { Router, type Request } from 'express';
import type { Db } from '../../db/index.js';
import { withActor } from '../../db/context.js';
import { loadSettings } from '../content/site.js';
import { buildRobots, buildSitemap, resolveHead } from './service.js';

const anonymous = (req: Request) => ({ kind: 'anonymous' as const, requestId: req.requestId });

/** مسار الصفحة المطلوبة: من ترويسة nginx (طلب SSI الفرعي) أو ?path= للتجربة */
const requestedPath = (req: Request): string => {
  const raw =
    req.get('x-original-uri') ?? (typeof req.query.path === 'string' ? req.query.path : '/');
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.length > 2048) return '/';
  try {
    return new URL(raw, 'http://local').pathname;
  } catch {
    return '/';
  }
};

const trimOrigin = (origin: string) => origin.replace(/\/+$/, '');

/**
 * /api/v1/seo/head: جزء <head> للصفحة (عنوان، وصف، canonical، hreflang، Open Graph، JSON-LD).
 * يطلبه nginx بطلب فرعي (SSI) عند تقديم index.html فيصل الزاحف إلى وسوم كل صفحة بلا JavaScript.
 */
export const createSeoApiRouter = (db: Db, publicUrl: string): Router => {
  const router = Router();
  const origin = trimOrigin(publicUrl);
  router.get('/head', async (req, res, next) => {
    try {
      const head = await withActor(db, anonymous(req), (ctx) =>
        resolveHead(ctx, requestedPath(req), origin),
      );
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Page-Status', String(head.status));
      res.type('html').send(head.html);
    } catch (err) {
      next(err);
    }
  });
  return router;
};

/** /sitemap.xml و/robots.txt في جذر الموقع (nginx يمررهما إلى الـ API) */
export const createSeoRootRouter = (db: Db, publicUrl: string): Router => {
  const router = Router();
  const origin = trimOrigin(publicUrl);
  router.get('/sitemap.xml', async (req, res, next) => {
    try {
      const xml = await withActor(db, anonymous(req), (ctx) => buildSitemap(ctx, origin));
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.type('application/xml').send(xml);
    } catch (err) {
      next(err);
    }
  });
  router.get('/robots.txt', async (req, res, next) => {
    try {
      const settings = await withActor(db, anonymous(req), (ctx) => loadSettings(ctx));
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.type('text/plain').send(buildRobots(settings, origin));
    } catch (err) {
      next(err);
    }
  });
  return router;
};
