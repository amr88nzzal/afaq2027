import { pino } from 'pino';
import request from 'supertest';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { createDb, type Db } from '../../db/index.js';
import { withActor } from '../../db/context.js';
import { startTestPg, type TestPg } from '../../test/pg.js';
import { hashPassword } from '../identity/password.js';
import { processOutboxBatch } from '../notifications/outbox.js';
import { createMemoryTransport } from '../notifications/transports.js';
import { issueFormToken } from './inquiries.js';
import { enqueueMeetingReminders } from './meetings.js';

const PASSWORD = 'Strong-Pass-2027!';
const SECRET = 'x'.repeat(40);
const PUBLIC_URL = 'https://afaq.test';
const HOUR = 3_600_000;

let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;
const mail = createMemoryTransport();
const logger = pino({ level: 'silent' });
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};

const as = (who: string) => ({ authorization: `Bearer ${tokens[who]}` });
/** رمز نموذج فُتح قبل 5 ثوانٍ */
const formToken = () => issueFormToken(SECRET, Date.now() - 5_000);

const flush = async () => {
  const before = mail.sent.length;
  await owner
    .updateTable('notificationOutbox')
    .set({ nextAttemptAt: new Date(0) })
    .where('status', '=', 'pending')
    .execute();
  while ((await processOutboxBatch({ db: appDb, logger, mail, publicUrl: PUBLIC_URL })) > 0) {
    /* حتى يفرغ */
  }
  return mail.sent.slice(before);
};

const createUser = async (kind: 'staff' | 'student', key: string, roleKey?: string) => {
  const user = await owner
    .insertInto('users')
    .values({
      kind,
      email: `${key}@afaq.test`,
      fullName: key,
      phone: null,
      passwordHash: await hashPassword(PASSWORD),
      emailVerifiedAt: new Date(),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  if (roleKey) {
    const role = await owner
      .selectFrom('roles')
      .select('id')
      .where('key', '=', roleKey)
      .executeTakeFirstOrThrow();
    await owner.insertInto('userRoles').values({ userId: user.id, roleId: role.id }).execute();
  }
  const res = await request(app)
    .post(`/api/v1/auth/${kind}/login`)
    .send({ email: `${key}@afaq.test`, password: PASSWORD });
  expect(res.status).toBe(200);
  tokens[key] = res.body.data.accessToken;
  ids[key] = user.id;
};

/**
 * أول وقت في الشبكة (كل 30 دقيقة بتوقيت UTC) بعد n ساعة، بين 01:00 و20:30
 * كي تبقى الساعتان التاليتان داخل أوقات المستشار (00:00-23:30)
 */
const slotAfter = (hours: number): string => {
  const d = new Date(Date.now() + hours * HOUR);
  d.setUTCMinutes(d.getUTCMinutes() < 30 ? 30 : 60, 0, 0);
  while (d.getUTCHours() < 1 || d.getUTCHours() > 20) d.setTime(d.getTime() + HOUR);
  return d.toISOString();
};

const visitor = (over: Record<string, unknown> = {}) => ({
  fullName: 'زائر تجريبي',
  email: 'visitor@example.test',
  phone: '+966511111111',
  destination: 'GB',
  studyLevel: 'master',
  message: 'أرغب في دراسة الماجستير',
  timezone: 'Asia/Riyadh',
  locale: 'ar',
  acceptPrivacy: true,
  formToken: formToken(),
  ...over,
});

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
  appDb = createDb(pgEnv.appUrl, 5);
  app = createApp({
    logger,
    identity: {
      db: appDb,
      cookieSecure: false,
      settings: { jwtSecret: SECRET, accessTtlSeconds: 300, refreshTtlDays: 7 },
      loginRateLimit: { windowMs: 60_000, max: 10_000 },
      publicRateLimit: { windowMs: 60_000, max: 10_000 },
    },
  });
  await createUser('staff', 'counselor', 'counselor');
  await createUser('staff', 'counselor2', 'counselor');
  await createUser('staff', 'viewer', 'viewer');
  await createUser('staff', 'editor', 'editor');
  await createUser('student', 'sara');
  await createUser('student', 'omar');
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
});

describe('النموذج العام', () => {
  it('يشترط رمز النموذج: الإرسال الفوري أو المزوّر مرفوض', async () => {
    const instant = await request(app)
      .post('/api/v1/public/inquiries')
      .send(visitor({ formToken: issueFormToken(SECRET) }));
    expect(instant.status).toBe(400);
    expect(instant.body.error.code).toBe('INVALID_FORM');
    const forged = await request(app)
      .post('/api/v1/public/inquiries')
      .send(visitor({ formToken: `${Date.now() - 5000}.abc` }));
    expect(forged.status).toBe(400);
    const fresh = await request(app).get('/api/v1/public/inquiries/form-token');
    expect(fresh.body.data.token).toMatch(/^\d+\.[A-Za-z0-9_-]+$/);
  });

  it('حقل الفخ: نجاح شكلي بلا حفظ', async () => {
    const res = await request(app)
      .post('/api/v1/public/inquiries')
      .send(visitor({ website: 'http://spam.test', email: 'bot@example.test' }));
    expect(res.status).toBe(201);
    const n = await owner
      .selectFrom('inquiries')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('email', '=', 'bot@example.test')
      .executeTakeFirstOrThrow();
    expect(Number(n.n)).toBe(0);
  });

  it('يشترط الموافقة على الخصوصية', async () => {
    const res = await request(app)
      .post('/api/v1/public/inquiries')
      .send(visitor({ acceptPrivacy: false }));
    expect(res.status).toBe(400);
  });

  it('ينشئ استفساراً: بريد تأكيد للزائر بلا اسمه، وإشعار لمديري الاستفسارات', async () => {
    const res = await request(app).post('/api/v1/public/inquiries').send(visitor());
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ received: true, meeting: null });
    const sent = await flush();
    const toVisitor = sent.find((m) => m.to === 'visitor@example.test');
    expect(toVisitor?.subject).toMatch(/^استلمنا استفسارك INQ-\d{4}-\d{5}$/);
    // الاسم مدخل عام: لا يظهر في البريد كي لا يُستغل النموذج لإرسال نص إلى بريد آخر
    expect(toVisitor?.text).not.toContain('زائر تجريبي');
    expect(sent.filter((m) => m.subject.startsWith('استفسار جديد من زائر تجريبي'))).toHaveLength(2);
    expect(sent.some((m) => m.to === 'viewer@afaq.test')).toBe(false);
  });

  it('البريد نفسه باستفسار مفتوح: تُلحق الرسالة ملاحظةً بدل التكرار، ثم حد يومي', async () => {
    const again = await request(app)
      .post('/api/v1/public/inquiries')
      .send(visitor({ message: 'سؤال إضافي عن المنح' }));
    expect(again.status).toBe(201);
    const rows = await owner
      .selectFrom('inquiries')
      .select(['id'])
      .where('email', '=', 'visitor@example.test')
      .execute();
    expect(rows).toHaveLength(1);
    ids['inquiry'] = rows[0]!.id;
    const notes = await owner
      .selectFrom('inquiryNotes')
      .select(['body', 'authorId'])
      .where('inquiryId', '=', ids['inquiry']!)
      .execute();
    expect(notes).toEqual([{ body: 'سؤال إضافي عن المنح', authorId: null }]);
    // لا بريد تأكيد ثانٍ للزائر
    expect((await flush()).some((m) => m.to === 'visitor@example.test')).toBe(false);
    const third = await request(app)
      .post('/api/v1/public/inquiries')
      .send(visitor({ message: 'سؤال ثالث' }));
    expect(third.status).toBe(201);
    const fourth = await request(app).post('/api/v1/public/inquiries').send(visitor());
    expect(fourth.status).toBe(429);
  });
});

describe('أوقات المستشارين والحجز', () => {
  it('المستشار يضبط أوقاته؛ التداخل والمنطقة غير الصالحة مرفوضان', async () => {
    const overlap = await request(app)
      .put('/api/v1/admin/meetings/availability')
      .set(as('counselor'))
      .send({
        timezone: 'UTC',
        rules: [
          { weekday: 1, startTime: '09:00', endTime: '12:00' },
          { weekday: 1, startTime: '11:00', endTime: '13:00' },
        ],
      });
    expect(overlap.status).toBe(422);
    const badZone = await request(app)
      .put('/api/v1/admin/meetings/availability')
      .set(as('counselor'))
      .send({ timezone: 'Mars/Base', rules: [] });
    expect(badZone.status).toBe(400);
    // كل الأيام من 00:00 إلى 23:30 بتوقيت UTC: شبكة كاملة للاختبار
    const all = Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      startTime: '00:00',
      endTime: '23:30',
    }));
    const ok = await request(app)
      .put('/api/v1/admin/meetings/availability')
      .set(as('counselor'))
      .send({ timezone: 'UTC', rules: all });
    expect(ok.status).toBe(200);
    expect(ok.body.data.rules).toHaveLength(7);
    const other = await request(app)
      .put('/api/v1/admin/meetings/availability')
      .set(as('counselor'))
      .send({ counselorId: ids['counselor2'], timezone: 'UTC', rules: all });
    expect(other.status).toBe(403);
  });

  it('الأوقات العامة بعد المهلة الدنيا فقط وبلا أسماء', async () => {
    const res = await request(app).get('/api/v1/public/consultations/slots?days=3');
    expect(res.status).toBe(200);
    const slots = res.body.data as { startsAt: string; endsAt: string }[];
    expect(slots.length).toBeGreaterThan(50);
    expect(Object.keys(slots[0]!)).toEqual(['startsAt', 'endsAt']);
    expect(new Date(slots[0]!.startsAt).getTime()).toBeGreaterThanOrEqual(
      Date.now() + 12 * HOUR - 60_000,
    );
  });

  it('الزائر يحجز: اجتماع مسند، بريد بملف ics، والوقت يختفي، والتكرار مرفوض', async () => {
    const slot = slotAfter(30);
    const res = await request(app)
      .post('/api/v1/public/inquiries')
      .send(visitor({ email: 'booker@example.test', fullName: 'خالد', slot, locale: 'en' }));
    expect(res.status).toBe(201);
    expect(res.body.data.meeting.startsAt).toBe(slot);
    const sent = await flush();
    const toVisitor = sent.find((m) => m.to === 'booker@example.test');
    expect(toVisitor?.subject).toContain('consultation confirmed');
    expect(toVisitor?.text).toContain('Asia/Riyadh');
    const ics = toVisitor?.attachments?.[0];
    expect(ics?.contentType).toContain('text/calendar');
    expect(ics?.content).toContain('SEQUENCE:0');
    expect(ics?.content).toContain('STATUS:CONFIRMED');
    expect(sent.some((m) => m.to === 'counselor@afaq.test' && m.text.includes('خالد'))).toBe(true);

    const inquiry = await owner
      .selectFrom('inquiries')
      .select(['id', 'assignedTo', 'source'])
      .where('email', '=', 'booker@example.test')
      .executeTakeFirstOrThrow();
    expect(inquiry).toMatchObject({ assignedTo: ids['counselor'], source: 'booking' });
    ids['bookerInquiry'] = inquiry.id;

    const slots = await request(app).get(
      `/api/v1/public/consultations/slots?from=${encodeURIComponent(slot)}&days=1`,
    );
    expect(slots.body.data.map((s: { startsAt: string }) => s.startsAt)).not.toContain(slot);
    const dup = await request(app)
      .post('/api/v1/public/inquiries')
      .send(visitor({ email: 'late@example.test', slot }));
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('SLOT_TAKEN');
    // فشل الحجز يُرجع المعاملة كلها: لا استفسار يتيم
    const orphan = await owner
      .selectFrom('inquiries')
      .select('id')
      .where('email', '=', 'late@example.test')
      .executeTakeFirst();
    expect(orphan).toBeUndefined();
  });

  it('وقت قبل المهلة الدنيا أو خارج الشبكة مرفوض', async () => {
    const soon = await request(app)
      .post('/api/v1/public/inquiries')
      .send(visitor({ email: 'soon@example.test', slot: slotAfter(2) }));
    expect(soon.status).toBe(409);
    const odd = new Date(slotAfter(40));
    odd.setUTCMinutes(odd.getUTCMinutes() + 7);
    const offGrid = await request(app)
      .post('/api/v1/public/inquiries')
      .send(visitor({ email: 'odd@example.test', slot: odd.toISOString() }));
    expect(offGrid.status).toBe(409);
  });

  it('الإجازة تحجب الأوقات', async () => {
    const start = slotAfter(60);
    const end = new Date(new Date(start).getTime() + 2 * HOUR).toISOString();
    const off = await request(app)
      .post('/api/v1/admin/meetings/time-off')
      .set(as('counselor'))
      .send({ startsAt: start, endsAt: end, note: 'إجازة' });
    expect(off.status).toBe(201);
    const slots = await request(app).get(
      `/api/v1/public/consultations/slots?from=${encodeURIComponent(start)}&days=1`,
    );
    const starts = slots.body.data.map((s: { startsAt: string }) => s.startsAt);
    expect(starts).not.toContain(start);
    expect(starts).toContain(end);
    expect(
      (
        await request(app)
          .delete(`/api/v1/admin/meetings/time-off/${off.body.data.id}`)
          .set(as('counselor'))
      ).status,
    ).toBe(204);
  });
});

describe('إدارة الاستفسارات', () => {
  it('القائمة بأعداد الحالات والبحث؛ المشاهد يقرأ ولا يعدّل؛ المحرر ممنوع', async () => {
    const list = await request(app).get('/api/v1/admin/inquiries').set(as('viewer'));
    expect(list.status).toBe(200);
    expect(list.body.meta.counts.new).toBe(2);
    const search = await request(app)
      .get('/api/v1/admin/inquiries?search=booker')
      .set(as('counselor'));
    expect(search.body.data).toHaveLength(1);
    expect(search.body.data[0].nextMeetingAt).not.toBeNull();
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/inquiries/${ids['inquiry']}`)
          .set(as('viewer'))
          .send({ status: 'contacted' })
      ).status,
    ).toBe(403);
    expect((await request(app).get('/api/v1/admin/inquiries').set(as('editor'))).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/inquiries')).status).toBe(401);
  });

  it('الحالة والإسناد والملاحظات؛ الإغلاق يشترط سبباً', async () => {
    const url = `/api/v1/admin/inquiries/${ids['inquiry']}`;
    expect(
      (await request(app).patch(url).set(as('counselor')).send({ status: 'closed' })).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(url)
          .set(as('counselor'))
          .send({ status: 'contacted', assignedTo: ids['counselor2'] })
      ).status,
    ).toBe(204);
    const sent = await flush();
    expect(sent.some((m) => m.to === 'counselor2@afaq.test')).toBe(true);
    expect(
      (await request(app).post(`${url}/notes`).set(as('counselor')).send({ body: 'اتصلت به' }))
        .status,
    ).toBe(204);
    const detail = await request(app).get(url).set(as('viewer'));
    expect(detail.body.data).toMatchObject({
      status: 'contacted',
      assignedName: 'counselor2',
      message: 'أرغب في دراسة الماجستير',
    });
    expect(detail.body.data.notes.map((n: { body: string }) => n.body)).toEqual([
      'سؤال إضافي عن المنح',
      'سؤال ثالث',
      'اتصلت به',
    ]);
  });

  it('التحويل إلى طالب: دعوة بالبريد، والاجتماعات تنتقل إلى بوابته', async () => {
    const url = `/api/v1/admin/inquiries/${ids['bookerInquiry']}`;
    const res = await request(app).post(`${url}/convert`).set(as('counselor'));
    expect(res.status).toBe(200);
    expect(res.body.data.invited).toBe(true);
    const sent = await flush();
    expect(sent.find((m) => m.to === 'booker@example.test')?.text).toContain('/invite#token=');
    const meeting = await owner
      .selectFrom('meetings')
      .select('studentId')
      .where('inquiryId', '=', ids['bookerInquiry']!)
      .executeTakeFirstOrThrow();
    expect(meeting.studentId).toBe(res.body.data.studentId);
    const again = await request(app).post(`${url}/convert`).set(as('counselor'));
    expect(again.status).toBe(409);
    expect(
      (await request(app).patch(url).set(as('counselor')).send({ status: 'new' })).status,
    ).toBe(409);
  });

  it('التحويل يربط حساب طالب قائماً بالبريد نفسه بلا دعوة', async () => {
    const created = await request(app)
      .post('/api/v1/admin/inquiries')
      .set(as('counselor'))
      .send({ fullName: 'سارة', email: 'sara@afaq.test', locale: 'ar' });
    expect(created.status).toBe(201);
    const detail = await request(app)
      .get(`/api/v1/admin/inquiries/${created.body.data.id}`)
      .set(as('counselor'));
    expect(detail.body.data).toMatchObject({
      existingStudentId: ids['sara'],
      source: 'staff',
      assignedTo: ids['counselor'],
    });
    const res = await request(app)
      .post(`/api/v1/admin/inquiries/${created.body.data.id}/convert`)
      .set(as('counselor'));
    expect(res.body.data).toEqual({ studentId: ids['sara'], invited: false });
  });
});

describe('بوابة الطالب', () => {
  it('الطالب يحجز ويرى اجتماعه ويلغيه؛ والمستشار يُشعَر', async () => {
    const slot = slotAfter(50);
    const res = await request(app)
      .post('/api/v1/portal/meetings')
      .set(as('omar'))
      .send({ startsAt: slot, topic: 'اختيار الجامعة', timezone: 'Europe/London' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ bookedBy: 'student', counselorName: 'counselor' });
    ids['omarMeeting'] = res.body.data.id;
    const sent = await flush();
    expect(sent.find((m) => m.to === 'omar@afaq.test')?.text).toContain('Europe/London');
    // منطقة المستشار من لقطة الحجز (UTC) دون قراءة جداول الموظفين
    expect(sent.find((m) => m.to === 'counselor@afaq.test')?.text).toContain('(UTC)');

    const mine = await request(app).get('/api/v1/portal/meetings').set(as('omar'));
    expect(mine.body.data.map((m: { id: string }) => m.id)).toContain(ids['omarMeeting']);
    const ics = await request(app)
      .get(`/api/v1/portal/meetings/${ids['omarMeeting']}/ics`)
      .set(as('omar'));
    expect(ics.headers['content-type']).toContain('text/calendar');
    expect(ics.text).toContain(`UID:${ids['omarMeeting']}@afaq`);
  });

  it('عزل: طالب آخر لا يرى الاجتماع ولا يلغيه، والموظف لا يدخل البوابة', async () => {
    const url = `/api/v1/portal/meetings/${ids['omarMeeting']}`;
    const list = await request(app).get('/api/v1/portal/meetings').set(as('sara'));
    expect(list.body.data.map((m: { id: string }) => m.id)).not.toContain(ids['omarMeeting']);
    expect((await request(app).post(`${url}/cancel`).set(as('sara')).send({})).status).toBe(404);
    expect((await request(app).get(`${url}/ics`).set(as('sara'))).status).toBe(404);
    expect((await request(app).get('/api/v1/portal/meetings').set(as('counselor'))).status).toBe(
      403,
    );
  });

  it('حارس القاعدة: الطالب لا يغيّر وقت اجتماعه ولو تجاوز الخادم', async () => {
    await expect(
      withActor(appDb, { kind: 'student', userId: ids['omar'] }, ({ trx }) =>
        trx
          .updateTable('meetings')
          .set({ startsAt: new Date(Date.now() + 100 * HOUR) })
          .where('id', '=', ids['omarMeeting']!)
          .execute(),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    // ولا يحجز باسم غيره
    await expect(
      withActor(appDb, { kind: 'student', userId: ids['omar'] }, ({ trx }) =>
        trx
          .insertInto('meetings')
          .values({
            counselorId: ids['counselor']!,
            counselorName: 'x',
            studentId: ids['sara']!,
            startsAt: new Date(Date.now() + 200 * HOUR),
            endsAt: new Date(Date.now() + 201 * HOUR),
            bookedBy: 'student',
          })
          .execute(),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('الإلغاء يرسل ics ملغى بتسلسل أعلى', async () => {
    const res = await request(app)
      .post(`/api/v1/portal/meetings/${ids['omarMeeting']}/cancel`)
      .set(as('omar'))
      .send({ reason: 'تعارض مع موعد آخر' });
    expect(res.status).toBe(204);
    const sent = await flush();
    const ics = sent.find((m) => m.to === 'counselor@afaq.test')?.attachments?.[0]?.content;
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).toContain('SEQUENCE:1');
    const again = await request(app)
      .post(`/api/v1/portal/meetings/${ids['omarMeeting']}/cancel`)
      .set(as('omar'))
      .send({});
    expect(again.status).toBe(409);
  });
});

describe('الاجتماعات في الإدارة', () => {
  it('جدولة يدوية برابط؛ التداخل مرفوض؛ التعديل يرفع التسلسل ويُشعر', async () => {
    const startsAt = new Date(Date.now() + 5 * 24 * HOUR).toISOString();
    const res = await request(app).post('/api/v1/admin/meetings').set(as('counselor')).send({
      counselorId: ids['counselor2'],
      studentId: ids['sara'],
      startsAt,
      durationMinutes: 45,
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      topic: 'مراجعة الملف',
    });
    expect(res.status).toBe(201);
    ids['meeting'] = res.body.data.id;
    let sent = await flush();
    expect(sent.find((m) => m.to === 'sara@afaq.test')?.text).toContain(
      'https://meet.google.com/abc-defg-hij',
    );
    // المستشار المسند غير الفاعل يُشعَر
    expect(sent.some((m) => m.to === 'counselor2@afaq.test')).toBe(true);

    const busy = await request(app)
      .post('/api/v1/admin/meetings')
      .set(as('counselor'))
      .send({
        counselorId: ids['counselor2'],
        studentId: ids['omar'],
        startsAt: new Date(new Date(startsAt).getTime() + 30 * 60_000).toISOString(),
        durationMinutes: 30,
      });
    expect(busy.status).toBe(409);
    expect(busy.body.error.code).toBe('COUNSELOR_BUSY');

    const http = await request(app)
      .patch(`/api/v1/admin/meetings/${ids['meeting']}`)
      .set(as('counselor'))
      .send({ meetingUrl: 'http://insecure.test' });
    expect(http.status).toBe(400);

    const moved = await request(app)
      .patch(`/api/v1/admin/meetings/${ids['meeting']}`)
      .set(as('counselor2'))
      .send({ startsAt: new Date(new Date(startsAt).getTime() + HOUR).toISOString() });
    expect(moved.status).toBe(200);
    sent = await flush();
    const toSara = sent.find((m) => m.to === 'sara@afaq.test');
    expect(toSara?.subject).toContain('تعديل موعد');
    expect(toSara?.attachments?.[0]?.content).toContain('SEQUENCE:1');
    // المستشار نفسه هو الفاعل: لا إشعار له
    expect(sent.some((m) => m.to === 'counselor2@afaq.test')).toBe(false);
  });

  it('القائمة والتصفية؛ المشاهد ممنوع من الاجتماعات', async () => {
    const mine = await request(app)
      .get('/api/v1/admin/meetings?counselor=me')
      .set(as('counselor2'));
    expect(mine.body.data.map((m: { id: string }) => m.id)).toEqual([ids['meeting']]);
    const forSara = await request(app)
      .get(`/api/v1/admin/meetings?studentId=${ids['sara']}`)
      .set(as('counselor'));
    expect(forSara.body.meta.total).toBe(1);
    const past = await request(app).get('/api/v1/admin/meetings?scope=past').set(as('counselor'));
    expect(past.body.data.some((m: { status: string }) => m.status === 'cancelled')).toBe(true);
    expect((await request(app).get('/api/v1/admin/meetings').set(as('viewer'))).status).toBe(403);
    const counselors = await request(app)
      .get('/api/v1/admin/meetings/counselors')
      .set(as('counselor'));
    expect(counselors.body.data.map((c: { fullName: string }) => c.fullName)).toEqual([
      'counselor',
      'counselor2',
    ]);
  });

  it('النتيجة بعد البداية فقط، والإلغاء يُشعر الطالب', async () => {
    const url = `/api/v1/admin/meetings/${ids['meeting']}`;
    const early = await request(app)
      .post(`${url}/outcome`)
      .set(as('counselor'))
      .send({ status: 'completed' });
    expect(early.status).toBe(409);
    expect(
      (await request(app).post(`${url}/cancel`).set(as('counselor')).send({ reason: 'سفر' }))
        .status,
    ).toBe(204);
    const sent = await flush();
    expect(sent.find((m) => m.to === 'sara@afaq.test')?.text).toContain('سفر');
  });
});

describe('التذكيرات', () => {
  it('تذكير قبل ساعة للطرفين مرة واحدة فقط', async () => {
    const startsAt = new Date(Date.now() + 50 * 60_000);
    const { id } = await owner
      .insertInto('meetings')
      .values({
        counselorId: ids['counselor']!,
        counselorName: 'counselor',
        counselorTimezone: 'UTC',
        studentId: ids['sara']!,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
        bookedBy: 'staff',
        meetingUrl: 'https://zoom.us/j/123',
        createdAt: new Date(Date.now() - 3 * 24 * HOUR),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    expect(await enqueueMeetingReminders(appDb)).toBe(1);
    expect(await enqueueMeetingReminders(appDb)).toBe(0);
    const sent = await flush();
    const reminders = sent.filter((m) => m.subject.startsWith('تذكير'));
    expect(reminders.map((m) => m.to).sort()).toEqual(['counselor@afaq.test', 'sara@afaq.test']);
    expect(reminders[0]?.attachments).toBeUndefined();
    const row = await owner
      .selectFrom('meetings')
      .select(['reminderDayAt', 'reminderHourAt'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    expect(row.reminderHourAt).not.toBeNull();
    expect(row.reminderDayAt).not.toBeNull();
  });

  it('لا تذكير لاجتماع حُجز قبل وقت قصير', async () => {
    await owner
      .insertInto('meetings')
      .values({
        counselorId: ids['counselor2']!,
        counselorName: 'counselor2',
        studentId: ids['omar']!,
        startsAt: new Date(Date.now() + 40 * 60_000),
        endsAt: new Date(Date.now() + 70 * 60_000),
        bookedBy: 'staff',
      })
      .execute();
    expect(await enqueueMeetingReminders(appDb)).toBe(0);
  });
});

describe('الطابور لغير المستخدمين', () => {
  it('صف بلا مستخدم يشترط بريداً وقناة بريد', async () => {
    await expect(
      withActor(owner, { kind: 'system' }, ({ trx }) =>
        sql`insert into notification_outbox (user_id, channel, template) values (null, 'telegram', 'inquiry_received')`.execute(
          trx,
        ),
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
