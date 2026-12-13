import { z } from 'zod';
import { PROGRAM_LEVELS, type ProgramLevel } from './catalog';

// ───────────── ملف الطالب ─────────────

export const GENDERS = ['male', 'female'] as const;
export type Gender = (typeof GENDERS)[number];

/** آخر مؤهل دراسي حصل عليه الطالب */
export const EDUCATION_LEVELS = ['high_school', 'diploma', 'bachelor', 'master', 'other'] as const;
export type EducationLevel = (typeof EDUCATION_LEVELS)[number];

export const ENGLISH_TESTS = ['ielts', 'toefl', 'pte', 'duolingo', 'none'] as const;
export type EnglishTest = (typeof ENGLISH_TESTS)[number];

const iso2 = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/);
const optText = (max: number) => z.string().trim().max(max).nullish();

/** الملف كاملاً قابل للتعديل؛ كل الحقول اختيارية عدا الاسم */
export const studentProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(200),
  phone: z.string().trim().max(30).nullish(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`);
      const year = d.getUTCFullYear();
      return !Number.isNaN(d.getTime()) && year >= 1940 && d.getTime() < Date.now();
    }, 'invalid date')
    .nullish(),
  gender: z.enum(GENDERS).nullish(),
  nationality: iso2.nullish(),
  residenceCountry: iso2.nullish(),
  city: optText(100),
  educationLevel: z.enum(EDUCATION_LEVELS).nullish(),
  institution: optText(200),
  gpa: optText(20),
  graduationYear: z.number().int().min(1960).max(2100).nullish(),
  englishTest: z.enum(ENGLISH_TESTS).nullish(),
  englishScore: z.number().min(0).max(200).nullish(),
  preferredLevel: z.enum(PROGRAM_LEVELS).nullish(),
  about: optText(2000),
});
export type StudentProfileInput = z.infer<typeof studentProfileSchema>;

export type StudentProfile = {
  userId: string;
  email: string;
  fullName: string;
  phone: string | null;
  dateOfBirth: string | null;
  gender: Gender | null;
  nationality: string | null;
  residenceCountry: string | null;
  city: string | null;
  educationLevel: EducationLevel | null;
  institution: string | null;
  gpa: string | null;
  graduationYear: number | null;
  englishTest: EnglishTest | null;
  englishScore: number | null;
  preferredLevel: ProgramLevel | null;
  about: string | null;
  createdAt: string;
};

/** الحقول اللازمة قبل تقديم أي طلب */
export const REQUIRED_PROFILE_FIELDS = [
  'phone',
  'dateOfBirth',
  'nationality',
  'educationLevel',
] as const satisfies readonly (keyof StudentProfile)[];

export const missingProfileFields = (p: Partial<StudentProfile> | null | undefined) =>
  REQUIRED_PROFILE_FIELDS.filter((f) => p?.[f] == null || p[f] === '');

// ───────────── الطلبات وحالاتها ─────────────

/** الترتيب هنا هو ترتيب العرض في التبويبات */
export const APPLICATION_STATUSES = [
  'draft',
  'submitted',
  'under_review',
  'action_required',
  'sent_to_university',
  'conditional_offer',
  'unconditional_offer',
  // ما بعد القبول (المرحلة 5ج)
  'deposit_paid',
  'cas_issued',
  'visa_in_progress',
  'visa_granted',
  'visa_refused',
  'enrolled',
  'rejected',
  'withdrawn',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** حالات منتهية: لا انتقال منها للطالب، والموظف يعيد فتح المرفوض فقط */
export const FINAL_STATUSES: readonly ApplicationStatus[] = ['enrolled', 'rejected', 'withdrawn'];

/** انتقالات الموظف المسموحة (يطابقها الخادم حرفياً) */
export const STAFF_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  draft: [],
  submitted: ['under_review', 'action_required', 'rejected', 'withdrawn'],
  under_review: ['action_required', 'sent_to_university', 'rejected', 'withdrawn'],
  action_required: ['under_review', 'rejected', 'withdrawn'],
  sent_to_university: [
    'conditional_offer',
    'unconditional_offer',
    'action_required',
    'rejected',
    'withdrawn',
  ],
  conditional_offer: ['unconditional_offer', 'action_required', 'rejected', 'withdrawn'],
  // العربون وCAS/CoE والتأشيرة اختيارية الترتيب جزئياً: بعض الجامعات بلا عربون، وبعض الطلاب بلا تأشيرة
  unconditional_offer: ['deposit_paid', 'cas_issued', 'enrolled', 'rejected', 'withdrawn'],
  deposit_paid: ['cas_issued', 'enrolled', 'withdrawn'],
  cas_issued: ['visa_in_progress', 'enrolled', 'withdrawn'],
  visa_in_progress: ['visa_granted', 'visa_refused', 'withdrawn'],
  visa_granted: ['enrolled', 'withdrawn'],
  // بعد الرفض: إعادة التقديم، أو CAS/CoE جديد قبلها
  visa_refused: ['visa_in_progress', 'cas_issued', 'withdrawn'],
  enrolled: [],
  rejected: ['under_review'],
  withdrawn: [],
};

/** إجراءات الطالب: تقديم المسودة أو إعادة التقديم بعد طلب الاستكمال، والسحب قبل النهاية */
export const studentCanSubmit = (s: ApplicationStatus) => s === 'draft' || s === 'action_required';
export const studentCanWithdraw = (s: ApplicationStatus) =>
  s !== 'draft' && !FINAL_STATUSES.includes(s);
export const studentCanEdit = (s: ApplicationStatus) => s === 'draft';

export const canStaffMove = (from: ApplicationStatus, to: ApplicationStatus) =>
  STAFF_TRANSITIONS[from].includes(to);

/** أقصى عدد للطلبات المفتوحة لكل طالب */
export const MAX_OPEN_APPLICATIONS = 10;

const thisYear = () => new Date().getUTCFullYear();
const intake = {
  intakeYear: z
    .number()
    .int()
    .refine((y) => y >= thisYear() && y <= thisYear() + 3, 'intake year out of range'),
  intakeMonth: z.number().int().min(1).max(12),
};

export const applicationInputSchema = z.object({
  programId: z.string().uuid(),
  ...intake,
  statement: optText(5000),
});
export type ApplicationInput = z.infer<typeof applicationInputSchema>;

export const applicationUpdateSchema = z
  .object({ ...intake, statement: optText(5000) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type ApplicationUpdate = z.infer<typeof applicationUpdateSchema>;

export const statusChangeSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  /** ملاحظة تظهر للطالب في سجل الطلب */
  note: optText(2000),
});
export type StatusChangeInput = z.infer<typeof statusChangeSchema>;

export const assignSchema = z.object({ counselorId: z.string().uuid().nullable() });
export type AssignInput = z.infer<typeof assignSchema>;

export const messageInputSchema = z.object({
  body: z.string().trim().min(1).max(5000),
  /** ملاحظة داخلية للموظفين فقط؛ يتجاهلها الخادم من الطالب */
  internal: z.boolean().default(false),
});
export type MessageInput = z.infer<typeof messageInputSchema>;

const page = z.coerce.number().int().min(1).max(10_000).default(1);
const pageSize = z.coerce.number().int().min(1).max(100).default(25);
const search = z.string().trim().max(100).optional();

export const adminApplicationsQuerySchema = z.object({
  search,
  status: z.enum(APPLICATION_STATUSES).optional(),
  /** "me" = المسندة إليّ، "none" = غير مسندة */
  counselor: z.union([z.literal('me'), z.literal('none'), z.string().uuid()]).optional(),
  studentId: z.string().uuid().optional(),
  page,
  pageSize,
});
export type AdminApplicationsQuery = z.infer<typeof adminApplicationsQuerySchema>;

export const adminStudentsQuerySchema = z.object({
  search,
  /** "requested" = طلبوا حذف بياناتهم ولم تُمسح بعد */
  erasure: z.literal('requested').optional(),
  page,
  pageSize,
});
export type AdminStudentsQuery = z.infer<typeof adminStudentsQuerySchema>;

/** لقطة التخصص وقت التقديم: تبقى صحيحة ولو أُلغي نشر التخصص أو عُدّل */
export type ProgramSnapshot = {
  programId: string | null;
  programNameAr: string;
  programNameEn: string;
  programLevel: ProgramLevel;
  universityNameAr: string;
  universityNameEn: string;
  countryCode: string;
};

export type ApplicationRow = ProgramSnapshot & {
  id: string;
  reference: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  status: ApplicationStatus;
  intakeYear: number;
  intakeMonth: number;
  counselorId: string | null;
  counselorName: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ApplicationEvent = {
  id: string;
  actorName: string;
  actorKind: string;
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
  note: string | null;
  createdAt: string;
};

export type ApplicationMessage = {
  id: string;
  authorId: string | null;
  authorName: string;
  authorKind: 'staff' | 'student';
  body: string;
  internal: boolean;
  createdAt: string;
};

export type ApplicationDetail = ApplicationRow & {
  statement: string | null;
  /** تفاصيل ما بعد القبول (null حتى يدخلها الموظف) */
  postOffer: PostOffer | null;
  events: ApplicationEvent[];
  messages: ApplicationMessage[];
  documents: DocumentRow[];
};

export type StudentRow = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  nationality: string | null;
  status: 'active' | 'disabled';
  applicationCount: number;
  createdAt: string;
  /** طلب الطالب حذف بياناته (لم يُنفَّذ بعد) */
  erasureRequestedAt: string | null;
  /** مُسحت بياناته الشخصية: الصف شاهد مجهول للتقارير */
  erasedAt: string | null;
};

export type StudentDetail = {
  /** حالة الحساب: البريد مؤكَّد، ودعوة لم تُقبل بعد */
  account: {
    status: 'active' | 'disabled';
    emailVerified: boolean;
    invitePending: boolean;
    erasureRequestedAt: string | null;
    erasedAt: string | null;
  };
  profile: StudentProfile;
  applications: ApplicationRow[];
  documents: DocumentRow[];
};

export type Assignee = { id: string; fullName: string };

// ───────────── المستندات ─────────────

export const DOCUMENT_CATEGORIES = [
  'passport',
  'photo',
  'transcript',
  'certificate',
  'english_test',
  'cv',
  'personal_statement',
  'recommendation',
  'offer_letter',
  'deposit_receipt',
  'cas_coe',
  'visa',
  'other',
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

/** الأنواع المسموحة تُفحص من توقيع البايتات على الخادم، لا من ترويسة المتصفح */
export const DOCUMENT_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type DocumentMime = (typeof DOCUMENT_MIME_TYPES)[number];
export const DOCUMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
/** أقصى عدد مستندات لكل طالب */
export const MAX_DOCUMENTS_PER_STUDENT = 60;

export const documentUploadQuerySchema = z.object({
  category: z.enum(DOCUMENT_CATEGORIES),
  applicationId: z.string().uuid().optional(),
});
export type DocumentUploadQuery = z.infer<typeof documentUploadQuerySchema>;

export type DocumentRow = {
  id: string;
  studentId: string;
  applicationId: string | null;
  category: DocumentCategory;
  originalName: string;
  mimeType: DocumentMime;
  sizeBytes: number;
  uploadedByKind: 'staff' | 'student';
  uploadedByName: string;
  /** الطالب يحذف ما رفعه بنفسه فقط */
  canDelete: boolean;
  createdAt: string;
};

// ───────────── ما بعد القبول (المرحلة 5ج) ─────────────

/** مراحل المتابعة بالترتيب (للعرض كخطوات) */
export const POST_OFFER_STEPS = [
  'unconditional_offer',
  'deposit_paid',
  'cas_issued',
  'visa_in_progress',
  'visa_granted',
  'enrolled',
] as const satisfies readonly ApplicationStatus[];

/** الحالات التي تُعرض فيها بطاقة المتابعة ويُسمح بتعديل تفاصيلها */
export const POST_OFFER_STATUSES: readonly ApplicationStatus[] = [
  'conditional_offer',
  'unconditional_offer',
  'deposit_paid',
  'cas_issued',
  'visa_in_progress',
  'visa_granted',
  'visa_refused',
  'enrolled',
];
export const isPostOfferStatus = (s: ApplicationStatus) => POST_OFFER_STATUSES.includes(s);

/** ترتيب الخطوة الحالية في POST_OFFER_STEPS (رفض التأشيرة يقف عند خطوة التأشيرة) */
export const postOfferStepIndex = (s: ApplicationStatus): number => {
  if (s === 'visa_refused') return POST_OFFER_STEPS.indexOf('visa_in_progress');
  return (POST_OFFER_STEPS as readonly string[]).indexOf(s);
};

export const DEPOSIT_CURRENCIES = ['GBP', 'AUD', 'NZD', 'USD', 'EUR'] as const;
export type DepositCurrency = (typeof DEPOSIT_CURRENCIES)[number];

/** CAS لبريطانيا، وCoE لأستراليا، والاسم العام لغيرهما */
export const casKind = (countryCode: string): 'cas' | 'coe' | 'casCoe' =>
  countryCode === 'GB' ? 'cas' : countryCode === 'AU' ? 'coe' : 'casCoe';

/** قبل كم يوم من موعد العربون يُرسل التذكير */
export const DEPOSIT_REMINDER_DAYS = 3;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    const y = d.getUTCFullYear();
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) && y >= 2000 && y <= 2100;
  }, 'invalid date');
const refCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{1,40}$/);
const opt = <T extends z.ZodTypeAny>(s: T) =>
  z.preprocess((v) => (v === '' ? null : v), s.nullish());

export const postOfferSchema = z
  .object({
    depositAmount: opt(z.number().min(0).max(1_000_000)),
    depositCurrency: opt(z.enum(DEPOSIT_CURRENCIES)),
    depositDueOn: opt(isoDate),
    depositPaidOn: opt(isoDate),
    casNumber: opt(refCode),
    casIssuedOn: opt(isoDate),
    visaReference: opt(refCode),
    visaAppliedOn: opt(isoDate),
    visaBiometricsOn: opt(isoDate),
    visaDecisionOn: opt(isoDate),
  })
  .refine((v) => (v.depositAmount == null) === (v.depositCurrency == null), {
    message: 'amount and currency go together',
    path: ['depositCurrency'],
  });
export type PostOfferInput = z.infer<typeof postOfferSchema>;

export type PostOffer = {
  depositAmount: number | null;
  depositCurrency: DepositCurrency | null;
  depositDueOn: string | null;
  depositPaidOn: string | null;
  casNumber: string | null;
  casIssuedOn: string | null;
  visaReference: string | null;
  visaAppliedOn: string | null;
  visaBiometricsOn: string | null;
  visaDecisionOn: string | null;
  updatedAt: string;
};
