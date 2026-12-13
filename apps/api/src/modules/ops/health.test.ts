import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import {
  backupProbe,
  backupState,
  filesProbe,
  runProbes,
  TELEGRAM_STALE_MS,
  telegramProbe,
  type Probe,
} from './health.js';

const probe = (name: string, critical: boolean, state: Probe['run']): Probe => ({
  name,
  critical,
  run: state,
});

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'afaq-health-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('runProbes', () => {
  it('الحرج المتوقف = critical، وغير الحرج = degraded فقط، والاستثناء = down', async () => {
    const r = await runProbes([
      probe('db', true, async () => 'up'),
      probe('backup', false, async () => 'degraded'),
      probe('notifications', false, async () => {
        throw new Error('boom');
      }),
    ]);
    expect(r).toEqual({
      status: 'degraded',
      critical: false,
      checks: { db: 'up', backup: 'degraded', notifications: 'down' },
    });
    const c = await runProbes([probe('db', true, async () => 'down')]);
    expect(c.critical).toBe(true);
    expect((await runProbes([probe('x', false, async () => 'skipped')])).status).toBe('ok');
  });

  it('/health/ready يرد 503 للحرج و200 لغير الحرج ولا يُخزَّن', async () => {
    const logger = pino({ level: 'silent' });
    const bad = createApp({
      logger,
      health: () => runProbes([probe('db', true, async () => 'down')]),
    });
    const res = await request(bad).get('/health/ready');
    expect(res.status).toBe(503);
    expect(res.headers['cache-control']).toBe('no-store');
    const soft = createApp({
      logger,
      health: () => runProbes([probe('backup', false, async () => 'degraded')]),
    });
    const ok = await request(soft).get('/health/ready');
    expect(ok.status).toBe(200);
    expect(ok.body.data).toEqual({ status: 'degraded', checks: { backup: 'degraded' } });
  });
});

describe('فحص النسخ الاحتياطي', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  it('سليم إن نجحت آخر نسخة خلال 26 ساعة ولم يفشل التحقق', () => {
    expect(
      backupState({ lastSuccessAt: '2026-12-13T02:00:00Z', backup: { result: 'ok', at: '' } }, now),
    ).toBe('up');
    expect(backupState({ lastSuccessAt: '2026-12-12T08:00:00Z' }, now)).toBe('degraded');
    expect(backupState({}, now)).toBe('degraded');
    expect(
      backupState(
        { lastSuccessAt: '2026-12-13T02:00:00Z', verify: { result: 'fail', at: '' } },
        now,
      ),
    ).toBe('degraded');
    expect(
      backupState(
        { lastSuccessAt: '2026-12-12T02:00:00Z', backup: { result: 'fail', at: '' } },
        now,
      ),
    ).toBe('degraded');
  });

  it('بلا ملف = skipped، وملف تالف = degraded', async () => {
    expect(await backupProbe(undefined).run()).toBe('skipped');
    expect(await backupProbe(path.join(dir, 'none.json')).run()).toBe('skipped');
    const f = path.join(dir, 'status.json');
    await writeFile(f, '{bad');
    expect(await backupProbe(f).run()).toBe('degraded');
    await writeFile(f, JSON.stringify({ lastSuccessAt: new Date().toISOString() }));
    expect(await backupProbe(f).run()).toBe('up');
  });

  it('مجلد المستندات: موجود = up، وغيابه يرمي (فيُحسب down)', async () => {
    expect(await filesProbe(dir).run()).toBe('up');
    const r = await runProbes([filesProbe(path.join(dir, 'missing'))]);
    expect(r.checks['files']).toBe('down');
    expect(r.critical).toBe(true);
  });
});

describe('telegramProbe', () => {
  it('up ما دام الاستطلاع يعمل أو فشل لحظياً، وdegraded بعد دقيقتين من الفشل', async () => {
    const state = { lastOkAt: 1_000 as number | null, lastError: null as string | null };
    let now = 1_000;
    const probe = telegramProbe(state, 0, () => now);
    expect(await probe.run()).toBe('up');
    state.lastError = 'webhook is set';
    now = 1_000 + 60_000;
    expect(await probe.run()).toBe('up');
    now = 1_000 + TELEGRAM_STALE_MS + 1;
    expect(await probe.run()).toBe('degraded');
    expect(probe.critical).toBe(false);
  });
});
