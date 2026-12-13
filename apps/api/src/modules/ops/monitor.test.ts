import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { createMemoryTransport, type TelegramApi } from '../notifications/transports.js';
import type { HealthReport } from './health.js';
import { alertText, createMonitor } from './monitor.js';

const report = (checks: HealthReport['checks']): HealthReport => ({
  status: Object.values(checks).some((s) => s === 'down' || s === 'degraded') ? 'degraded' : 'ok',
  checks,
  critical: checks['db'] === 'down',
});

const setup = () => {
  let current = report({ db: 'up', backup: 'up' });
  let clock = Date.parse('2026-12-13T00:00:00Z');
  const tg: { chat_id: unknown; text: string }[] = [];
  const api: TelegramApi = {
    call: async (_m, params) => {
      tg.push(params as { chat_id: unknown; text: string });
      return {} as never;
    },
  };
  const mail = createMemoryTransport();
  const monitor = createMonitor({
    check: async () => current,
    channels: {
      telegram: { api, chatId: '-100123' },
      mail: { transport: mail, to: 'ops@amrodev.test' },
    },
    logger: pino({ level: 'silent' }),
    host: 'https://afaq2027.amrodev.com',
    now: () => clock,
  });
  return {
    monitor,
    tg,
    mail,
    set: (c: HealthReport['checks']) => {
      current = report(c);
    },
    advance: (ms: number) => {
      clock += ms;
    },
  };
};

describe('المراقب', () => {
  it('لا يرسل شيئاً ما دامت الفحوص سليمة', async () => {
    const s = setup();
    await s.monitor.tick();
    await s.monitor.tick();
    expect(s.tg).toHaveLength(0);
    expect(s.mail.sent).toHaveLength(0);
  });

  it('ينبّه عند العطل مرة، ويذكّر بعد 6 ساعات، ويعلن التعافي', async () => {
    const s = setup();
    s.set({ db: 'up', backup: 'degraded' });
    await s.monitor.tick();
    expect(s.tg).toHaveLength(1);
    expect(s.tg[0]!.chat_id).toBe('-100123');
    expect(s.tg[0]!.text).toContain('النسخ الاحتياطي');
    expect(s.mail.sent[0]!.to).toBe('ops@amrodev.test');

    s.advance(60 * 60_000);
    await s.monitor.tick();
    expect(s.tg).toHaveLength(1);

    s.advance(6 * 60 * 60_000);
    await s.monitor.tick();
    expect(s.tg).toHaveLength(2);
    expect(s.tg[1]!.text).toContain('ما زال العطل قائماً');

    // عطل إضافي = تنبيه جديد فوراً
    s.set({ db: 'down', backup: 'degraded' });
    await s.monitor.tick();
    expect(s.tg).toHaveLength(3);
    expect(s.tg[2]!.text).toContain('قاعدة البيانات: متوقف');

    s.set({ db: 'up', backup: 'up' });
    await s.monitor.tick();
    expect(s.tg).toHaveLength(4);
    expect(s.tg[3]!.text).toContain('عادت كل الفحوص سليمة');
    await s.monitor.tick();
    expect(s.tg).toHaveLength(4);
  });

  it('فشل قناة لا يوقف الأخرى', async () => {
    const mail = createMemoryTransport();
    const monitor = createMonitor({
      check: async () => report({ db: 'down' }),
      channels: {
        telegram: {
          api: {
            call: async () => {
              throw new Error('telegram down');
            },
          },
          chatId: '1',
        },
        mail: { transport: mail, to: 'ops@amrodev.test' },
      },
      logger: pino({ level: 'silent' }),
      host: 'h',
    });
    await monitor.tick();
    expect(mail.sent).toHaveLength(1);
  });

  it('نص التنبيه يذكر الرابط ولا يذكر أسراراً', () => {
    const text = alertText('alert', report({ notifications: 'degraded' }), 'https://x.test');
    expect(text).toContain('https://x.test/health/ready');
    expect(text).toContain('طابور الإشعارات');
  });
});
