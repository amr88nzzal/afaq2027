import { z } from 'zod';

const optionalUrl = z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional());
const bool = z.preprocess(
  (v) => (typeof v === 'string' ? v === 'true' || v === '1' : v),
  z.boolean(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  /** اتصال التطبيق بقاعدة البيانات (دور afaq_app)؛ غيابه = تشغيل بلا قاعدة */
  DATABASE_URL: optionalUrl,
  /** العنوان العام للموقع */
  PUBLIC_URL: optionalUrl,
  /** سر توقيع توكن الوصول؛ 32 حرفاً على الأقل. مطلوب حين توجد قاعدة */
  JWT_SECRET: z.string().min(32).optional(),
  ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  /** كوكي التحديث بـ Secure؛ يُعطَّل فقط للتطوير المحلي عبر http */
  COOKIE_SECURE: bool.default(true),
});

export type Config = z.infer<typeof envSchema>;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const config = envSchema.parse(env);
  if (config.DATABASE_URL && !config.JWT_SECRET) {
    throw new Error('JWT_SECRET is required when DATABASE_URL is set');
  }
  return config;
};
