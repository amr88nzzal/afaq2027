import { BRAND_NAME } from '@afaq/shared';
import { createApp } from './app.js';
import { createDb } from './db/index.js';
import { enqueueDepositReminders } from './modules/applications/index.js';
import { startReminderWorker } from './modules/consultations/index.js';
import { enqueueFollowUps } from './modules/conversion/index.js';
import { startOutboxWorker } from './modules/notifications/outbox.js';
import { startTelegramPoller } from './modules/notifications/telegram.js';
import {
  createFallbackTransport,
  createSmtpTransport,
  createTelegramApi,
} from './modules/notifications/transports.js';
import {
  backupProbe,
  createMonitor,
  dbProbe,
  filesProbe,
  outboxProbe,
  runProbes,
  startMonitor,
  telegramProbe,
  type Probe,
} from './modules/ops/index.js';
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

// استقبال رسائل البوت (ربط الحسابات) داخل العملية نفسها، مع فحص الإعداد عند البدء
const poller =
  db && config.WORKER_ENABLED && telegram
    ? startTelegramPoller(db, telegram.api, logger, { botUsername: telegram.username })
    : undefined;

// فحوص الجاهزية: القاعدة والمستندات حرجة، والطابور والنسخ الاحتياطي غير حرجين
const probes: Probe[] = [
  ...(db ? [dbProbe(db), outboxProbe(db)] : []),
  ...(files && config.UPLOAD_DIR ? [filesProbe(config.UPLOAD_DIR)] : []),
  backupProbe(config.BACKUP_STATUS_FILE),
  ...(poller ? [telegramProbe(poller.state)] : []),
];
const health = () => runProbes(probes);

const app = createApp({
  logger,
  files,
  health: db ? health : undefined,
  identity:
    db && config.JWT_SECRET
      ? {
          db,
          cookieSecure: config.COOKIE_SECURE,
          telegramBotUsername: telegram?.username,
          // روابط الصفحات العامة في الوسوم وsitemap تُبنى منه
          publicUrl: config.PUBLIC_URL ?? 'http://localhost:5173',
          umami: config.UMAMI_API_KEY
            ? { url: config.UMAMI_API_URL, apiKey: config.UMAMI_API_KEY }
            : null,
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
// المتابعة التلقائية لمن بدأ ولم يكمل: فحص كل ساعة (الخطوات بالأيام)
const followUps =
  db && config.WORKER_ENABLED && config.JWT_SECRET
    ? startPeriodic(
        () => enqueueFollowUps(db, config.JWT_SECRET!),
        (err) => logger.error({ err }, 'follow-ups failed'),
        60 * 60_000,
      )
    : undefined;
// التنبيه التشغيلي للمسؤول: مباشرة عبر تيليجرام و/أو البريد، لا عبر الطابور
const alertChannels = {
  telegram:
    telegram && config.ALERT_TELEGRAM_CHAT_ID
      ? { api: telegram.api, chatId: config.ALERT_TELEGRAM_CHAT_ID }
      : undefined,
  mail:
    config.ALERT_EMAIL && config.SMTP_URL ? { transport: mail, to: config.ALERT_EMAIL } : undefined,
};
const monitor =
  db && config.WORKER_ENABLED && (alertChannels.telegram || alertChannels.mail)
    ? startMonitor(
        createMonitor({
          check: health,
          channels: alertChannels,
          logger,
          host: config.PUBLIC_URL ?? 'http://localhost:3000',
        }),
        config.ALERT_INTERVAL_MINUTES * 60_000,
        logger,
      )
    : undefined;
if (production && !monitor)
  logger.warn('ops alerts are off: set ALERT_TELEGRAM_CHAT_ID or ALERT_EMAIL');

const server = app.listen(config.PORT, () => {
  logger.info(
    {
      port: config.PORT,
      db: Boolean(db),
      files: Boolean(files),
      smtp: Boolean(config.SMTP_URL),
      telegram: Boolean(telegram),
      worker: Boolean(worker),
      alerts: Boolean(monitor),
    },
    'api listening',
  );
});

// إيقاف نظيف عند إعادة تشغيل الحاوية
const shutdown = (signal: string) => {
  logger.info({ signal }, 'shutting down');
  poller?.stop();
  monitor?.stop();
  reminders?.stop();
  depositReminders?.stop();
  followUps?.stop();
  server.close(() => {
    void (worker ? worker.stop() : Promise.resolve())
      .then(() => (db ? db.destroy() : undefined))
      .finally(() => process.exit(0));
  });
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
