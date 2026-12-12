import { z } from 'zod';

const optionalUrl = z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  /** اتصال التطبيق بقاعدة البيانات؛ غيابه = تشغيل بلا قاعدة (فحص الصحة يعرضها skipped) */
  DATABASE_URL: optionalUrl,
  /** العنوان العام للموقع */
  PUBLIC_URL: optionalUrl,
});

export type Config = z.infer<typeof envSchema>;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => envSchema.parse(env);
