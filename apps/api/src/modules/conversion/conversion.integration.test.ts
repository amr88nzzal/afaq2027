import { pino } from 'pino';
import request from 'supertest';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { createDb, type Db } from '../../db/index.js';
import { startTestPg, type TestPg } from '../../test/pg.js';
import { hashPassword } from '../identity/password.js';
import { processOutboxBatch } from '../notifications/outbox.js';
import { createMemoryTransport } from '../notifications/transports.js';
import { enqueueFollowUps, makeUnsubscribeToken } from './followups.js';

const PASSWORD = 'Strong-Pass-2027!';
const SECRET = 'x'.repeat(40);
let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;

const uni = async (slug: string, country: string, cityEn: string, worldRanking: number | null) =>
  (
    await owner
      .insertInto('universities')
      .values({
        countryCode: country,
        slug,
        nameAr: slug,
        nameEn: slug,
        cityEn,
        worldRanking,
        isPublished: true,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;

const program = async (
  universityId: string,
  slug: string,
  v: {
    level?: string;
    field?: string;
    fee?: number | null;
    currency?: string | null;
    ielts?: number | null;
    minGrade?: number | null;
    published?: boolean;
  },
) =>
  (
    await owner
      .insertInto('programs')
      .values({
        universityId,
        slug,
        nameAr: slug,
        nameEn: slug,
        level: v.level ?? 'master',
        field: v.field ?? 'business',
        tuitionFee: v.fee === undefined ? 20000 : v.fee,
        currency: v.currency === undefined ? 'GBP' : v.currency,
        ieltsOverall: v.ielts === undefined ? 6.5 : v.ielts,
        minGradePercent: v.minGrade ?? null,
        isPublished: v.published ?? true,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;

/** طالب مؤهل للمتابعة: أكّد بريده ودخل، وعمر حسابه بالأيام */
const student = async (email: string, ageDays: number, opts: { verified?: boolean } = {}) => {
  const created = new Date(Date.now() - ageDays * 86_400_000);
  return (
    await owner
      .insertInto('users')
      .values({
        kind: 'student',
        email,
        fullName: email.split('@')[0]!,
        phone: null,
        passwordHash: await hashPassword(PASSWORD),
        emailVerifiedAt: opts.verified === false ? null : created,
        lastLoginAt: created,
        createdAt: created,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;
};

const outboxFor = (userId: string) =>
  owner
    .selectFrom('notificationOutbox')
    .select(['template', 'channel', 'payload'])
    .where('userId', '=', userId)
    .where('template', 'like', 'follow_up_%')
    .execute();

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
  appDb = createDb(pgEnv.appUrl, 5);
  app = createApp({
    logger: pino({ level: 'silent' }),
    identity: {
      db: appDb,
      cookieSecure: false,
      settings: { jwtSecret: SECRET, accessTtlSeconds: 300, refreshTtlDays: 7 },
      loginRateLimit: { windowMs: 60_000, max: 10_000 },
    },
  });
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
});

describe('اقتراح التخصصات', () => {
  let strongId: string;
  let londonId: string;
  let stretchId: string;

  beforeAll(async () => {
    const leeds = await uni('leeds', 'GB', 'Leeds', 80);
    const ucl = await uni('ucl', 'GB', 'London', 9);
    const monash = await uni('monash', 'AU', 'Melbourne', 40);
    // ميزانية 50 ألف جنيه سنوياً: ليدز 20000 + 1203×12 = 34436 ضمنها
    strongId = await program(leeds, 'mba', { minGrade: 70, ielts: 6.5 });
    // لندن أغلى: 30000 + 1570×12 = 48840 ضمن 50 ألفاً
    londonId = await program(ucl, 'finance', { fee: 30000, minGrade: 85, ielts: 7 });
    // IELTS أعلى بنصف درجة: «ممكن بشروط» (برنامج تحضيري)
    stretchId = await program(leeds, 'marketing', { ielts: 7, minGrade: 60 });
    // معدل أعلى بكثير من الطالب: يُستبعد
    await program(leeds, 'law-llm', { field: 'law', minGrade: 99 });
    // أغلى بكثير من الميزانية: يُستبعد
    await program(ucl, 'executive', { fee: 90000 });
    // مسودة: لا تظهر أبداً
    await program(leeds, 'draft-mba', { published: false });
    // مرحلة أخرى: لا تظهر
    await program(leeds, 'bsc', { level: 'bachelor' });
    // أستراليا: 40000 + 29710 دولار أسترالي ≈ 36 ألف جنيه
    await program(monash, 'mba-au', { fee: 40000, currency: 'AUD', minGrade: 65 });
  });

  it('يرتّب المناسب جداً أولاً ويستبعد ما لا يناسب، ولا يعرض المسودات', async () => {
    const res = await request(app)
      .post('/api/v1/catalog/programs/match')
      .send({
        level: 'master',
        grade: { value: 3.6, scale: 'gpa4' },
        ielts: 6.5,
        budget: { amount: 50000, currency: 'GBP' },
      });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const slugs = res.body.data.map((p: { slug: string }) => p.slug);
    // 3.6/4 = 90%: ليدز (70) قوي، لندن (85) يطابق، لكن IELTS 6.5 < 7 فلندن «بشروط»
    expect(slugs[0]).toBe('mba');
    expect(slugs).toContain('mba-au');
    expect(slugs).toContain('marketing');
    expect(slugs).toContain('finance');
    expect(slugs).not.toContain('law-llm');
    expect(slugs).not.toContain('executive');
    expect(slugs).not.toContain('draft-mba');
    expect(slugs).not.toContain('bsc');
    const top = res.body.data[0];
    expect(top.id).toBe(strongId);
    expect(top.match).toMatchObject({
      fit: 'strong',
      reasons: {
        academic: 'strong',
        english: 'meets',
        budget: 'within',
        annualCost: { amount: 34436, currency: 'GBP', livingIncluded: true },
      },
    });
    const stretch = res.body.data.find((p: { id: string }) => p.id === stretchId);
    expect(stretch.match.fit).toBe('stretch');
    expect(stretch.match.reasons.english).toBe('presessional');
    const london = res.body.data.find((p: { id: string }) => p.id === londonId);
    expect(london.match.reasons.annualCost.amount).toBe(48840);
    expect(res.body.meta.fxDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('يحوّل الميزانية بعملة الطالب ويصفّي بالدولة والمجال', async () => {
    const res = await request(app)
      .post('/api/v1/catalog/programs/match')
      .send({
        level: 'master',
        countries: ['au'],
        fields: ['business'],
        budget: { amount: 200000, currency: 'SAR' },
      });
    expect(res.status).toBe(200);
    expect(res.body.data.map((p: { slug: string }) => p.slug)).toEqual(['mba-au']);
    expect(res.body.data[0].match.reasons.annualCost.currency).toBe('SAR');
  });

  it('أسعار الصرف المعدّلة في الإعدادات تُستعمل وتاريخها يظهر', async () => {
    await owner
      .updateTable('siteSettings')
      .set({ value: JSON.stringify({ fxDate: '2027-01-05', fxRates: { SAR: 4 } }) })
      .where('key', '=', 'conversion')
      .execute();
    const res = await request(app)
      .post('/api/v1/catalog/programs/match')
      .send({ level: 'master', countries: ['AU'], budget: { amount: 500000, currency: 'SAR' } });
    expect(res.body.meta.fxDate).toBe('2027-01-05');
    await owner
      .updateTable('siteSettings')
      .set({ value: '{}' })
      .where('key', '=', 'conversion')
      .execute();
  });

  it('يرفض المدخلات غير الصالحة', async () => {
    for (const body of [
      {},
      { level: 'master', grade: { value: 4.5, scale: 'gpa4' } },
      { level: 'master', ielts: 6.3 },
      { level: 'master', budget: { amount: 1000, currency: 'XYZ' } },
      { level: 'master', fields: ['a', 'b', 'c', 'd'] },
      { level: 'master', extra: true },
    ]) {
      const res = await request(app).post('/api/v1/catalog/programs/match').send(body);
      expect(res.status).toBe(400);
    }
  });

  it('الإدارة تحفظ أدنى معدل للتخصص', async () => {
    await owner
      .updateTable('programs')
      .set({ minGradePercent: 75 })
      .where('id', '=', strongId)
      .execute();
    const row = await owner
      .selectFrom('programs')
      .select('minGradePercent')
      .where('id', '=', strongId)
      .executeTakeFirstOrThrow();
    expect(row.minGradePercent).toBe(75);
    await expect(
      owner
        .updateTable('programs')
        .set({ minGradePercent: 20 })
        .where('id', '=', strongId)
        .execute(),
    ).rejects.toThrow();
  });
});

describe('المتابعة التلقائية', () => {
  it('حساب بلا طلب: الخطوة الأولى بعد يومين، ولا تكرار، ولا أكثر من رسالة كل 48 ساعة', async () => {
    const fresh = await student('fresh@afaq.test', 1);
    const idle = await student('idle@afaq.test', 3);
    const unverified = await student('unverified@afaq.test', 3, { verified: false });
    const old = await student('old@afaq.test', 40);

    expect(await enqueueFollowUps(appDb, SECRET)).toBeGreaterThanOrEqual(1);
    expect(await outboxFor(fresh)).toHaveLength(0);
    expect(await outboxFor(unverified)).toHaveLength(0);
    expect(await outboxFor(old)).toHaveLength(0);
    const rows = await outboxFor(idle);
    // بريد + تيليجرام (يُتخطى عند الإرسال إن لم يُربط)
    expect(rows.map((r) => r.channel).sort()).toEqual(['email', 'telegram']);
    expect(rows[0]!.template).toBe('follow_up_no_application');
    expect(rows[0]!.payload).toMatchObject({ step: 1 });

    // الدورة التالية فوراً لا تضيف شيئاً
    await enqueueFollowUps(appDb, SECRET);
    expect(await outboxFor(idle)).toHaveLength(2);
  });

  it('الخطوة الثانية بعد أسبوع من التسجيل و3 أيام من الأولى، ثم تتوقف', async () => {
    const user = await student('week@afaq.test', 8);
    await enqueueFollowUps(appDb, SECRET);
    expect(await outboxFor(user)).toHaveLength(2);
    // الأولى قبل 4 أيام
    await owner
      .updateTable('followUps')
      .set({ sentAt: sql`now() - interval '4 days'` })
      .where('userId', '=', user)
      .execute();
    await enqueueFollowUps(appDb, SECRET);
    const rows = await outboxFor(user);
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => (r.payload as { step: number }).step).sort()).toEqual([1, 1, 2, 2]);
    await owner
      .updateTable('followUps')
      .set({ sentAt: sql`now() - interval '10 days'` })
      .where('userId', '=', user)
      .execute();
    await enqueueFollowUps(appDb, SECRET);
    expect(await outboxFor(user)).toHaveLength(4);
  });

  it('طلب مسودة: تذكير بإكمال الطلب نفسه، ولا رسالة «بلا طلب» لصاحبه', async () => {
    const user = await student('draft@afaq.test', 5);
    const app1 = await owner
      .insertInto('applications')
      .values({
        studentId: user,
        programNameAr: 'ماجستير إدارة الأعمال',
        programNameEn: 'MBA',
        programLevel: 'master',
        universityNameAr: 'ليدز',
        universityNameEn: 'Leeds',
        countryCode: 'GB',
        intakeYear: 2027,
        intakeMonth: 9,
        updatedAt: sql`now() - interval '3 days'`,
      } as never)
      .returning('id')
      .executeTakeFirstOrThrow();
    await enqueueFollowUps(appDb, SECRET);
    const rows = await outboxFor(user);
    expect(rows.map((r) => r.template)).toEqual(['follow_up_draft', 'follow_up_draft']);
    expect(rows[0]!.payload).toMatchObject({
      programEn: 'MBA',
      path: `/portal/applications/${app1.id}`,
    });
  });

  it('من أوقف المتابعة أو عُطّل أو طلب الحذف لا تصله رسائل، والإيقاف العام يوقف الكل', async () => {
    const off = await student('off@afaq.test', 3);
    const disabled = await student('disabled@afaq.test', 3);
    const erasure = await student('erasure@afaq.test', 3);
    await owner
      .updateTable('users')
      .set({ followUpsOptOutAt: new Date() })
      .where('id', '=', off)
      .execute();
    await owner
      .updateTable('users')
      .set({ status: 'disabled' })
      .where('id', '=', disabled)
      .execute();
    await owner
      .updateTable('users')
      .set({ erasureRequestedAt: new Date() })
      .where('id', '=', erasure)
      .execute();
    await enqueueFollowUps(appDb, SECRET);
    for (const id of [off, disabled, erasure]) expect(await outboxFor(id)).toHaveLength(0);

    await owner
      .updateTable('siteSettings')
      .set({ value: JSON.stringify({ followUps: false }) })
      .where('key', '=', 'conversion')
      .execute();
    const later = await student('later@afaq.test', 3);
    expect(await enqueueFollowUps(appDb, SECRET)).toBe(0);
    expect(await outboxFor(later)).toHaveLength(0);
    await owner
      .updateTable('siteSettings')
      .set({ value: '{}' })
      .where('key', '=', 'conversion')
      .execute();
  });

  it('البريد يحمل رابط الإيقاف وترويسة List-Unsubscribe بنقرة واحدة، والرمز يُحذف بعد الإرسال', async () => {
    const user = await student('mail@afaq.test', 3);
    await enqueueFollowUps(appDb, SECRET);
    const mail = createMemoryTransport();
    while (
      (await processOutboxBatch({
        db: appDb,
        logger: pino({ level: 'silent' }),
        mail,
        publicUrl: 'https://afaq.test',
      })) > 0
    ) {
      /* حتى يفرغ */
    }
    const msg = mail.sent.find((m) => m.to === 'mail@afaq.test');
    expect(msg).toBeDefined();
    const token = makeUnsubscribeToken(SECRET, user);
    expect(msg!.headers).toEqual({
      'List-Unsubscribe': `<https://afaq.test/api/v1/follow-ups/unsubscribe?t=${token}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(msg!.text).toContain(`https://afaq.test/unsubscribe#token=${token}`);
    expect(msg!.text).toContain('utm_source=follow_up');
    const left = await owner
      .selectFrom('notificationOutbox')
      .select('payload')
      .where('userId', '=', user)
      .where('channel', '=', 'email')
      .executeTakeFirstOrThrow();
    expect(left.payload).not.toHaveProperty('unsubscribeToken');
  });

  it('رابط الإيقاف يعمل بنقرة واحدة (form) ومن الصفحة، والرمز المزوّر مرفوض', async () => {
    const user = await student('unsub@afaq.test', 3);
    const token = makeUnsubscribeToken(SECRET, user);
    // GET لا يوقف شيئاً (فاحصات الروابط)
    expect((await request(app).get(`/api/v1/follow-ups/unsubscribe?t=${token}`)).status).toBe(404);
    const oneClick = await request(app)
      .post(`/api/v1/follow-ups/unsubscribe?t=${token}`)
      .type('form')
      .send('List-Unsubscribe=One-Click');
    expect(oneClick.status).toBe(204);
    const row = await owner
      .selectFrom('users')
      .select('followUpsOptOutAt')
      .where('id', '=', user)
      .executeTakeFirstOrThrow();
    expect(row.followUpsOptOutAt).not.toBeNull();
    // التكرار من الصفحة لا يغيّر وقت الإيقاف
    await request(app).post('/api/v1/follow-ups/unsubscribe').send({ token }).expect(204);
    const again = await owner
      .selectFrom('users')
      .select('followUpsOptOutAt')
      .where('id', '=', user)
      .executeTakeFirstOrThrow();
    expect(again.followUpsOptOutAt).toEqual(row.followUpsOptOutAt);

    const other = await student('other@afaq.test', 3);
    const forged = `${token.split('.')[0]!.replace(/./, 'A')}.${token.split('.')[1]}`;
    const wrongUser = `${Buffer.from(other).toString('base64url')}.${token.split('.')[1]}`;
    for (const t of [forged, wrongUser, 'abc.def.ghi', 'x'.repeat(20)]) {
      const res = await request(app).post('/api/v1/follow-ups/unsubscribe').send({ token: t });
      expect(res.status).toBe(400);
    }
    const untouched = await owner
      .selectFrom('users')
      .select('followUpsOptOutAt')
      .where('id', '=', other)
      .executeTakeFirstOrThrow();
    expect(untouched.followUpsOptOutAt).toBeNull();
  });

  it('الطالب يشغّل التذكيرات ويوقفها من حسابه، والموظف لا يملك الخيار', async () => {
    await request(app)
      .post('/api/v1/auth/student/register')
      .send({ fullName: 'طالب', email: 'pref@afaq.test', password: PASSWORD, acceptPrivacy: true })
      .expect(201);
    const login = await request(app)
      .post('/api/v1/auth/student/login')
      .send({ email: 'pref@afaq.test', password: PASSWORD });
    const auth = { authorization: `Bearer ${login.body.data.accessToken}` };
    expect((await request(app).get('/api/v1/account/follow-ups').set(auth)).body.data).toEqual({
      enabled: true,
    });
    await request(app)
      .put('/api/v1/account/follow-ups')
      .set(auth)
      .send({ enabled: false })
      .expect(204);
    expect((await request(app).get('/api/v1/account/follow-ups').set(auth)).body.data).toEqual({
      enabled: false,
    });
    await request(app)
      .put('/api/v1/account/follow-ups')
      .set(auth)
      .send({ enabled: true })
      .expect(204);
    expect((await request(app).get('/api/v1/account/follow-ups').set(auth)).body.data).toEqual({
      enabled: true,
    });
    expect(
      (await request(app).put('/api/v1/account/follow-ups').set(auth).send({ enabled: 'no' }))
        .status,
    ).toBe(400);

    const staff = await owner
      .insertInto('users')
      .values({
        kind: 'staff',
        email: 'staff@afaq.test',
        fullName: 'staff',
        phone: null,
        passwordHash: await hashPassword(PASSWORD),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    void staff;
    const staffLogin = await request(app)
      .post('/api/v1/auth/staff/login')
      .send({ email: 'staff@afaq.test', password: PASSWORD });
    const res = await request(app)
      .get('/api/v1/account/follow-ups')
      .set({ authorization: `Bearer ${staffLogin.body.data.accessToken}` });
    expect(res.status).toBe(403);
  });
});
