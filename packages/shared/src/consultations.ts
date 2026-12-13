import { z } from 'zod';
import { PROGRAM_LEVELS, type ProgramLevel } from './catalog';

// ───────────── الاستفسارات (زوار بلا حساب) ─────────────

export const INQUIRY_STATUSES = ['new', 'contacted', 'qualified', 'converted', 'closed'] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];
/** الحالات المفتوحة: رسالة جديدة من البريد نفسه تُلحق بها بدل استفسار مكرر */
export const OPEN_INQUIRY_STATUSES: readonly InquiryStatus[] = ['new', 'contacted', 'qualified'];

export const INQUIRY_CLOSE_REASONS = ['not_interested', 'unreachable', 'spam', 'other'] as const;
export type InquiryCloseReason = (typeof INQUIRY_CLOSE_REASONS)[number];

export const INQUIRY_SOURCES = ['contact_form', 'booking', 'staff'] as const;
export type InquirySource = (typeof INQUIRY_SOURCES)[number];

/** وجهات الدراسة المعروضة في النموذج العام */
export const DESTINATIONS = ['GB', 'AU', 'NZ'] as const;

// ───────────── المواعيد والاجتماعات ─────────────

export const MEETING_STATUSES = ['scheduled', 'completed', 'cancelled', 'no_show'] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

/** مدة الاستشارة التي يحجزها الزائر أو الطالب بنفسه */
export const BOOKING_MINUTES = 30;
/** المدد التي يختارها الموظف عند الجدولة اليدوية */
export const MEETING_DURATIONS = [15, 30, 45, 60, 90] as const;
/** أقل مهلة قبل موعد يحجزه الزائر أو الطالب (ساعات)، وأبعد يوم متاح */
export const MIN_BOOKING_NOTICE_HOURS = 12;
export const MAX_BOOKING_DAYS = 30;
/** المنطقة الزمنية الافتراضية للعرض حين لا يُعرف غيرها */
export const DEFAULT_TIMEZONE = 'Asia/Riyadh';

/** منطقة زمنية IANA صالحة (يتحقق منها Intl في المتصفح وNode معاً) */
export const isValidTimeZone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz) || tz === 'UTC';
  } catch {
    return false;
  }
};
const timezone = z.string().trim().max(60).refine(isValidTimeZone, 'invalid time zone');

const email = z.string().trim().toLowerCase().email().max(254);
const iso2 = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/);
const isoDateTime = z.string().datetime({ offset: true });
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
/** رابط الاجتماع: https فقط (Zoom، Meet، Teams...) */
export const meetingUrlSchema = z
  .string()
  .trim()
  .max(500)
  .url()
  .refine((v) => v.startsWith('https://'), 'https only');

/**
 * النموذج العام: استفسار مع حجز موعد اختياري. website حقل فخ (honeypot) مخفي:
 * أي قيمة فيه = روبوت، وformToken يثبت أن النموذج فُتح قبل ثوانٍ على الأقل.
 */
export const publicInquirySchema = z.object({
  fullName: z.string().trim().min(2).max(200),
  email,
  phone: optText(30),
  residenceCountry: iso2.nullish(),
  destination: z.enum(DESTINATIONS).nullish(),
  studyLevel: z.enum(PROGRAM_LEVELS).nullish(),
  message: optText(2000),
  /** بداية الموعد المختار من /public/consultations/slots */
  slot: isoDateTime.nullish(),
  timezone: timezone.nullish(),
  locale: z.enum(['ar', 'en']).default('ar'),
  acceptPrivacy: z.literal(true),
  website: z.string().max(200).optional(),
  formToken: z.string().max(200),
});
export type PublicInquiryInput = z.infer<typeof publicInquirySchema>;
export type PublicInquiryResult = {
  received: true;
  meeting: { startsAt: string; endsAt: string } | null;
};
export type FormToken = { token: string };

/** استفسار يسجّله الموظف (مكالمة، واتساب...) */
export const staffInquirySchema = z.object({
  fullName: z.string().trim().min(2).max(200),
  email,
  phone: optText(30),
  residenceCountry: iso2.nullish(),
  destination: z.enum(DESTINATIONS).nullish(),
  studyLevel: z.enum(PROGRAM_LEVELS).nullish(),
  message: optText(2000),
  locale: z.enum(['ar', 'en']).default('ar'),
});
export type StaffInquiryInput = z.infer<typeof staffInquirySchema>;

export const inquiryUpdateSchema = z
  .object({
    status: z.enum(INQUIRY_STATUSES).exclude(['converted']).optional(),
    closeReason: z.enum(INQUIRY_CLOSE_REASONS).nullish(),
    assignedTo: z.string().uuid().nullish(),
  })
  .refine((v) => v.status !== 'closed' || !!v.closeReason, {
    message: 'close reason required',
    path: ['closeReason'],
  });
export type InquiryUpdate = z.infer<typeof inquiryUpdateSchema>;

export const inquiryNoteSchema = z.object({ body: z.string().trim().min(1).max(2000) });

const page = z.coerce.number().int().min(1).default(1);
const pageSize = z.coerce.number().int().min(1).max(100).default(25);
export const adminInquiriesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(INQUIRY_STATUSES).optional(),
  assigned: z.enum(['me', 'none']).optional(),
  page,
  pageSize,
});
export type AdminInquiriesQuery = z.infer<typeof adminInquiriesQuerySchema>;

export type InquiryRow = {
  id: string;
  reference: string;
  fullName: string;
  email: string;
  phone: string | null;
  residenceCountry: string | null;
  destination: string | null;
  studyLevel: ProgramLevel | null;
  source: InquirySource;
  status: InquiryStatus;
  closeReason: InquiryCloseReason | null;
  assignedTo: string | null;
  assignedName: string | null;
  studentId: string | null;
  nextMeetingAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InquiryNote = {
  id: string;
  authorName: string;
  /** null = رسالة الزائر نفسه من النموذج العام */
  authorId: string | null;
  body: string;
  createdAt: string;
};

export type InquiryDetail = InquiryRow & {
  message: string | null;
  locale: 'ar' | 'en';
  timezone: string | null;
  notes: InquiryNote[];
  meetings: MeetingRow[];
  /** البريد نفسه لحساب طالب قائم: التحويل يربطه بدل الدعوة */
  existingStudentId: string | null;
};

// ───────────── الاجتماعات ─────────────

export type MeetingRow = {
  id: string;
  counselorId: string;
  counselorName: string;
  studentId: string | null;
  inquiryId: string | null;
  attendeeName: string;
  startsAt: string;
  endsAt: string;
  meetingUrl: string | null;
  topic: string | null;
  status: MeetingStatus;
  cancelReason: string | null;
  bookedBy: 'visitor' | 'student' | 'staff';
  createdAt: string;
};

export const meetingInputSchema = z
  .object({
    counselorId: z.string().uuid(),
    studentId: z.string().uuid().nullish(),
    inquiryId: z.string().uuid().nullish(),
    startsAt: isoDateTime,
    durationMinutes: z.coerce
      .number()
      .int()
      .refine((n) => (MEETING_DURATIONS as readonly number[]).includes(n)),
    meetingUrl: meetingUrlSchema.nullish(),
    topic: optText(200),
  })
  .refine((v) => !!v.studentId !== !!v.inquiryId, {
    message: 'student or inquiry',
    path: ['studentId'],
  });
export type MeetingInput = z.infer<typeof meetingInputSchema>;

export const meetingUpdateSchema = z.object({
  counselorId: z.string().uuid().optional(),
  startsAt: isoDateTime.optional(),
  durationMinutes: z.coerce
    .number()
    .int()
    .refine((n) => (MEETING_DURATIONS as readonly number[]).includes(n))
    .optional(),
  meetingUrl: meetingUrlSchema.nullish(),
  topic: optText(200),
});
export type MeetingUpdate = z.infer<typeof meetingUpdateSchema>;

export const meetingCancelSchema = z.object({ reason: optText(500) });
export const meetingOutcomeSchema = z.object({ status: z.enum(['completed', 'no_show']) });

export const adminMeetingsQuerySchema = z.object({
  scope: z.enum(['upcoming', 'past']).default('upcoming'),
  counselor: z.enum(['me', 'all']).default('all'),
  page,
  pageSize,
});
export type AdminMeetingsQuery = z.infer<typeof adminMeetingsQuerySchema>;

/** حجز الطالب من البوابة */
export const portalBookingSchema = z.object({
  startsAt: isoDateTime,
  topic: optText(200),
  timezone: timezone.nullish(),
});
export type PortalBookingInput = z.infer<typeof portalBookingSchema>;

export const slotsQuerySchema = z.object({
  from: isoDateTime.optional(),
  days: z.coerce.number().int().min(1).max(MAX_BOOKING_DAYS).default(14),
});
export type Slot = { startsAt: string; endsAt: string };

// ───────────── أوقات المستشار ─────────────

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const availabilityRuleSchema = z
  .object({
    /** 0 = الأحد ... 6 = السبت (كما في getDay) */
    weekday: z.number().int().min(0).max(6),
    startTime: time,
    endTime: time,
  })
  .refine((r) => r.endTime > r.startTime, { message: 'end after start', path: ['endTime'] });
export type AvailabilityRule = z.infer<typeof availabilityRuleSchema>;

export const availabilityInputSchema = z.object({
  counselorId: z.string().uuid().optional(),
  timezone,
  rules: z.array(availabilityRuleSchema).max(50),
});
export type AvailabilityInput = z.infer<typeof availabilityInputSchema>;
export type Availability = {
  counselorId: string;
  timezone: string | null;
  rules: AvailabilityRule[];
};

export const timeOffInputSchema = z
  .object({
    counselorId: z.string().uuid().optional(),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    note: optText(200),
  })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), {
    message: 'end after start',
    path: ['endsAt'],
  });
export type TimeOffInput = z.infer<typeof timeOffInputSchema>;
export type TimeOff = { id: string; startsAt: string; endsAt: string; note: string | null };

export type Counselor = { id: string; fullName: string; hasAvailability: boolean };

/** تداخل الفترات المتقاطعة في يوم واحد مرفوض */
export const overlappingRules = (rules: AvailabilityRule[]): boolean =>
  rules.some((a, i) =>
    rules.some(
      (b, j) =>
        j > i && a.weekday === b.weekday && a.startTime < b.endTime && b.startTime < a.endTime,
    ),
  );
