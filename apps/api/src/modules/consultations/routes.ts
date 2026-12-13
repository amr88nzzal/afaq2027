import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  BRAND_NAME,
  adminInquiriesQuerySchema,
  adminMeetingsQuerySchema,
  availabilityInputSchema,
  inquiryNoteSchema,
  inquiryUpdateSchema,
  meetingCancelSchema,
  meetingInputSchema,
  meetingOutcomeSchema,
  meetingUpdateSchema,
  portalBookingSchema,
  publicInquirySchema,
  slotsQuerySchema,
  staffInquirySchema,
  timeOffInputSchema,
  type Lang,
} from '@afaq/shared';
import type { Db } from '../../db/index.js';
import { withActor, type Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { actorOf, createAuthenticate, requireKind, requirePermission } from '../identity/index.js';
import { createRateLimit } from '../identity/rate-limit.js';
import { buildIcs } from '../notifications/ics.js';
import {
  addInquiryNote,
  checkFormToken,
  convertInquiry,
  createStaffInquiry,
  getInquiry,
  issueFormToken,
  listInquiries,
  submitPublicInquiry,
  updateInquiry,
} from './inquiries.js';
import {
  addTimeOff,
  bookSlot,
  cancelMeeting,
  cancelMyMeeting,
  createMeeting,
  deleteTimeOff,
  freeSlots,
  getAvailability,
  getMeeting,
  listCounselors,
  listMeetings,
  listMyMeetings,
  listTimeOff,
  meetingForIcs,
  notifyMeeting,
  saveAvailability,
  setMeetingOutcome,
  timeOffOwner,
  toMeetingRow,
  updateMeeting,
} from './meetings.js';

const idParam = z.object({ id: z.string().uuid() });
const counselorQuery = z.object({ counselorId: z.string().uuid().optional() });
const meetingsFilter = z.object({
  studentId: z.string().uuid().optional(),
});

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

export type ConsultationsOptions = {
  /** حدود معدّل النموذج العام (تُرخى في الاختبارات) */
  publicRateLimit?: { windowMs: number; max: number };
};

/** المسارات العامة: /api/v1/public/* (زائر بلا حساب) */
export const createPublicConsultationsRouter = (
  db: Db,
  formSecret: string,
  opts: ConsultationsOptions = {},
): Router => {
  const router = Router();
  const submitLimit = createRateLimit(opts.publicRateLimit ?? { windowMs: 3_600_000, max: 10 });
  const readLimit = createRateLimit({ windowMs: 60_000, max: 120 });

  router.get('/inquiries/form-token', readLimit, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ data: { token: issueFormToken(formSecret) } });
  });

  router.get('/consultations/slots', readLimit, async (req, res, next) => {
    try {
      const q = slotsQuerySchema.parse(req.query);
      const data = await withActor(db, { kind: 'anonymous', requestId: req.requestId }, (ctx) =>
        freeSlots(ctx, { from: q.from, days: q.days }),
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/inquiries', submitLimit, async (req, res, next) => {
    try {
      const input = publicInquirySchema.parse(req.body);
      // حقل الفخ ممتلئ: ردّ نجاح شكلي بلا حفظ ولا بريد (لا نكشف للروبوت أنه كُشف)
      if (input.website) {
        res.status(201).json({ data: { received: true, meeting: null } });
        return;
      }
      if (!checkFormToken(formSecret, input.formToken)) {
        throw new AppError('INVALID_FORM', 400, 'انتهت صلاحية النموذج، أعد تحميل الصفحة');
      }
      const data = await submitPublicInquiry(db, input, {
        requestId: req.requestId,
        ip: req.ip,
      });
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  });

  return router;
};

/** ملف ics للتنزيل بلغة الطلب */
const sendIcs = (
  res: Parameters<RequestHandler>[1],
  m: Awaited<ReturnType<typeof meetingForIcs>>,
  lang: Lang,
) => {
  const brand = BRAND_NAME[lang];
  const summary = lang === 'ar' ? `استشارة ${brand}` : `${brand} consultation`;
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="consultation.ics"');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(
    buildIcs({
      uid: m.id,
      sequence: m.sequence,
      startsAt: m.startsAt,
      endsAt: m.endsAt,
      summary,
      description: m.topic ?? undefined,
      url: m.meetingUrl,
      cancelled: m.status === 'cancelled',
    }),
  );
};
const langOf = (req: Request): Lang => (req.query['lang'] === 'en' ? 'en' : 'ar');

/** بوابة الطالب: /api/v1/portal/meetings */
export const createPortalMeetingsRouter = (db: Db, jwtSecret: string): Router => {
  const router = Router();
  const handle = createHandle(db);
  router.use('/meetings', createAuthenticate(db, jwtSecret), requireKind('student'));

  router.get(
    '/meetings',
    handle(async (ctx) => ({ data: await listMyMeetings(ctx) })),
  );
  router.get(
    '/meetings/slots',
    handle(async (ctx, req) => {
      const q = slotsQuerySchema.parse(req.query);
      return { data: await freeSlots(ctx, { from: q.from, days: q.days }) };
    }),
  );
  router.post(
    '/meetings',
    handle(async (ctx, req) => {
      const input = portalBookingSchema.parse(req.body);
      const me = req.auth!.userId;
      // المستشار المسند لآخر طلب للطالب أولاً إن كان متاحاً في الوقت نفسه
      const preferred = await ctx.trx
        .selectFrom('applications')
        .select('counselorId')
        .where('studentId', '=', me)
        .where('counselorId', 'is not', null)
        .orderBy('updatedAt', 'desc')
        .executeTakeFirst();
      const m = await bookSlot(ctx, {
        startsAt: input.startsAt,
        studentId: me,
        bookedBy: 'student',
        attendeeTimezone: input.timezone,
        topic: input.topic,
        preferredCounselorId: preferred?.counselorId ?? null,
      });
      await notifyMeeting(ctx, m, 'meeting_scheduled', { counselor: true });
      return { data: toMeetingRow(m) };
    }, 201),
  );
  router.post(
    '/meetings/:id/cancel',
    handle(async (ctx, req) => {
      const { reason } = meetingCancelSchema.parse(req.body ?? {});
      await cancelMyMeeting(ctx, idParam.parse(req.params).id, reason);
      return null;
    }, 204),
  );
  router.get('/meetings/:id/ics', async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const m = await withActor(db, actorOf(req), (ctx) => meetingForIcs(ctx, id));
      sendIcs(res, m, langOf(req));
    } catch (err) {
      next(err);
    }
  });
  return router;
};

/** الإدارة: /api/v1/admin/{inquiries,meetings} */
export const createConsultationsAdminRouter = (db: Db, jwtSecret: string): Router => {
  const router = Router();
  const handle = createHandle(db);
  const readInquiries = requirePermission('inquiries.read');
  const manageInquiries = requirePermission('inquiries.manage');
  const manageMeetings = requirePermission('meetings.manage');
  const manageStudents = requirePermission('students.manage');
  router.use(['/inquiries', '/meetings'], createAuthenticate(db, jwtSecret), requireKind('staff'));

  /** إدارة أوقات مستشار آخر تحتاج users.manage؛ أوقاتك تكفيها meetings.manage */
  const counselorFor = (req: Request, requested?: string): string => {
    const me = req.auth!.userId;
    if (!requested || requested === me) return me;
    if (!req.auth!.permissions.includes('users.manage')) {
      throw new AppError('FORBIDDEN', 403, 'لا تملك صلاحية تنفيذ هذا الإجراء', {
        required: 'users.manage',
      });
    }
    return requested;
  };

  // ── الاستفسارات ──
  router.get(
    '/inquiries',
    readInquiries,
    handle(async (ctx, req) => {
      const q = adminInquiriesQuerySchema.parse(req.query);
      const { rows, total, counts } = await listInquiries(ctx, q);
      return { data: rows, meta: { total, counts, page: q.page, pageSize: q.pageSize } };
    }),
  );
  router.post(
    '/inquiries',
    manageInquiries,
    handle(
      async (ctx, req) => ({
        data: await createStaffInquiry(ctx, staffInquirySchema.parse(req.body)),
      }),
      201,
    ),
  );
  router.get(
    '/inquiries/:id',
    readInquiries,
    handle(async (ctx, req) => ({ data: await getInquiry(ctx, idParam.parse(req.params).id) })),
  );
  router.patch(
    '/inquiries/:id',
    manageInquiries,
    handle(async (ctx, req) => {
      await updateInquiry(ctx, idParam.parse(req.params).id, inquiryUpdateSchema.parse(req.body));
      return null;
    }, 204),
  );
  router.post(
    '/inquiries/:id/notes',
    manageInquiries,
    handle(async (ctx, req) => {
      await addInquiryNote(
        ctx,
        idParam.parse(req.params).id,
        inquiryNoteSchema.parse(req.body).body,
      );
      return null;
    }, 204),
  );
  router.post(
    '/inquiries/:id/convert',
    manageInquiries,
    manageStudents,
    handle(async (ctx, req) => ({ data: await convertInquiry(ctx, idParam.parse(req.params).id) })),
  );

  // ── الاجتماعات ──
  router.get(
    '/meetings',
    manageMeetings,
    handle(async (ctx, req) => {
      const q = adminMeetingsQuerySchema.parse(req.query);
      const { studentId } = meetingsFilter.parse(req.query);
      const { rows, total } = await listMeetings(ctx, { ...q, studentId });
      return { data: rows, meta: { total, page: q.page, pageSize: q.pageSize } };
    }),
  );
  router.get(
    '/meetings/counselors',
    manageMeetings,
    handle(async (ctx) => ({ data: await listCounselors(ctx) })),
  );
  router.get(
    '/meetings/availability',
    manageMeetings,
    handle(async (ctx, req) => {
      const id = counselorFor(req, counselorQuery.parse(req.query).counselorId);
      return { data: await getAvailability(ctx, id) };
    }),
  );
  router.put(
    '/meetings/availability',
    manageMeetings,
    handle(async (ctx, req) => {
      const input = availabilityInputSchema.parse(req.body);
      return { data: await saveAvailability(ctx, counselorFor(req, input.counselorId), input) };
    }),
  );
  router.get(
    '/meetings/time-off',
    manageMeetings,
    handle(async (ctx, req) => {
      const id = counselorFor(req, counselorQuery.parse(req.query).counselorId);
      return { data: await listTimeOff(ctx, id) };
    }),
  );
  router.post(
    '/meetings/time-off',
    manageMeetings,
    handle(async (ctx, req) => {
      const input = timeOffInputSchema.parse(req.body);
      return { data: await addTimeOff(ctx, counselorFor(req, input.counselorId), input) };
    }, 201),
  );
  router.delete(
    '/meetings/time-off/:id',
    manageMeetings,
    handle(async (ctx, req) => {
      const { id } = idParam.parse(req.params);
      counselorFor(req, await timeOffOwner(ctx, id));
      await deleteTimeOff(ctx, id);
      return null;
    }, 204),
  );
  router.post(
    '/meetings',
    manageMeetings,
    handle(
      async (ctx, req) => ({ data: await createMeeting(ctx, meetingInputSchema.parse(req.body)) }),
      201,
    ),
  );
  router.get(
    '/meetings/:id',
    manageMeetings,
    handle(async (ctx, req) => ({ data: await getMeeting(ctx, idParam.parse(req.params).id) })),
  );
  router.patch(
    '/meetings/:id',
    manageMeetings,
    handle(async (ctx, req) => ({
      data: await updateMeeting(
        ctx,
        idParam.parse(req.params).id,
        meetingUpdateSchema.parse(req.body),
      ),
    })),
  );
  router.post(
    '/meetings/:id/cancel',
    manageMeetings,
    handle(async (ctx, req) => {
      const { reason } = meetingCancelSchema.parse(req.body ?? {});
      await cancelMeeting(ctx, idParam.parse(req.params).id, reason);
      return null;
    }, 204),
  );
  router.post(
    '/meetings/:id/outcome',
    manageMeetings,
    handle(async (ctx, req) => {
      const { status } = meetingOutcomeSchema.parse(req.body);
      await setMeetingOutcome(ctx, idParam.parse(req.params).id, status);
      return null;
    }, 204),
  );
  router.get('/meetings/:id/ics', manageMeetings, async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const m = await withActor(db, actorOf(req), (ctx) => meetingForIcs(ctx, id));
      sendIcs(res, m, langOf(req));
    } catch (err) {
      next(err);
    }
  });

  return router;
};
