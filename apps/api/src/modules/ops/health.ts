import { constants } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { sql } from 'kysely';
import type { Db } from '../../db/index.js';
import { pingDb } from '../../db/index.js';
import { withActor } from '../../db/context.js';

/**
 * فحوص الجاهزية (المرحلة 9). الحرج منها (القاعدة، مجلد المستندات) يجعل /health/ready يرد 503،
 * وغير الحرج (طابور الإشعارات، النسخ الاحتياطي) يرد 200 بحالة degraded، وكلاهما يطلق تنبيهاً.
 * Readiness probes: critical ones fail the endpoint (503), the rest only degrade it.
 */
export type CheckState = 'up' | 'down' | 'skipped' | 'degraded';
export type Probe = { name: string; critical: boolean; run: () => Promise<CheckState> };
export type HealthReport = {
  status: 'ok' | 'degraded';
  checks: Record<string, CheckState>;
  /** فشل فحص حرج: الخدمة غير جاهزة */
  critical: boolean;
};

const PROBE_TIMEOUT_MS = 5_000;

const withTimeout = (p: Promise<CheckState>): Promise<CheckState> =>
  Promise.race([
    p.catch((): CheckState => 'down'),
    new Promise<CheckState>((resolve) =>
      setTimeout(() => resolve('down'), PROBE_TIMEOUT_MS).unref(),
    ),
  ]);

export const runProbes = async (probes: Probe[]): Promise<HealthReport> => {
  const states = await Promise.all(probes.map((p) => withTimeout(p.run())));
  const checks: Record<string, CheckState> = {};
  let critical = false;
  let degraded = false;
  probes.forEach((p, i) => {
    const s = states[i]!;
    checks[p.name] = s;
    if (s === 'down' || s === 'degraded') {
      degraded = true;
      if (p.critical && s === 'down') critical = true;
    }
  });
  return { status: degraded ? 'degraded' : 'ok', checks, critical };
};

export const dbProbe = (db: Db): Probe => ({
  name: 'db',
  critical: true,
  run: async () => ((await pingDb(db)) ? 'up' : 'down'),
});

/** مجلد المستندات المشفّرة قابل للكتابة (وحدة التخزين مركّبة) */
export const filesProbe = (dir: string): Probe => ({
  name: 'files',
  critical: true,
  run: async () => {
    await access(dir, constants.W_OK);
    return 'up';
  },
});

/** رسائل عالقة أكثر من 15 دقيقة، أو فشلت نهائياً خلال يوم: البريد أو تيليجرام لا يعمل */
export const outboxProbe = (db: Db): Probe => ({
  name: 'notifications',
  critical: false,
  run: () =>
    withActor(db, { kind: 'system' }, async ({ trx }) => {
      const { rows } = await sql<{ stuck: string; failed: string }>`
        select count(*) filter (where status = 'pending' and created_at < now() - interval '15 minutes') as stuck,
               count(*) filter (where status = 'failed' and created_at > now() - interval '24 hours') as failed
          from notification_outbox`.execute(trx);
      const r = rows[0];
      return Number(r?.stuck ?? 0) > 0 || Number(r?.failed ?? 0) > 0 ? 'degraded' : 'up';
    }),
});

/**
 * استقبال رسائل بوت تيليجرام: degraded إن فشل الاستطلاع أكثر من دقيقتين
 * (webhook أو عملية أخرى بالتوكن نفسه)، فلا يكتمل ربط الحسابات.
 */
export const TELEGRAM_STALE_MS = 2 * 60_000;
export const telegramProbe = (
  state: { lastOkAt: number | null; lastError: string | null },
  startedAt = Date.now(),
  now: () => number = Date.now,
): Probe => ({
  name: 'telegram',
  critical: false,
  run: async () => {
    if (!state.lastError) return 'up';
    return now() - (state.lastOkAt ?? startedAt) > TELEGRAM_STALE_MS ? 'degraded' : 'up';
  },
});

/** حالة النسخ الاحتياطي كما تكتبها حاوية backup في status.json */
export type BackupStatus = {
  backup?: { result: 'ok' | 'fail'; at: string; message?: string };
  lastSuccessAt?: string;
  verify?: { result: 'ok' | 'fail'; at: string; message?: string };
};

export const BACKUP_MAX_AGE_HOURS = 26;

/** يقيّم الحالة: آخر نسخة ناجحة أقدم من 26 ساعة، أو فشل آخر نسخ أو آخر تحقق استعادة */
export const backupState = (status: BackupStatus, now = Date.now()): CheckState => {
  const last = status.lastSuccessAt ? Date.parse(status.lastSuccessAt) : NaN;
  if (!Number.isFinite(last) || now - last > BACKUP_MAX_AGE_HOURS * 3_600_000) return 'degraded';
  if (status.backup?.result === 'fail' || status.verify?.result === 'fail') return 'degraded';
  return 'up';
};

/** بلا ملف (الخدمة غير مفعّلة بعد) = skipped */
export const backupProbe = (statusFile: string | undefined): Probe => ({
  name: 'backup',
  critical: false,
  run: async () => {
    if (!statusFile) return 'skipped';
    let raw: string;
    try {
      raw = await readFile(statusFile, 'utf8');
    } catch {
      return 'skipped';
    }
    try {
      return backupState(JSON.parse(raw) as BackupStatus);
    } catch {
      return 'degraded';
    }
  },
});
