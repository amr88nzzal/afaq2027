import express, { Router, type Request, type RequestHandler, type Response } from 'express';
import type { Logger } from 'pino';
import { z } from 'zod';
import {
  adminApplicationsQuerySchema,
  adminStudentsQuerySchema,
  applicationInputSchema,
  applicationUpdateSchema,
  assignSchema,
  inviteStudentSchema,
  studentStatusSchema,
  documentUploadQuerySchema,
  MAX_DOCUMENT_BYTES,
  messageInputSchema,
  postOfferSchema,
  statusChangeSchema,
  studentProfileSchema,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { contentDisposition, type FileStore } from '../../shared/files.js';
import { actorOf, createAuthenticate, requireKind, requirePermission } from '../identity/index.js';
import { invalidateAuthCache } from '../identity/auth-cache.js';
import { inviteStudent, resendInvite, setStudentStatus } from '../identity/accounts.service.js';
import {
  deleteDocument,
  getDocumentForDownload,
  listDocuments,
  needStore,
  uploadDocument,
} from './documents.js';
import {
  addMessage,
  assignApplication,
  changeStatus,
  createApplication,
  deleteDraft,
  getApplication,
  getProfile,
  getStudent,
  listApplications,
  listAssignees,
  listMyApplications,
  listStudents,
  saveProfile,
  notifyStaffOfSubmission,
  submitApplication,
  updateDraft,
  withdrawApplication,
} from './service.js';
import { savePostOffer } from './post-offer.js';

const idParam = z.object({ id: z.string().uuid() });
const withdrawSchema = z.object({ note: z.string().trim().max(2000).nullish() });
const rawBody = express.raw({ type: () => true, limit: MAX_DOCUMENT_BYTES });

/** يغلّف المعالج بمعاملة RLS باسم المستخدم الحالي */
const createHandle =
  (db: Db) =>
  (fn: (ctx: Ctx, req: Request) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res, next) => {
    try {
      const result = await withActor(db, actorOf(req), (ctx) => fn(ctx, req));
      if (status === 204) res.status(204).end();
      else res.status(status).json(result);
    } catch (err) {
      next(err);
    }
  };

const uploadedBuffer = (req: Request): Buffer =>
  Buffer.isBuffer(req.body) ? (req.body as Buffer) : Buffer.alloc(0);
const fileNameOf = (req: Request) => req.get('x-file-name') ?? undefined;

/** تنزيل: البايتات تُقرأ بعد انتهاء المعاملة، بترويسات تمنع التنفيذ في المتصفح */
const download =
  (db: Db, files: FileStore | undefined): RequestHandler =>
  async (req, res: Response, next) => {
    try {
      const store = needStore(files);
      const { id } = idParam.parse(req.params);
      const doc = await withActor(db, actorOf(req), (ctx) => getDocumentForDownload(ctx, id));
      const bytes = await store.get(doc.storageKey, doc.keyId);
      res.setHeader('Content-Type', doc.mimeType);
      res.setHeader('Content-Disposition', contentDisposition(doc.originalName));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.send(bytes);
    } catch (err) {
      next(err);
    }
  };

const remove =
  (db: Db, files: FileStore | undefined): RequestHandler =>
  async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const key = await withActor(db, actorOf(req), (ctx) => deleteDocument(ctx, id));
      // بعد نجاح المعاملة فقط؛ اليتيم (إن فشل الحذف) لا يُقرأ لأنه بلا صف
      await files?.delete(key).catch(() => undefined);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  };

/** بوابة الطالب: /api/v1/portal/* (الطالب يرى ويكتب ما يخصّه فقط عبر RLS) */
export const createPortalRouter = (
  db: Db,
  jwtSecret: string,
  files?: FileStore,
  logger?: Pick<Logger, 'error'>,
): Router => {
  const router = Router();
  const handle = createHandle(db);
  router.use(createAuthenticate(db, jwtSecret), requireKind('student'));
  const me = (req: Request) => req.auth!.userId;

  router.get(
    '/profile',
    handle(async (ctx, req) => ({ data: await getProfile(ctx, me(req)) })),
  );
  router.put(
    '/profile',
    handle(async (ctx, req) => ({
      data: await saveProfile(ctx, me(req), studentProfileSchema.parse(req.body)),
    })),
  );

  router.get(
    '/applications',
    handle(async (ctx) => ({ data: await listMyApplications(ctx) })),
  );
  router.post(
    '/applications',
    handle(
      async (ctx, req) => ({
        data: await createApplication(ctx, me(req), applicationInputSchema.parse(req.body)),
      }),
      201,
    ),
  );
  router.get(
    '/applications/:id',
    handle(async (ctx, req) => ({ data: await getApplication(ctx, idParam.parse(req.params).id) })),
  );
  router.patch(
    '/applications/:id',
    handle(async (ctx, req) => {
      await updateDraft(ctx, idParam.parse(req.params).id, applicationUpdateSchema.parse(req.body));
      return null;
    }, 204),
  );
  router.delete(
    '/applications/:id',
    handle(async (ctx, req) => {
      await deleteDraft(ctx, idParam.parse(req.params).id);
      return null;
    }, 204),
  );
  router.post('/applications/:id/submit', async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const info = await withActor(db, actorOf(req), (ctx) => submitApplication(ctx, id));
      // بعد نجاح التقديم: إشعار الموظفين بمعاملة مستقلة؛ فشله لا يُفشل التقديم
      await withActor(db, { kind: 'system', requestId: req.requestId }, (ctx) =>
        notifyStaffOfSubmission(ctx, info),
      ).catch((err: unknown) => logger?.error({ err, applicationId: id }, 'staff notify failed'));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });
  router.post(
    '/applications/:id/withdraw',
    handle(async (ctx, req) => {
      const { note } = withdrawSchema.parse(req.body ?? {});
      await withdrawApplication(ctx, idParam.parse(req.params).id, note);
      return null;
    }, 204),
  );
  router.post(
    '/applications/:id/messages',
    handle(
      async (ctx, req) => ({
        data: await addMessage(ctx, idParam.parse(req.params).id, {
          body: messageInputSchema.parse(req.body).body,
          internal: false,
        }),
      }),
      201,
    ),
  );

  router.get(
    '/documents',
    handle(async (ctx, req) => ({ data: await listDocuments(ctx, { studentId: me(req) }) })),
  );
  router.post(
    '/documents',
    rawBody,
    handle(async (ctx, req) => {
      const q = documentUploadQuerySchema.parse(req.query);
      return {
        data: await uploadDocument(ctx, files, {
          studentId: me(req),
          applicationId: q.applicationId,
          category: q.category,
          buffer: uploadedBuffer(req),
          fileName: fileNameOf(req),
        }),
      };
    }, 201),
  );
  router.get('/documents/:id/file', download(db, files));
  router.delete('/documents/:id', remove(db, files));

  return router;
};

/** إدارة الطلاب والطلبات: /api/v1/admin/{students,applications,documents} */
export const createApplicationsAdminRouter = (
  db: Db,
  jwtSecret: string,
  files?: FileStore,
): Router => {
  const router = Router();
  const handle = createHandle(db);
  const readStudents = requirePermission('students.read');
  const manageStudents = requirePermission('students.manage');
  const readApps = requirePermission('applications.read');
  const manageApps = requirePermission('applications.manage');
  router.use(
    ['/students', '/applications', '/documents'],
    createAuthenticate(db, jwtSecret),
    requireKind('staff'),
  );

  router.get(
    '/students',
    readStudents,
    handle(async (ctx, req) => {
      const q = adminStudentsQuerySchema.parse(req.query);
      const { rows, total } = await listStudents(ctx, q);
      return { data: rows, meta: { total, page: q.page, pageSize: q.pageSize } };
    }),
  );
  // دعوة طالب بالبريد: حساب بلا كلمة مرور حتى يقبل الدعوة
  router.post(
    '/students/invite',
    manageStudents,
    handle(
      async (ctx, req) => ({ data: await inviteStudent(ctx, inviteStudentSchema.parse(req.body)) }),
      201,
    ),
  );
  router.post(
    '/students/:id/invite',
    manageStudents,
    handle(async (ctx, req) => {
      await resendInvite(ctx, idParam.parse(req.params).id);
      return null;
    }, 204),
  );
  // تفعيل/تعطيل حساب الطالب: من شاشة الطلاب لا من شاشة الموظفين
  router.patch('/students/:id/status', manageStudents, async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const { status } = studentStatusSchema.parse(req.body);
      await withActor(db, actorOf(req), (ctx) => setStudentStatus(ctx, id, status));
      // بعد الالتزام: لا يبقى في الذاكرة المؤقتة ما قرأه طلب متزامن قبله
      invalidateAuthCache(id);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });
  router.get(
    '/students/:id',
    readStudents,
    handle(async (ctx, req) => ({ data: await getStudent(ctx, idParam.parse(req.params).id) })),
  );
  router.put(
    '/students/:id/profile',
    manageStudents,
    handle(async (ctx, req) => ({
      data: await saveProfile(
        ctx,
        idParam.parse(req.params).id,
        studentProfileSchema.parse(req.body),
      ),
    })),
  );
  // طلب نيابةً عن الطالب (يبدأ مقدَّماً)
  router.post(
    '/students/:id/applications',
    manageApps,
    handle(
      async (ctx, req) => ({
        data: await createApplication(
          ctx,
          idParam.parse(req.params).id,
          applicationInputSchema.parse(req.body),
        ),
      }),
      201,
    ),
  );
  router.post(
    '/students/:id/documents',
    manageApps,
    rawBody,
    handle(async (ctx, req) => {
      const q = documentUploadQuerySchema.parse(req.query);
      return {
        data: await uploadDocument(ctx, files, {
          studentId: idParam.parse(req.params).id,
          applicationId: q.applicationId,
          category: q.category,
          buffer: uploadedBuffer(req),
          fileName: fileNameOf(req),
        }),
      };
    }, 201),
  );

  router.get(
    '/applications',
    readApps,
    handle(async (ctx, req) => {
      const q = adminApplicationsQuerySchema.parse(req.query);
      const { rows, total, counts } = await listApplications(ctx, q);
      return { data: rows, meta: { total, counts, page: q.page, pageSize: q.pageSize } };
    }),
  );
  router.get(
    '/applications/assignees',
    manageApps,
    handle(async (ctx) => ({ data: await listAssignees(ctx) })),
  );
  router.get(
    '/applications/:id',
    readApps,
    handle(async (ctx, req) => ({ data: await getApplication(ctx, idParam.parse(req.params).id) })),
  );
  router.post(
    '/applications/:id/status',
    manageApps,
    handle(async (ctx, req) => {
      await changeStatus(ctx, idParam.parse(req.params).id, statusChangeSchema.parse(req.body));
      return null;
    }, 204),
  );
  // تفاصيل ما بعد القبول (العربون، CAS/CoE، التأشيرة)
  router.put(
    '/applications/:id/post-offer',
    manageApps,
    handle(async (ctx, req) => ({
      data: await savePostOffer(ctx, idParam.parse(req.params).id, postOfferSchema.parse(req.body)),
    })),
  );
  router.patch(
    '/applications/:id/assign',
    manageApps,
    handle(async (ctx, req) => {
      const { counselorId } = assignSchema.parse(req.body);
      await assignApplication(ctx, idParam.parse(req.params).id, counselorId);
      return null;
    }, 204),
  );
  router.post(
    '/applications/:id/messages',
    manageApps,
    handle(
      async (ctx, req) => ({
        data: await addMessage(
          ctx,
          idParam.parse(req.params).id,
          messageInputSchema.parse(req.body),
        ),
      }),
      201,
    ),
  );

  // قراءة المستند تكفيها إحدى صلاحيتي العرض
  const readDocs: RequestHandler = (req, _res, next) => {
    const p = req.auth?.permissions ?? [];
    if (p.includes('students.read') || p.includes('applications.read')) return next();
    next(new AppError('FORBIDDEN', 403, 'لا تملك صلاحية تنفيذ هذا الإجراء'));
  };
  router.get('/documents/:id/file', readDocs, download(db, files));
  router.delete('/documents/:id', manageApps, remove(db, files));

  return router;
};
