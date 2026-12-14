import { z } from 'zod';
import { parseFileKeys } from './files.js';

const optionalUrl = z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional());
const bool = z.preprocess(
  (v) => (typeof v === 'string' ? v === 'true' || v === '1' : v),
  z.boolean(),
);

const UMAMI_KEY_RE = /^umami_[A-Za-z0-9]{8,128}$/;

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
  /** مجلد المستندات المرفوعة (وحدة تخزين Docker) */
  UPLOAD_DIR: z.preprocess((v) => (v === '' ? undefined : v), z.string().optional()),
  /** مفاتيح تشفير المستندات "k1:BASE64" (32 بايت، الأول هو الحالي). مطلوب مع UPLOAD_DIR */
  FILES_ENCRYPTION_KEYS: z.preprocess((v) => (v === '' ? undefined : v), z.string().optional()),
  /** SMTP للبريد، مثل smtps://resend:API_KEY@smtp.resend.com:465 */
  SMTP_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
  /** المرسل، مثل "Afaq Global <no-reply@amrodev.com>" */
  MAIL_FROM: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(200).optional()),
  /** بوت إشعارات تيليجرام (من BotFather)؛ غيابهما = تيليجرام معطّل */
  TELEGRAM_BOT_TOKEN: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string()
      .regex(/^\d+:[A-Za-z0-9_-]{30,}$/)
      .optional(),
  ),
  TELEGRAM_BOT_USERNAME: z.preprocess(
    (v) => (v === '' ? undefined : typeof v === 'string' ? v.replace(/^@/, '') : v),
    z
      .string()
      .regex(/^[A-Za-z0-9_]{5,32}$/)
      .optional(),
  ),
  /** إلزام مدير النظام بالتحقق الثنائي؛ اختياري افتراضياً (قرار المالك 2026-12-13) */
  REQUIRE_ADMIN_TOTP: bool.default(false),
  /** التنبيه التشغيلي (المرحلة 9): محادثة تيليجرام للمسؤول (رقم، والمجموعات بإشارة سالبة) */
  ALERT_TELEGRAM_CHAT_ID: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string()
      .regex(/^-?\d{3,20}$/)
      .optional(),
  ),
  /** بريد المسؤول للتنبيهات التشغيلية (يحتاج SMTP_URL) */
  ALERT_EMAIL: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().email().max(254).optional(),
  ),
  /** دقائق بين فحوص المراقبة */
  ALERT_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(60).default(5),
  /** ملف حالة النسخ الاحتياطي الذي تكتبه حاوية backup (وحدة backups مركّبة للقراءة) */
  BACKUP_STATUS_FILE: z.preprocess((v) => (v === '' ? undefined : v), z.string().optional()),
  /** واجهة Umami الداخلية لقسم الزيارات في التقارير (افتراضياً خدمة compose) */
  UMAMI_API_URL: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().url().default('http://umami:3000'),
  ),
  /** مفتاح API من Umami (Settings ← API keys)، يبدأ بـ umami_؛ غيابه = قسم الزيارات يطلب ضبطه */
  // ميزة اختيارية للتقارير فقط: قيمة بصيغة خاطئة تُعطّل قسم الزيارات مع تحذير، ولا تُسقط الـ API كله
  UMAMI_API_KEY: z.preprocess((v) => {
    if (v === '' || v === undefined) return undefined;
    if (typeof v === 'string' && UMAMI_KEY_RE.test(v)) return v;
    console.warn('UMAMI_API_KEY ignored: expected umami_<letters/digits>; visits section disabled');
    return undefined;
  }, z.string().optional()),
  /** عامل طابور الإشعارات داخل عملية الـ API (مثيل واحد) */
  WORKER_ENABLED: bool.default(true),
});

export type Config = z.infer<typeof envSchema>;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const config = envSchema.parse(env);
  if (config.DATABASE_URL && !config.JWT_SECRET) {
    throw new Error('JWT_SECRET is required when DATABASE_URL is set');
  }
  if (config.UPLOAD_DIR && !config.FILES_ENCRYPTION_KEYS) {
    throw new Error('FILES_ENCRYPTION_KEYS is required when UPLOAD_DIR is set');
  }
  if (config.FILES_ENCRYPTION_KEYS) parseFileKeys(config.FILES_ENCRYPTION_KEYS);
  if (config.ALERT_TELEGRAM_CHAT_ID && !config.TELEGRAM_BOT_TOKEN) {
    throw new Error('ALERT_TELEGRAM_CHAT_ID needs TELEGRAM_BOT_TOKEN');
  }
  if (!!config.TELEGRAM_BOT_TOKEN !== !!config.TELEGRAM_BOT_USERNAME) {
    throw new Error('TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME go together');
  }
  // روابط البريد تحتاج العنوان العام، والإرسال يحتاج SMTP
  if (config.NODE_ENV === 'production' && config.DATABASE_URL) {
    if (!config.PUBLIC_URL) throw new Error('PUBLIC_URL is required in production');
    if (config.SMTP_URL && !config.MAIL_FROM)
      throw new Error('MAIL_FROM is required with SMTP_URL');
  }
  return config;
};
