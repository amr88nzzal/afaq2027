import { z } from 'zod';
import type { ApplicationStatus } from './applications';
import { isValidTimeZone, type InquirySource, type InquiryStatus } from './consultations';

// ───────────── المؤشرات والتقارير (المرحلة 7ب) ─────────────

/** أطول فترة يقبلها التقرير (يومان فوق السنتين لاحتواء السنوات الكبيسة) */
export const MAX_REPORT_DAYS = 732;
/** الحد الأعلى لصفوف ملف CSV واحد؛ ما فوقه يُرفض بطلب فترة أقصر بدل قصّه بصمت */
export const MAX_EXPORT_ROWS = 20_000;

export const REPORT_EXPORTS = ['summary', 'applications', 'inquiries'] as const;
export type ReportExport = (typeof REPORT_EXPORTS)[number];

/** مراحل القمع: كل طلب مقدَّم في الفترة يُعدّ في كل مرحلة بلغها (في أي وقت) */
export const FUNNEL_STAGES = ['submitted', 'offer', 'visa_granted', 'enrolled'] as const;
export type FunnelStage = (typeof FUNNEL_STAGES)[number];

/** بلوغ أي من هذه الحالات = حصل الطلب على قبول (مشروط أو نهائي، أو ما بعده) */
export const OFFER_REACHED_STATUSES: readonly ApplicationStatus[] = [
  'conditional_offer',
  'unconditional_offer',
  'deposit_paid',
  'cas_issued',
  'visa_in_progress',
  'visa_granted',
  'visa_refused',
  'enrolled',
];

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'invalid date');

const dayMs = 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);
/** الفترة الافتراضية بالأيام */
export const DEFAULT_REPORT_DAYS = 90;
/** يزيح تاريخاً (YYYY-MM-DD) بعدد من الأيام */
export const shiftDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);

/**
 * الفترة: من/إلى تاريخان شاملان بتوقيت المنطقة tz (افتراضياً آخر 90 يوماً).
 * The range: inclusive local dates in tz (default: last 90 days).
 */
export const reportQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    tz: z.string().trim().max(60).refine(isValidTimeZone, 'invalid time zone').default('UTC'),
  })
  .transform((q) => {
    const to = q.to ?? today();
    const from = q.from ?? shiftDays(to, -(DEFAULT_REPORT_DAYS - 1));
    return { from, to, tz: q.tz };
  })
  .refine((q) => q.from <= q.to, { message: 'from must not be after to', path: ['from'] })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / dayMs < MAX_REPORT_DAYS, {
    message: 'range too long',
    path: ['from'],
  });
export type ReportQuery = z.infer<typeof reportQuerySchema>;

/** لغة رؤوس الأعمدة وتسميات القيم في ملف CSV */
export const reportLangSchema = z.object({ lang: z.enum(['ar', 'en']).default('ar') });

export type ReportDashboard = {
  range: { from: string; to: string; tz: string };
  kpis: {
    /** طلبات قُدّمت في الفترة */
    submitted: number;
    /** طلبات بلغت القبول في الفترة (حدث القبول داخلها) */
    offers: number;
    visaGranted: number;
    enrolled: number;
    newStudents: number;
    newInquiries: number;
    /** استفسارات الفترة التي تحوّلت إلى طالب */
    convertedInquiries: number;
    meetingsCompleted: number;
    meetingsNoShow: number;
    /** لقطة الآن: طلبات مفتوحة (غير مسودة وغير منتهية) */
    openApplications: number;
    /** لقطة الآن: طلبات مفتوحة بلا مستشار */
    unassignedApplications: number;
    /** لقطة الآن: عربون مستحق خلال 14 يوماً ولم يُدفع */
    depositsDueSoon: number;
  };
  /** قمع طلبات الفترة: كم بلغ منها كل مرحلة */
  funnel: { stage: FunnelStage; count: number }[];
  /** الحالة الحالية لطلبات الفترة */
  byStatus: { status: ApplicationStatus; count: number }[];
  /** لكل شهر في الفترة (YYYY-MM) */
  monthly: { month: string; submitted: number; offers: number; inquiries: number }[];
  byCountry: { code: string; count: number }[];
  topUniversities: { nameAr: string; nameEn: string; count: number; offers: number }[];
  byCounselor: {
    counselorId: string | null;
    name: string | null;
    open: number;
    submitted: number;
    offers: number;
  }[];
  inquiriesBySource: { source: InquirySource; count: number }[];
  inquiriesByStatus: { status: InquiryStatus; count: number }[];
};

/** نسبة مئوية مقرّبة لرقم عشري واحد؛ المقام صفر = null */
export const percent = (part: number, whole: number): number | null =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;

/** أحداث التحويل التي يرسلها الموقع إلى Umami (مطابقة لـ apps/web/src/analytics) */
export const VISIT_EVENTS = [
  'program_search',
  'shortlist_add',
  'compare_view',
  'apply_click',
  'consultation_click',
  'whatsapp_click',
  'register',
  'consultation_booked',
  'inquiry_sent',
  'application_created',
] as const;
export type VisitEvent = (typeof VISIT_EVENTS)[number];

/** قمع الزيارات: الزوار ثم أحداث التحويل بالترتيب */
export const VISIT_FUNNEL = [
  'program_search',
  'apply_click',
  'register',
  'application_created',
] as const;

type Totals = { visitors: number; visits: number; pageviews: number };
export type MetricRow = { key: string; count: number };

/**
 * قسم «الزيارات» في التقارير: أرقام Umami يجلبها الخادم بمفتاح API سري.
 * configured=false: القياس مطفأ أو لم يُضبط المفتاح (reason يشرح أيهما).
 */
export type VisitsReport =
  | { configured: false; reason: 'disabled' | 'no_api_key' }
  | {
      configured: true;
      range: { from: string; to: string; tz: string };
      totals: Totals & {
        /** نسبة الزيارات بصفحة واحدة بلا حدث (0..100)، أو null بلا زيارات */
        bounceRate: number | null;
        /** متوسط مدة الزيارة بالثواني */
        avgVisitSeconds: number | null;
        /** الفترة السابقة بالطول نفسه للمقارنة */
        previous: Totals;
      };
      /** يومي (أو شهري لفترة أطول من 92 يوماً): date بصيغة YYYY-MM-DD أو YYYY-MM */
      series: { date: string; pageviews: number; visitors: number }[];
      pages: MetricRow[];
      /** صفحات التخصصات بأسمائها (الاسم null لتخصص حُذف أو أُلغي نشره) */
      programs: (MetricRow & {
        nameAr: string | null;
        nameEn: string | null;
        universityAr: string | null;
        universityEn: string | null;
      })[];
      referrers: MetricRow[];
      utmSources: MetricRow[];
      utmCampaigns: MetricRow[];
      countries: MetricRow[];
      devices: MetricRow[];
      events: MetricRow[];
    };
