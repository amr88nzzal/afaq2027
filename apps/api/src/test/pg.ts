import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import pg from 'pg';

export type TestPg = {
  /** اتصال المالك (يتجاوز RLS) */
  ownerUrl: string;
  /** اتصال دور afaq_app (خاضع لـ RLS) كما في الإنتاج */
  appUrl: string;
  stop: () => Promise<void>;
};

const APP_PASSWORD = 'test-app-password-0123456789';
const MIGRATIONS = fileURLToPath(new URL('../../migrations', import.meta.url));
// الأدوار عامة على الخادم: نسلسل التهيئة بين ملفات الاختبار المتوازية
const SETUP_LOCK = 515151;

const withDb = (url: string, name: string, user?: string, password?: string): string => {
  const u = new URL(url);
  u.pathname = `/${name}`;
  if (user) u.username = user;
  if (password) u.password = password;
  return u.toString();
};

/**
 * ينشئ قاعدة اختبار جديدة على خادم TEST_PG_ADMIN_URL (superuser) ويرحّلها،
 * ويفعّل دور afaq_app، ثم يحذفها في stop().
 */
export const startTestPg = async (): Promise<TestPg> => {
  const admin = process.env['TEST_PG_ADMIN_URL'];
  if (!admin) throw new Error('TEST_PG_ADMIN_URL is required for integration tests');
  const name = `afaq_test_${randomBytes(4).toString('hex')}`;
  const root = new pg.Client({ connectionString: admin });
  await root.connect();
  try {
    await root.query('select pg_advisory_lock($1)', [SETUP_LOCK]);
    await root.query(`create database ${name}`);
    const ownerUrl = withDb(admin, name);
    await runner({
      databaseUrl: ownerUrl,
      dir: MIGRATIONS,
      direction: 'up',
      migrationsTable: 'pgmigrations',
      useGlob: false,
      log: () => {},
    } as Parameters<typeof runner>[0]);
    await root.query(`alter role afaq_app with login password '${APP_PASSWORD}'`);
    const appUrl = withDb(admin, name, 'afaq_app', APP_PASSWORD);
    return {
      ownerUrl,
      appUrl,
      stop: async () => {
        const c = new pg.Client({ connectionString: admin });
        await c.connect();
        await c.query(`drop database if exists ${name} with (force)`);
        await c.end();
      },
    };
  } finally {
    await root.query('select pg_advisory_unlock($1)', [SETUP_LOCK]).catch(() => {});
    await root.end();
  }
};
