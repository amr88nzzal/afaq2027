import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pino } from 'pino';
import request from 'supertest';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { createDb, type Db } from '../../db/index.js';
import { withActor } from '../../db/context.js';
import { createLocalFileStore } from '../../shared/files.js';
import { startTestPg, type TestPg } from '../../test/pg.js';
import { hashPassword } from '../identity/password.js';

const PASSWORD = 'Strong-Pass-2027!';
const KEYS = `k1:${Buffer.alloc(32, 7).toString('base64')}`;
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(200, 0x41)]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);
const NEXT_YEAR = new Date().getUTCFullYear() + 1;

let pgEnv: TestPg;
let owner: Db;
let appDb: Db;
let app: Express;
let uploadDir: string;
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};

const createStaff = async (email: string, roleKey: string) => {
  const user = await owner
    .insertInto('users')
    .values({
      kind: 'staff',
      email,
      fullName: email.split('@')[0]!,
      phone: null,
      passwordHash: await hashPassword(PASSWORD),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const role = await owner
    .selectFrom('roles')
    .select('id')
    .where('key', '=', roleKey)
    .executeTakeFirstOrThrow();
  await owner.insertInto('userRoles').values({ userId: user.id, roleId: role.id }).execute();
  return user.id;
};

const login = async (email: string, kind: 'staff' | 'student' = 'staff') => {
  const res = await request(app)
    .post(`/api/v1/auth/${kind}/login`)
    .send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
};

const registerStudent = async (key: string, fullName: string) => {
  const res = await request(app)
    .post('/api/v1/auth/student/register')
    .send({ fullName, email: `${key}@afaq.test`, password: PASSWORD, acceptPrivacy: true });
  expect(res.status).toBe(201);
  tokens[key] = await login(`${key}@afaq.test`, 'student');
  const me = await request(app).get('/api/v1/auth/me').set(as(key));
  ids[key] = me.body.data.id;
  // التقديم يشترط بريداً مؤكَّداً (يُختبر في accounts.integration.test)
  await owner
    .updateTable('users')
    .set({ emailVerifiedAt: new Date() })
    .where('id', '=', ids[key]!)
    .execute();
};

const as = (who: string) => ({ authorization: `Bearer ${tokens[who]}` });

const completeProfile = {
  fullName: 'سارة أحمد',
  phone: '+966500000000',
  dateOfBirth: '2004-05-01',
  nationality: 'sa',
  educationLevel: 'high_school',
  englishTest: 'ielts',
  englishScore: 6.5,
};

beforeAll(async () => {
  pgEnv = await startTestPg();
  owner = createDb(pgEnv.ownerUrl, 2);
  appDb = createDb(pgEnv.appUrl, 5);
  uploadDir = await mkdtemp(path.join(tmpdir(), 'afaq-uploads-'));
  app = createApp({
    logger: pino({ level: 'silent' }),
    identity: {
      db: appDb,
      cookieSecure: false,
      settings: { jwtSecret: 'x'.repeat(40), accessTtlSeconds: 300, refreshTtlDays: 7 },
      loginRateLimit: { windowMs: 60_000, max: 10_000 },
    },
    files: createLocalFileStore(uploadDir, KEYS),
  });
  ids['counselor'] = await createStaff('counselor@afaq.test', 'counselor');
  ids['viewer'] = await createStaff('viewer@afaq.test', 'viewer');
  ids['editor'] = await createStaff('editor@afaq.test', 'editor');
  tokens['counselor'] = await login('counselor@afaq.test');
  tokens['viewer'] = await login('viewer@afaq.test');
  tokens['editor'] = await login('editor@afaq.test');
  await registerStudent('sara', 'سارة');
  await registerStudent('omar', 'عمر');

  // جامعة منشورة بتخصصين: منشور وغير منشور
  await withActor(owner, { kind: 'system' }, async ({ trx }) => {
    const uni = await trx
      .insertInto('universities')
      .values({
        countryCode: 'GB',
        slug: 'leeds',
        nameAr: 'ليدز',
        nameEn: 'Leeds',
        isPublished: true,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const mk = (slug: string, isPublished: boolean) =>
      trx
        .insertInto('programs')
        .values({
          universityId: uni.id,
          slug,
          nameAr: `تخصص ${slug}`,
          nameEn: `Program ${slug}`,
          level: 'master',
          field: 'business',
          isPublished,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
    ids['mba'] = (await mk('mba', true)).id;
    ids['hidden'] = (await mk('hidden', false)).id;
  });
});

afterAll(async () => {
  await appDb?.destroy();
  await owner?.destroy();
  await pgEnv?.stop();
  if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
});

describe('ملف الطالب', () => {
  it('يبدأ فارغاً ويُحفظ ويُطبَّع رمز الدولة', async () => {
    const empty = await request(app).get('/api/v1/portal/profile').set(as('sara'));
    expect(empty.status).toBe(200);
    expect(empty.body.data).toMatchObject({ fullName: 'سارة', nationality: null });
    const saved = await request(app)
      .put('/api/v1/portal/profile')
      .set(as('sara'))
      .send(completeProfile);
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject({
      fullName: 'سارة أحمد',
      nationality: 'SA',
      dateOfBirth: '2004-05-01',
      englishScore: 6.5,
    });
  });

  it('يرفض تاريخ ميلاد مستقبلياً، والموظف لا يدخل البوابة', async () => {
    const bad = await request(app)
      .put('/api/v1/portal/profile')
      .set(as('sara'))
      .send({ ...completeProfile, dateOfBirth: `${NEXT_YEAR}-01-01` });
    expect(bad.status).toBe(400);
    expect((await request(app).get('/api/v1/portal/profile').set(as('counselor'))).status).toBe(
      403,
    );
    expect((await request(app).get('/api/v1/portal/profile')).status).toBe(401);
  });
});

describe('طلبات الطالب', () => {
  it('لا يقدّم على تخصص غير منشور', async () => {
    const res = await request(app)
      .post('/api/v1/portal/applications')
      .set(as('sara'))
      .send({ programId: ids['hidden'], intakeYear: NEXT_YEAR, intakeMonth: 9 });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('PROGRAM_NOT_FOUND');
  });

  it('ينشئ مسودة برقم مرجعي ولقطة التخصص، ويمنع التكرار', async () => {
    const body = { programId: ids['mba'], intakeYear: NEXT_YEAR, intakeMonth: 9 };
    const res = await request(app).post('/api/v1/portal/applications').set(as('sara')).send(body);
    expect(res.status).toBe(201);
    expect(res.body.data.reference).toMatch(/^AFQ-\d{4}-\d{5}$/);
    ids['app'] = res.body.data.id;
    const dup = await request(app).post('/api/v1/portal/applications').set(as('sara')).send(body);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_APPLICATION');

    const detail = await request(app)
      .get(`/api/v1/portal/applications/${ids['app']}`)
      .set(as('sara'));
    expect(detail.body.data).toMatchObject({
      status: 'draft',
      programNameEn: 'Program mba',
      universityNameAr: 'ليدز',
      countryCode: 'GB',
    });
    expect(detail.body.data.events).toHaveLength(1);
  });

  it('عزل: طالب آخر لا يرى الطلب ولا يعدّله (404)', async () => {
    const url = `/api/v1/portal/applications/${ids['app']}`;
    expect((await request(app).get(url).set(as('omar'))).status).toBe(404);
    expect((await request(app).patch(url).set(as('omar')).send({ intakeMonth: 1 })).status).toBe(
      404,
    );
    expect((await request(app).post(`${url}/submit`).set(as('omar'))).status).toBe(404);
    expect(
      (await request(app).post(`${url}/messages`).set(as('omar')).send({ body: 'مرحبا' })).status,
    ).toBe(404);
    const list = await request(app).get('/api/v1/portal/applications').set(as('omar'));
    expect(list.body.data).toEqual([]);
  });

  it('لا يقدّم قبل إكمال الملف', async () => {
    const res = await request(app)
      .post('/api/v1/portal/applications')
      .set(as('omar'))
      .send({ programId: ids['mba'], intakeYear: NEXT_YEAR, intakeMonth: 1 });
    ids['omarApp'] = res.body.data.id;
    const submit = await request(app)
      .post(`/api/v1/portal/applications/${ids['omarApp']}/submit`)
      .set(as('omar'));
    expect(submit.status).toBe(422);
    expect(submit.body.error.code).toBe('PROFILE_INCOMPLETE');
    expect(submit.body.error.details.missing).toContain('nationality');
  });

  it('يعدّل المسودة ثم يقدّمها، وبعدها لا تعديل ولا حذف', async () => {
    const url = `/api/v1/portal/applications/${ids['app']}`;
    expect(
      (await request(app).patch(url).set(as('sara')).send({ statement: 'أرغب في الدراسة' })).status,
    ).toBe(204);
    expect((await request(app).post(`${url}/submit`).set(as('sara'))).status).toBe(204);
    const after = await request(app).get(url).set(as('sara'));
    expect(after.body.data.status).toBe('submitted');
    expect(after.body.data.submittedAt).not.toBeNull();
    // طلب بلا مستشار: يُشعر كل من يدير الطلبات (المستشار هنا)، لا المشاهد ولا المحرر
    const staffNotes = await owner
      .selectFrom('notificationOutbox')
      .select(['userId', 'payload'])
      .where('template', '=', 'application_submitted_staff')
      .where('channel', '=', 'email')
      .execute();
    expect(staffNotes.map((n) => n.userId)).toEqual([ids['counselor']]);
    expect(staffNotes[0]!.payload).toMatchObject({
      resubmitted: false,
      reference: expect.any(String),
    });
    expect((await request(app).patch(url).set(as('sara')).send({ intakeMonth: 1 })).status).toBe(
      409,
    );
    expect((await request(app).delete(url).set(as('sara'))).status).toBe(409);
  });

  it('حارس القاعدة: الطالب لا ينقل حالته بنفسه حتى لو تجاوز الخادم', async () => {
    await expect(
      withActor(appDb, { kind: 'student', userId: ids['sara'] }, ({ trx }) =>
        trx
          .updateTable('applications')
          .set({ status: 'unconditional_offer' })
          .where('id', '=', ids['app']!)
          .execute(),
      ),
    ).rejects.toThrow(/cannot move/);
    await expect(
      withActor(appDb, { kind: 'student', userId: ids['sara'] }, ({ trx }) =>
        trx
          .updateTable('applications')
          .set({ counselorId: ids['counselor']! })
          .where('id', '=', ids['app']!)
          .execute(),
      ),
    ).rejects.toThrow(/cannot change/);
    // ولا يرى طلبات غيره ولو استعلم مباشرة
    const rows = await withActor(appDb, { kind: 'student', userId: ids['omar'] }, ({ trx }) =>
      trx.selectFrom('applications').select('id').execute(),
    );
    expect(rows.map((r) => r.id)).toEqual([ids['omarApp']]);
  });

  it('يحذف مسودته', async () => {
    expect(
      (await request(app).delete(`/api/v1/portal/applications/${ids['omarApp']}`).set(as('omar')))
        .status,
    ).toBe(204);
  });
});

describe('إدارة الطلبات', () => {
  it('المحرر بلا صلاحية الطلبات يُرفض، والمشاهد يقرأ ولا يغيّر', async () => {
    expect((await request(app).get('/api/v1/admin/applications').set(as('editor'))).status).toBe(
      403,
    );
    expect((await request(app).get('/api/v1/admin/applications').set(as('sara'))).status).toBe(403);
    const list = await request(app).get('/api/v1/admin/applications').set(as('viewer'));
    expect(list.status).toBe(200);
    expect(list.body.meta.counts).toMatchObject({ submitted: 1 });
    expect(list.body.data[0]).toMatchObject({ studentName: 'سارة أحمد' });
    const res = await request(app)
      .post(`/api/v1/admin/applications/${ids['app']}/status`)
      .set(as('viewer'))
      .send({ status: 'under_review' });
    expect(res.status).toBe(403);
  });

  it('المستشار يغيّر الحالة وفق الانتقالات المسموحة فقط', async () => {
    const url = `/api/v1/admin/applications/${ids['app']}/status`;
    const bad = await request(app).post(url).set(as('counselor')).send({ status: 'enrolled' });
    expect(bad.status).toBe(409);
    expect(bad.body.error.code).toBe('INVALID_TRANSITION');
    expect(
      (await request(app).post(url).set(as('counselor')).send({ status: 'under_review' })).status,
    ).toBe(204);
    expect(
      (
        await request(app)
          .post(url)
          .set(as('counselor'))
          .send({ status: 'action_required', note: 'أرفق كشف الدرجات' })
      ).status,
    ).toBe(204);
  });

  it('الإسناد لمن يملك إدارة الطلبات فقط', async () => {
    const url = `/api/v1/admin/applications/${ids['app']}/assign`;
    const bad = await request(app)
      .patch(url)
      .set(as('counselor'))
      .send({ counselorId: ids['viewer'] });
    expect(bad.status).toBe(400);
    expect(
      (await request(app).patch(url).set(as('counselor')).send({ counselorId: ids['counselor'] }))
        .status,
    ).toBe(204);
    const mine = await request(app)
      .get('/api/v1/admin/applications?counselor=me')
      .set(as('counselor'));
    expect(mine.body.data.map((a: { id: string }) => a.id)).toEqual([ids['app']]);
    const assignees = await request(app)
      .get('/api/v1/admin/applications/assignees')
      .set(as('counselor'));
    expect(assignees.body.data.map((a: { id: string }) => a.id)).toEqual([ids['counselor']]);
  });

  it('الرسائل: الملاحظة الداخلية لا تظهر للطالب', async () => {
    const adminUrl = `/api/v1/admin/applications/${ids['app']}/messages`;
    await request(app)
      .post(adminUrl)
      .set(as('counselor'))
      .send({ body: 'ملاحظة داخلية', internal: true })
      .expect(201);
    await request(app)
      .post(adminUrl)
      .set(as('counselor'))
      .send({ body: 'نحتاج كشف الدرجات' })
      .expect(201);
    // الطالب لا يستطيع كتابة ملاحظة داخلية
    const studentMsg = await request(app)
      .post(`/api/v1/portal/applications/${ids['app']}/messages`)
      .set(as('sara'))
      .send({ body: 'سأرفقه اليوم', internal: true });
    expect(studentMsg.body.data.internal).toBe(false);

    const portal = await request(app)
      .get(`/api/v1/portal/applications/${ids['app']}`)
      .set(as('sara'));
    const bodies = portal.body.data.messages.map((m: { body: string }) => m.body);
    expect(bodies).toEqual(['نحتاج كشف الدرجات', 'سأرفقه اليوم']);
    expect(portal.body.data.events.at(-1)).toMatchObject({
      toStatus: 'action_required',
      note: 'أرفق كشف الدرجات',
      actorName: 'counselor',
    });
    const admin = await request(app)
      .get(`/api/v1/admin/applications/${ids['app']}`)
      .set(as('viewer'));
    expect(admin.body.data.messages).toHaveLength(3);
    expect(admin.body.data.counselorName).toBe('counselor');
  });
});

describe('المستندات', () => {
  it('يرفض النوع المزيّف والفارغ والكبير', async () => {
    const up = (buf: Buffer) =>
      request(app)
        .post('/api/v1/portal/documents?category=passport')
        .set(as('sara'))
        .set('content-type', 'application/pdf')
        .send(buf);
    expect((await up(Buffer.from('<html><script>alert(1)</script></html>'))).status).toBe(415);
    expect((await up(Buffer.alloc(0))).status).toBe(400);
    expect((await up(Buffer.alloc(10 * 1024 * 1024 + 10, 0x25))).status).toBe(413);
  });

  it('يرفع مستنداً مشفّراً على القرص ويُنزَّل كما هو', async () => {
    const res = await request(app)
      .post(`/api/v1/portal/documents?category=transcript&applicationId=${ids['app']}`)
      .set(as('sara'))
      .set('content-type', 'application/octet-stream')
      .set('x-file-name', encodeURIComponent('كشف الدرجات.exe'))
      .send(PDF);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      originalName: 'كشف الدرجات.pdf',
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
      canDelete: true,
    });
    ids['doc'] = res.body.data.id;

    // على القرص: مشفّر لا يحتوي النص الأصلي
    const [studentDir] = await readdir(uploadDir);
    const [yearDir] = await readdir(path.join(uploadDir, studentDir!));
    const [file] = await readdir(path.join(uploadDir, studentDir!, yearDir!));
    const disk = await readFile(path.join(uploadDir, studentDir!, yearDir!, file!));
    expect(disk.includes(Buffer.from('%PDF'))).toBe(false);

    const dl = await request(app)
      .get(`/api/v1/portal/documents/${ids['doc']}/file`)
      .set(as('sara'))
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(dl.status).toBe(200);
    expect(Buffer.compare(dl.body as Buffer, PDF)).toBe(0);
    expect(dl.headers['content-disposition']).toContain("filename*=UTF-8''");
    expect(dl.headers['x-content-type-options']).toBe('nosniff');
  });

  it('عزل المستندات: طالب آخر لا يراها ولا ينزّلها ولا يحذفها، ولا يرفع لطلب غيره', async () => {
    expect(
      (await request(app).get(`/api/v1/portal/documents/${ids['doc']}/file`).set(as('omar')))
        .status,
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/v1/portal/documents/${ids['doc']}`).set(as('omar'))).status,
    ).toBe(404);
    expect((await request(app).get('/api/v1/portal/documents').set(as('omar'))).body.data).toEqual(
      [],
    );
    const foreign = await request(app)
      .post(`/api/v1/portal/documents?category=other&applicationId=${ids['app']}`)
      .set(as('omar'))
      .set('content-type', 'application/octet-stream')
      .send(PNG);
    expect(foreign.status).toBe(404);
  });

  it('الموظف يرفع خطاب القبول؛ الطالب ينزّله ولا يحذفه', async () => {
    const res = await request(app)
      .post(
        `/api/v1/admin/students/${ids['sara']}/documents?category=offer_letter&applicationId=${ids['app']}`,
      )
      .set(as('counselor'))
      .set('content-type', 'application/octet-stream')
      .send(PDF);
    expect(res.status).toBe(201);
    const offer = res.body.data.id as string;
    expect(
      (await request(app).get(`/api/v1/portal/documents/${offer}/file`).set(as('sara'))).status,
    ).toBe(200);
    const del = await request(app).delete(`/api/v1/portal/documents/${offer}`).set(as('sara'));
    expect(del.status).toBe(403);
    const list = await request(app).get('/api/v1/portal/documents').set(as('sara'));
    const row = list.body.data.find((d: { id: string }) => d.id === offer);
    expect(row).toMatchObject({ canDelete: false, uploadedByKind: 'staff' });
    // المشاهد ينزّل ولا يحذف
    expect(
      (await request(app).get(`/api/v1/admin/documents/${offer}/file`).set(as('viewer'))).status,
    ).toBe(200);
    expect(
      (await request(app).delete(`/api/v1/admin/documents/${offer}`).set(as('viewer'))).status,
    ).toBe(403);
  });

  it('الطالب يحذف مستنده فيُحذف من القرص', async () => {
    const before = await readdir(uploadDir, { recursive: true });
    expect(
      (await request(app).delete(`/api/v1/portal/documents/${ids['doc']}`).set(as('sara'))).status,
    ).toBe(204);
    const after = await readdir(uploadDir, { recursive: true });
    expect(after.length).toBe(before.length - 1);
  });
});

describe('إعادة التقديم والطلاب والكتالوج', () => {
  it('الطالب يعيد التقديم بعد طلب الاستكمال ثم يسحب', async () => {
    const url = `/api/v1/portal/applications/${ids['app']}`;
    expect((await request(app).post(`${url}/submit`).set(as('sara'))).status).toBe(204);
    expect(
      (await request(app).post(`${url}/withdraw`).set(as('sara')).send({ note: 'غيّرت رأيي' }))
        .status,
    ).toBe(204);
    const d = await request(app).get(url).set(as('sara'));
    expect(d.body.data.status).toBe('withdrawn');
    expect(d.body.data.events.map((e: { toStatus: string }) => e.toStatus)).toEqual([
      'draft',
      'submitted',
      'under_review',
      'action_required',
      'submitted',
      'withdrawn',
    ]);
    expect((await request(app).post(`${url}/withdraw`).set(as('sara'))).status).toBe(409);
  });

  it('الموظف يرى قائمة الطلاب وملف الطالب', async () => {
    const list = await request(app).get('/api/v1/admin/students?search=سارة').set(as('viewer'));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ nationality: 'SA', applicationCount: 1 });
    const d = await request(app).get(`/api/v1/admin/students/${ids['sara']}`).set(as('viewer'));
    expect(d.body.data.profile.email).toBe('sara@afaq.test');
    expect(d.body.data.applications).toHaveLength(1);
    expect((await request(app).get('/api/v1/admin/students').set(as('editor'))).status).toBe(403);
    // معرّف موظف ليس طالباً = 404
    expect(
      (await request(app).get(`/api/v1/admin/students/${ids['viewer']}`).set(as('viewer'))).status,
    ).toBe(404);
  });

  it('الموظف يقدّم نيابةً عن الطالب فيبدأ الطلب مقدَّماً', async () => {
    const res = await request(app)
      .post(`/api/v1/admin/students/${ids['omar']}/applications`)
      .set(as('counselor'))
      .send({ programId: ids['hidden'], intakeYear: NEXT_YEAR, intakeMonth: 2 });
    expect(res.status).toBe(201);
    const d = await request(app)
      .get(`/api/v1/admin/applications/${res.body.data.id}`)
      .set(as('viewer'));
    expect(d.body.data.status).toBe('submitted');
  });

  it('لا يُحذف تخصص عليه طلبات، والطلب يحتفظ بلقطته بعد إلغاء النشر', async () => {
    const del = await request(app).delete(`/api/v1/admin/programs/${ids['mba']}`).set(as('editor'));
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('HAS_APPLICATIONS');
    await request(app)
      .patch(`/api/v1/admin/programs/${ids['mba']}`)
      .set(as('editor'))
      .send({ isPublished: false })
      .expect(204);
    const d = await request(app).get(`/api/v1/portal/applications/${ids['app']}`).set(as('sara'));
    expect(d.body.data.programNameEn).toBe('Program mba');
  });

  it('سجل التدقيق يسجّل تغييرات الطلب والمستندات', async () => {
    const rows = await owner
      .selectFrom('auditLogs')
      .select(['entity', 'action'])
      .where('entity', 'in', ['applications', 'documents', 'student_profiles'])
      .execute();
    const set = new Set(rows.map((r) => `${r.entity}:${r.action}`));
    for (const k of [
      'applications:insert',
      'applications:update',
      'documents:insert',
      'documents:delete',
      'student_profiles:insert',
    ]) {
      expect(set).toContain(k);
    }
    // السجل والرسائل إضافة فقط لدور التطبيق
    await expect(sql`delete from application_events`.execute(appDb)).rejects.toThrow(
      /permission denied/,
    );
  });
});
