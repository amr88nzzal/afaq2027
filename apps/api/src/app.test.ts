import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';

const logger = pino({ level: 'silent' });

describe('createApp', () => {
  it('/health/live يعيد ok مع requestId', async () => {
    const res = await request(createApp({ logger })).get('/health/live');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: 'ok' } });
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('/health/ready يعرض القاعدة skipped عند غيابها', async () => {
    const res = await request(createApp({ logger })).get('/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ status: 'ok', checks: { db: 'skipped' } });
  });

  it('/health/ready يعيد 503 عند تعطل القاعدة', async () => {
    const res = await request(createApp({ logger, checkDb: async () => false })).get(
      '/health/ready',
    );
    expect(res.status).toBe(503);
    expect(res.body.data.checks.db).toBe('down');
  });

  it('المسار غير الموجود يعيد خطأ موحّداً', async () => {
    const res = await request(createApp({ logger })).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('JSON غير صالح يعيد 400', async () => {
    const res = await request(createApp({ logger }))
      .post('/api/v1/x')
      .set('content-type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});
