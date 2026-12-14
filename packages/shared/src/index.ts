import { z } from 'zod';

/** غلاف الاستجابة الناجحة: { data, meta? } */
export type ApiEnvelope<T, M = Record<string, unknown>> = { data: T; meta?: M };

/** شكل الخطأ الموحّد */
export type ApiErrorBody = {
  error: {
    code: string;
    status: number;
    message: string;
    details?: unknown;
    requestId: string;
  };
};

export const healthSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  /** up/down/skipped، وdegraded لفحص غير حرج متأخر (الطابور، النسخ الاحتياطي) */
  checks: z.record(z.string(), z.enum(['up', 'down', 'skipped', 'degraded'])),
});
export type Health = z.infer<typeof healthSchema>;

/** اللغات المدعومة في الواجهة */
export const LANGS = ['ar', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export * from './identity';
export * from './catalog';
export * from './applications';
export * from './accounts';
export * from './consultations';
export * from './content';
export * from './site';
export * from './reports';
export * from './privacy';
export * from './conversion';
