import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../db/index.js';
import { startTestPg, type TestPg } from '../../test/pg.js';
import { hashPassword } from '../identity/password.js';
import { dbProbe, outboxProbe, runProbes } from './health.js';

let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let userId: string;

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
  appDb = createDb(pgEnv.appUrl, 3);
  userId = (
    await owner
      .insertInto('users')
      .values({
        kind: 'student',
        email: 'ops@afaq.test',
        fullName: 'ops',
        phone: null,
        passwordHash: await hashPassword('Strong-Pass-2027!'),
      })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;
});
afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
});

describe('فحوص الجاهزية على قاعدة حقيقية بدور التطبيق', () => {
  it('القاعدة up، والطابور up بلا رسائل عالقة', async () => {
    const r = await runProbes([dbProbe(appDb), outboxProbe(appDb)]);
    expect(r).toEqual({ status: 'ok', critical: false, checks: { db: 'up', notifications: 'up' } });
  });

  it('رسالة معلّقة منذ 20 دقيقة = الطابور degraded (البريد لا يعمل)', async () => {
    await owner
      .insertInto('notificationOutbox')
      .values({
        userId,
        toEmail: null,
        toLocale: null,
        channel: 'email',
        template: 'password_changed',
        payload: '{}',
        lastError: null,
        sentAt: null,
      })
      .execute();
    await sql`update notification_outbox set created_at = now() - interval '20 minutes'`.execute(
      owner,
    );
    expect(await outboxProbe(appDb).run()).toBe('degraded');
    await owner.updateTable('notificationOutbox').set({ status: 'sent' }).execute();
    expect(await outboxProbe(appDb).run()).toBe('up');
  });

  it('رسالة فشلت نهائياً اليوم = degraded', async () => {
    await owner.updateTable('notificationOutbox').set({ status: 'failed' }).execute();
    expect(await outboxProbe(appDb).run()).toBe('degraded');
  });
});
