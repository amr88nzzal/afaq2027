import { z } from 'zod';

/** الدول التي تغطيها الوكالة عند البدء (تُزرع في الترحيل) */
export const SEED_COUNTRIES = ['GB', 'AU', 'NZ'] as const;

/** المراحل الدراسية؛ الترتيب هنا هو ترتيب العرض */
export const PROGRAM_LEVELS = ['foundation', 'diploma', 'bachelor', 'master', 'phd'] as const;
export type ProgramLevel = (typeof PROGRAM_LEVELS)[number];

/** مجالات الدراسة (تسمياتها في i18n: catalog.fields.*) */
export const STUDY_FIELDS = [
  'business',
  'engineering',
  'computing',
  'medicine',
  'health',
  'law',
  'science',
  'social_sciences',
  'arts',
  'education',
  'architecture',
  'hospitality',
  'other',
] as const;
export type StudyField = (typeof STUDY_FIELDS)[number];

export const STUDY_MODES = ['full_time', 'part_time', 'online'] as const;
export type StudyMode = (typeof STUDY_MODES)[number];

export const CURRENCIES = ['GBP', 'AUD', 'NZD', 'USD', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** يحوّل الاسم الإنجليزي إلى معرّف رابط: "University of Leeds" ← "university-of-leeds" */
export const slugify = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/g, '');

const name = z.string().trim().min(1).max(200);
/** نص اختياري؛ الخادم يخزّن الفارغ null (بلا تحويل هنا كي لا يظهر المفتاح الغائب في التعديل) */
const optText = (max: number) => z.string().trim().max(max).nullish();
const slug = z.string().trim().toLowerCase().max(120).regex(SLUG_RE);
const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .url()
  .refine((v) => /^https?:\/\//i.test(v), { message: 'http(s) only' });

export const countryInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
  nameAr: name,
  nameEn: name,
  currency: z.enum(CURRENCIES),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});
export type CountryInput = z.infer<typeof countryInputSchema>;
// الرمز ثابت بعد الإنشاء لأنه مرجع الجامعات؛ التعديل بلا قيم افتراضية
export const countryUpdateSchema = z
  .object({
    nameAr: name,
    nameEn: name,
    currency: z.enum(CURRENCIES),
    isActive: z.boolean(),
    sortOrder: z.number().int().min(0).max(1000),
  })
  .partial();
export type CountryUpdate = z.infer<typeof countryUpdateSchema>;

const universityFields = z.object({
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
  /** اختياري: يُشتق من الاسم الإنجليزي إن غاب */
  slug: slug.optional(),
  nameAr: name,
  nameEn: name,
  cityAr: optText(100),
  cityEn: optText(100),
  website: httpsUrl.or(z.literal('')).nullish(),
  descriptionAr: optText(5000),
  descriptionEn: optText(5000),
  worldRanking: z.number().int().min(1).max(5000).nullish(),
  /** الشعار من مكتبة الوسائط */
  logoMediaId: z.string().uuid().nullish(),
  /** صورة حقيقية للحرم من مكتبة الوسائط (يُفضَّل من المواد الإعلامية الرسمية للجامعة) */
  coverMediaId: z.string().uuid().nullish(),
  isPublished: z.boolean(),
  isFeatured: z.boolean(),
});
export const universityInputSchema = universityFields.extend({
  isPublished: z.boolean().default(false),
  isFeatured: z.boolean().default(false),
});
export type UniversityInput = z.infer<typeof universityInputSchema>;
// التعديل جزئي وبلا قيم افتراضية: المفتاح الغائب لا يُلمس
export const universityUpdateSchema = universityFields
  .extend({ slug })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type UniversityUpdate = z.infer<typeof universityUpdateSchema>;

const programBase = z.object({
  slug: slug.optional(),
  nameAr: name,
  nameEn: name,
  level: z.enum(PROGRAM_LEVELS),
  field: z.enum(STUDY_FIELDS),
  studyMode: z.enum(STUDY_MODES),
  durationMonths: z.number().int().min(1).max(120).nullish(),
  /** أشهر بدء الدراسة 1..12 بلا تكرار */
  intakes: z.array(z.number().int().min(1).max(12)).max(12),
  tuitionFee: z.number().int().min(0).max(1_000_000).nullish(),
  currency: z.enum(CURRENCIES).nullish(),
  ieltsOverall: z.number().min(4).max(9).multipleOf(0.5).nullish(),
  /** أدنى معدل تقريبي بالنسبة المئوية لآخر شهادة (لأداة اقتراح التخصصات) */
  minGradePercent: z.number().int().min(40).max(100).nullish(),
  descriptionAr: optText(5000),
  descriptionEn: optText(5000),
  isPublished: z.boolean(),
});
const feeNeedsCurrency = (v: { tuitionFee?: number | null; currency?: string | null }) =>
  v.tuitionFee == null || v.currency != null;
export const programInputSchema = programBase
  .extend({
    studyMode: z.enum(STUDY_MODES).default('full_time'),
    intakes: programBase.shape.intakes.default([]),
    isPublished: z.boolean().default(false),
  })
  .refine(feeNeedsCurrency, {
    message: 'currency required with tuitionFee',
    path: ['currency'],
  });
export type ProgramInput = z.infer<typeof programInputSchema>;
export const programUpdateSchema = programBase
  .extend({ slug })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type ProgramUpdate = z.infer<typeof programUpdateSchema>;

const page = z.coerce.number().int().min(1).max(10_000).default(1);
const pageSize = z.coerce.number().int().min(1).max(100).default(25);
const search = z.string().trim().max(100).optional();
const countryFilter = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/)
  .optional();

export const adminUniversitiesQuerySchema = z.object({
  search,
  country: countryFilter,
  published: z.enum(['true', 'false']).optional(),
  page,
  pageSize,
});
export type AdminUniversitiesQuery = z.infer<typeof adminUniversitiesQuerySchema>;

export const publicUniversitiesQuerySchema = z.object({
  search,
  country: countryFilter,
  page,
  pageSize: pageSize.default(24),
});
export type PublicUniversitiesQuery = z.infer<typeof publicUniversitiesQuerySchema>;

/** ترتيب نتائج بحث التخصصات */
export const PROGRAM_SORTS = ['relevance', 'fee_asc', 'fee_desc', 'ielts_asc', 'name'] as const;
export type ProgramSort = (typeof PROGRAM_SORTS)[number];

/** أقصى عدد للقائمة المختصرة والمقارنة */
export const SHORTLIST_MAX = 6;

const ieltsScore = z.coerce.number().min(4).max(9).multipleOf(0.5);

/**
 * بحث التخصصات العام. الرسوم بعملات مختلفة حسب الدولة، فحدّ الرسوم لا يُقبل إلا مع عملة
 * (الواجهة تأخذها من الدولة المختارة) كي لا تُقارن 20 ألف جنيه بـ 20 ألف دولار.
 */
export const publicProgramsQuerySchema = z
  .object({
    search,
    country: countryFilter,
    level: z.enum(PROGRAM_LEVELS).optional(),
    field: z.enum(STUDY_FIELDS).optional(),
    mode: z.enum(STUDY_MODES).optional(),
    /** معرّف رابط الجامعة */
    university: z.string().trim().max(120).regex(SLUG_RE).optional(),
    /** شهر البدء 1..12 */
    intake: z.coerce.number().int().min(1).max(12).optional(),
    maxFee: z.coerce.number().int().min(0).max(1_000_000).optional(),
    currency: z.enum(CURRENCIES).optional(),
    /** درجة IELTS لدى الطالب: تظهر التخصصات التي تطلب مثلها أو أقل */
    ielts: ieltsScore.optional(),
    sort: z.enum(PROGRAM_SORTS).default('relevance'),
    page,
    pageSize: pageSize.default(24),
  })
  .refine((q) => q.maxFee === undefined || q.currency !== undefined, {
    message: 'currency required with maxFee',
    path: ['currency'],
  });
export type PublicProgramsQuery = z.infer<typeof publicProgramsQuerySchema>;

/** تخصصات القائمة المختصرة بالمعرّفات: ?ids=a,b,c */
export const programIdsQuerySchema = z.object({
  ids: z
    .string()
    .max(SHORTLIST_MAX * 37)
    .transform((v) => [...new Set(v.split(',').filter(Boolean))])
    .pipe(z.array(z.string().uuid()).min(1).max(SHORTLIST_MAX)),
});

export type CountryRow = {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  currency: Currency;
  isActive: boolean;
  sortOrder: number;
  universityCount: number;
};

export type UniversityRow = {
  id: string;
  countryCode: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  cityAr: string | null;
  cityEn: string | null;
  website: string | null;
  descriptionAr: string | null;
  descriptionEn: string | null;
  worldRanking: number | null;
  logoMediaId: string | null;
  coverMediaId: string | null;
  isPublished: boolean;
  isFeatured: boolean;
  programCount: number;
  updatedAt: string;
};

export type ProgramRow = {
  id: string;
  universityId: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  level: ProgramLevel;
  field: StudyField;
  studyMode: StudyMode;
  durationMonths: number | null;
  intakes: number[];
  tuitionFee: number | null;
  currency: Currency | null;
  ieltsOverall: number | null;
  minGradePercent: number | null;
  descriptionAr: string | null;
  descriptionEn: string | null;
  isPublished: boolean;
  updatedAt: string;
};

export type UniversityDetail = UniversityRow & { programs: ProgramRow[] };

/** تخصص في البحث العام مع ملخص جامعته */
export type PublicProgramRow = Omit<ProgramRow, 'isPublished'> & {
  university: Pick<
    UniversityRow,
    | 'slug'
    | 'nameAr'
    | 'nameEn'
    | 'countryCode'
    | 'cityAr'
    | 'cityEn'
    | 'logoMediaId'
    | 'worldRanking'
  >;
};

/** صفحة التخصص العامة: التخصص وجامعته وتخصصات أخرى منها */
export type PublicProgramDetail = PublicProgramRow & {
  university: PublicProgramRow['university'] & { coverMediaId: string | null };
  related: PublicProgramRow[];
};
