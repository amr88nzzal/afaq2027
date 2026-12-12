import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';

/** أنواع الجداول؛ تُضاف مع كل مرحلة (تبدأ فارغة) */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Database {}

export type Db = Kysely<Database>;

export const createDb = (connectionString: string): Db =>
  new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString, max: 10 }) }),
  });

/** فحص اتصال سريع لمسار /health/ready */
export const pingDb = async (db: Db): Promise<boolean> => {
  try {
    await sql`select 1`.execute(db);
    return true;
  } catch {
    return false;
  }
};
