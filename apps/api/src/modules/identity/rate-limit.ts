import type { RequestHandler } from 'express';
import { AppError } from '../../shared/errors.js';

/**
 * حدّ معدّل بسيط في الذاكرة لكل IP (نافذة ثابتة). يكفي لمثيل API واحد؛
 * القفل الدائم للحساب نفسه في قاعدة البيانات.
 * Simple in-memory per-IP fixed-window limiter; account lockout lives in the DB.
 */
export const createRateLimit = (opts: { windowMs: number; max: number }): RequestHandler => {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip ?? 'unknown';
    let entry = hits.get(ip);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + opts.windowMs };
      hits.set(ip, entry);
      if (hits.size > 10_000) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      }
    }
    entry.count += 1;
    if (entry.count > opts.max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return next(new AppError('RATE_LIMITED', 429, 'محاولات كثيرة، حاول بعد قليل'));
    }
    next();
  };
};
