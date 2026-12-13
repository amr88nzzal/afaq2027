import { BRAND_NAME } from '@afaq/shared';
import { createApp } from './app.js';
import { createDb, pingDb } from './db/index.js';
import { enqueueDepositReminders } from './modules/applications/index.js';
import { startReminderWorker } from './modules/consultations/index.js';
import { startOutboxWorker } from './modules/notifications/outbox.js';
import { startTelegramPoller } from './modules/notifications/telegram.js';
import {
  createFallbackTransport,
  createSmtpTransport,
  createTelegramApi,
} from './modules/notifications/transports.js';
import { loadConfig } from './shared/config.js';
import { createLocalFileStore } from './shared/files.js';
import { createLogger } from './shared/logging.js';
import { startPeriodic } from './shared/periodic.js';
import { createSecretBox } from './shared/secrets.js';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
const db = config.DATABASE_URL ? createDb(config.DATABASE_URL) : undefined;
const production = config.NODE_ENV === 'production';

const files =
  config.UPLOAD_DIR && config.FILES_ENCRYPTION_KEYS
    ? createLocalFileStore(config.UPLOAD_DIR, config.FILES_ENCRYPTION_KEYS)
    : undefined;
const secretBox = config.FILES_ENCRYPTION_KEYS
  ? createSecretBox(config.FILES_ENCRYPTION_KEYS)
  : undefined;

const telegram =
  config.TELEGRAM_BOT_TOKEN && config.TELEGRAM_BOT_USERNAME
    ? { api: createTelegramApi(config.TELEGRAM_BOT_TOKEN), username: config.TELEGRAM_BOT_USERNAME }
    : undefined;

const app = createApp({
  logger,
  files,
  checkDb: db ? () => pingDb(db) : undefined,
  identity:
    db && config.JWT_SECRET
      ? {
          db,
          cookieSecure: config.COOKIE_SECURE,
          telegramBotUsername: telegram?.username,
          // روابط الصفحات العامة في الوسوم وsitemap تُبنى منه
          publicUrl: config.PUBLIC_URL ?? 'http://localhost:5173',
          settings: {
            jwtSecret: config.JWT_SECRET,
            accessTtlSeconds: config.ACCESS_TTL_SECONDS,
            refreshTtlDays: config.REFRESH_TTL_DAYS,
            requireAdminTotp: config.REQUIRE_ADMIN_TOTP,
            secretBox,
          },
        }
      : undefined,
});

// عامل الإشعارات (البريد وتيليجرام) واستقبال رسائل البوت داخل العملية نفسها
const mail = config.SMTP_URL
  ? createSmtpTransport(
      config.SMTP_URL,
      config.MAIL_FROM ?? `${BRAND_NAME.en} <no-reply@localhost>`,
    )
  : createFallbackTransport(logger, production);
if (!config.SMTP_URL) logger.warn('SMTP_URL is not set: emails are not sent');
const worker =
  db && config.WORKER_ENABLED
    ? startOutboxWorker({
        db,
        logger,
        mail,
        telegram: telegram?.api,
        publicUrl: config.PUBLIC_URL ?? 'http://localhost:5173',
      })
    : undefined;
// تذكيرات الاجتماعات (قبل يوم وقبل ساعة) تُدرج في الطابور نفسه
const reminders =
  db && config.WORKER_ENABLED
    ? startReminderWorker(db, (err) => logger.error({ err }, 'meeting reminders failed'))
    : undefined;
// تذكير موعد العربون (المرحلة 5ج): فحص كل ساعة يكفي لأن الموعد بالأيام
const depositReminders =
  db && config.WORKER_ENABLED
    ? startPeriodic(
        () => enqueueDepositReminders(db),
        (err) => logger.error({ err }, 'deposit reminders failed'),
        60 * 60_000,
      )
    : undefined;
const poller =
  db && config.WORKER_ENABLED && telegram
    ? startTelegramPoller(db, telegram.api, logger)
    : undefined;

const server = app.listen(config.PORT, () => {
  logger.info(
    {
      port: config.PORT,
      db: Boolean(db),
      files: Boolean(files),
      smtp: Boolean(config.SMTP_URL),
      telegram: Boolean(telegram),
      worker: Boolean(worker),
    },
    'api listening',
  );
});

// إيقاف نظيف عند إعادة تشغيل الحاوية
const shutdown = (signal: string) => {
  logger.info({ signal }, 'shutting down');
  poller?.stop();
  reminders?.stop();
  depositReminders?.stop();
  server.close(() => {
    void (worker ? worker.stop() : Promise.resolve())
      .then(() => (db ? db.destroy() : undefined))
      .finally(() => process.exit(0));
  });
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
