import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import type { Db } from '../../db/index.js';
import {
  checkTelegramSetup,
  explainTelegramError,
  parseLinkCode,
  startTelegramPoller,
} from './telegram.js';
import { TelegramError, type TelegramApi } from './transports.js';

const fakeApi = (
  handlers: Record<string, (params: Record<string, unknown>) => unknown>,
): TelegramApi & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    call: async <T>(method: string, params: Record<string, unknown> = {}) => {
      calls.push(method);
      const h = handlers[method];
      if (!h) throw new Error(`unexpected ${method}`);
      return h(params) as T;
    },
  };
};

const silent = () => {
  const lines: string[] = [];
  const logger = pino({ level: 'info' }, { write: (l: string) => void lines.push(l) });
  return { logger, lines };
};

describe('parseLinkCode', () => {
  it('يقبل /start CODE والرمز وحده، ويرفض النص العادي', () => {
    expect(parseLinkCode('/start FD8NS2UNJM')).toBe('FD8NS2UNJM');
    expect(parseLinkCode('/start@afaq_bot fd8ns2unjm ')).toBe('FD8NS2UNJM');
    expect(parseLinkCode(' FD8NS2UNJM ')).toBe('FD8NS2UNJM');
    expect(parseLinkCode('/start')).toBeNull();
    expect(parseLinkCode('hello')).toBeNull();
    expect(parseLinkCode('مرحبا')).toBeNull();
  });
});

describe('explainTelegramError', () => {
  it('يميز webhook والاستطلاع المزدوج والتوكن الخاطئ', () => {
    expect(
      explainTelegramError(
        "Telegram getUpdates: Conflict: can't use getUpdates method while webhook is active",
        409,
      ),
    ).toMatch(/webhook is set/);
    expect(
      explainTelegramError('Telegram getUpdates: Conflict: terminated by other getUpdates', 409),
    ).toMatch(/another process is polling/);
    expect(explainTelegramError('Telegram getMe: Unauthorized', 401)).toMatch(/invalid/);
  });
});

describe('checkTelegramSetup', () => {
  it('يكشف اسم بوت لا يطابق التوكن وwebhook مضبوطاً', async () => {
    const api = fakeApi({
      getMe: () => ({ username: 'Old_Project_Bot' }),
      getWebhookInfo: () => ({ url: 'https://old.example.com/hook/secret' }),
    });
    const r = await checkTelegramSetup(api, 'afaq_global_bot');
    expect(r.problems).toHaveLength(2);
    expect(r.problems[0]).toContain('@Old_Project_Bot');
    // لا يُطبع مسار الـ webhook (قد يحمل سراً)، المضيف فقط
    expect(r.problems[1]).toContain('old.example.com');
    expect(r.problems[1]).not.toContain('secret');
  });

  it('سليم: الاسم مطابق (دون حساسية الأحرف) ولا webhook', async () => {
    const api = fakeApi({
      getMe: () => ({ username: 'Afaq_Global_Bot' }),
      getWebhookInfo: () => ({ url: '' }),
    });
    expect((await checkTelegramSetup(api, '@afaq_global_bot'.slice(1))).problems).toEqual([]);
  });
});

describe('startTelegramPoller', () => {
  it('يسجل تعارض webhook مرة واحدة بوضوح ويكشفه في الحالة', async () => {
    let polls = 0;
    const api = fakeApi({
      getMe: () => ({ username: 'afaq_global_bot' }),
      getWebhookInfo: () => ({ url: 'https://old.example.com/hook' }),
      getUpdates: () => {
        polls += 1;
        throw new TelegramError(
          "Telegram getUpdates: Conflict: can't use getUpdates method while webhook is active",
          409,
        );
      },
    });
    const { logger, lines } = silent();
    const poller = startTelegramPoller({} as Db, api, logger, {
      botUsername: 'afaq_global_bot',
      retryMs: 1,
    });
    await new Promise((r) => setTimeout(r, 30));
    poller.stop();
    await poller.done;
    expect(polls).toBeGreaterThan(1);
    expect(poller.state.lastError).toMatch(/webhook is set/);
    expect(poller.state.lastOkAt).toBeNull();
    const errors = lines.filter((l) => l.includes('telegram polling'));
    expect(errors).toHaveLength(1);
    expect(lines.some((l) => l.includes('a webhook is set (old.example.com)'))).toBe(true);
  });

  it('يسجل الاستطلاع الناجح', async () => {
    // الاستطلاع الطويل الحقيقي ينتظر؛ هنا تأخير صغير كي لا تحتكر الحلقة المعالج
    const api = fakeApi({ getUpdates: () => new Promise((r) => setTimeout(() => r([]), 1)) });
    const poller = startTelegramPoller({} as Db, api, silent().logger, { retryMs: 1 });
    await new Promise((r) => setTimeout(r, 10));
    poller.stop();
    await poller.done;
    expect(poller.state.lastOkAt).not.toBeNull();
    expect(poller.state.lastError).toBeNull();
  });
});
