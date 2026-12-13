import { createApp } from './app.js';
import { createDb, pingDb } from './db/index.js';
import { loadConfig } from './shared/config.js';
import { createLocalFileStore } from './shared/files.js';
import { createLogger } from './shared/logging.js';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
const db = config.DATABASE_URL ? createDb(config.DATABASE_URL) : undefined;

const files =
  config.UPLOAD_DIR && config.FILES_ENCRYPTION_KEYS
    ? createLocalFileStore(config.UPLOAD_DIR, config.FILES_ENCRYPTION_KEYS)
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
          settings: {
            jwtSecret: config.JWT_SECRET,
            accessTtlSeconds: config.ACCESS_TTL_SECONDS,
            refreshTtlDays: config.REFRESH_TTL_DAYS,
          },
        }
      : undefined,
});

const server = app.listen(config.PORT, () => {
  logger.info({ port: config.PORT, db: Boolean(db), files: Boolean(files) }, 'api listening');
});

// إيقاف نظيف عند إعادة تشغيل الحاوية
const shutdown = (signal: string) => {
  logger.info({ signal }, 'shutting down');
  server.close(() => {
    void (db ? db.destroy() : Promise.resolve()).finally(() => process.exit(0));
  });
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
